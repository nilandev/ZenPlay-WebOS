import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Channel, PlaylistSource, Profile } from "@core";
import { clearAllCachedContent } from "../content-cache.js";
import { recordWatchHistory, toggleFavorite } from "../profile-store.js";
import { __clearLiveDbForTests, __resetLiveDbForTests, openLiveDb, putLiveSyncMeta } from "../core/storage/live-db.js";
import { __resetCatalogDbForTests } from "../core/storage/catalog-db.js";
import { __resetEpgDbForTests } from "../core/storage/epg-db.js";
import { __resetSyncStoreForTests, useSyncStore } from "../sync/sync-store.js";
import { useFocusStore } from "../ui/focus/focus-store.js";
import { PROFILE_SWITCHER_FOCUS_ID } from "../ui/components/ProfileSwitcher.js";
import { __resetHomeFocusMemoryForTests, describeExpiry, HomeScreen } from "./HomeScreen.js";

// jsdom doesn't implement scrollIntoView; Focusable calls it whenever a node becomes focused.
beforeEach(() => {
  Element.prototype.scrollIntoView = () => {};
});

const { liveChannels, savedMovies, savedSeries } = vi.hoisted(() => ({
  liveChannels: [] as Channel[],
  savedMovies: [] as Channel[],
  savedSeries: [] as Array<{ id: string; name: string }>,
}));
vi.mock("../use-live-channels.js", () => ({
  useLiveChannels: () => ({ channels: liveChannels, isInitialLoading: false, error: null }),
}));

// My List's films and series resolve from the local catalog tables; here, from these lists.
vi.mock("./FavouritesScreen.js", () => ({
  useSavedRecords: (_source: unknown, kind: "vod" | "series", ids: string[]) =>
    (kind === "vod" ? savedMovies : savedSeries).filter((item) => ids.includes(item.id)),
}));

vi.mock("../sync/sync-manager.js", () => ({ syncSource: vi.fn().mockResolvedValue({ stages: {}, errors: {} }) }));

vi.mock("../content-loader.js", () => ({
  loadPlaylistInfo: vi.fn().mockResolvedValue({ name: "Test Playlist", expiresAt: null }),
  loadChannelsByKind: vi.fn().mockResolvedValue([]),
  loadSeriesList: vi.fn().mockResolvedValue([]),
  loadVodCategories: vi.fn().mockResolvedValue([]),
  loadSeriesCategories: vi.fn().mockResolvedValue([]),
  loadEpg: vi.fn().mockResolvedValue([]),
}));

const source: PlaylistSource = {
  kind: "xtream",
  id: "src-1",
  name: "My Source",
  baseUrl: "http://example.com",
  username: "u",
  password: "p",
};

const profile: Profile = { id: "profile-1", name: "Alex", avatarUrl: "avatar/toon_1.png" };

const MENU_LABELS = ["Live TV", "Movies", "Series", "Guide", "Settings", "Search", "Refresh Playlist"];

/** Home's playback callbacks, for tests that don't play anything. */
const noPlayback = { onPlayChannel: () => {}, onPlayMovie: () => {}, onContinueSeries: () => {}, onOpenSeries: () => {} };

function renderHome(onSelectTile: (id: string) => void = () => {}) {
  return render(<HomeScreen source={source} platform="web" profile={profile} onSelectTile={onSelectTile} onOpenProfiles={() => {}} {...noPlayback} />);
}

function press(key: string): void {
  act(() => {
    fireEvent.keyDown(document, { key });
    fireEvent.keyUp(document, { key });
  });
}

describe("HomeScreen", () => {
  beforeEach(() => {
    clearAllCachedContent();
    __resetHomeFocusMemoryForTests();
    useFocusStore.getState().clearGraph("home-grid");
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    useFocusStore.getState().clearGraph("home-grid");
  });

  it("renders five top-row cards (Settings last) and icons for Search and Refresh, with focus starting on Live TV", () => {
    renderHome();
    for (const label of MENU_LABELS) {
      expect(screen.getByRole("button", { name: label })).toBeTruthy();
    }
    expect(screen.queryByRole("button", { name: "App Settings" })).toBeNull(); // no longer a corner icon
    expect(useFocusStore.getState().focusedId).toBe("live");
    press("ArrowLeft");
    expect(useFocusStore.getState().focusedId).toBe("live"); // the first card
  });

  it("does no data work on mount — no fetches, no background timers", async () => {
    const loader = await import("../content-loader.js");
    vi.mocked(loader.loadPlaylistInfo).mockClear();
    vi.mocked(loader.loadChannelsByKind).mockClear();

    renderHome();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });

    expect(loader.loadPlaylistInfo).not.toHaveBeenCalled();
    expect(loader.loadChannelsByKind).not.toHaveBeenCalled();
    // Only the header clock's once-a-minute tick is expected to remain.
    expect(vi.getTimerCount()).toBeLessThanOrEqual(1);
  });

  it("navigates the cards with the D-pad and opens the focused one on Select; with nothing saved or watched, no sections show", () => {
    const onSelectTile = vi.fn();
    renderHome(onSelectTile);
    expect(screen.queryByRole("heading")).toBeNull();

    press("ArrowRight");
    expect(useFocusStore.getState().focusedId).toBe("movies");
    press("Enter");
    expect(onSelectTile).toHaveBeenCalledWith("movies");
    press("ArrowDown");
    expect(useFocusStore.getState().focusedId).toBe("movies"); // nothing below
  });

  it("wires Up from the cards to the profile switcher on the left, Search over Series and Guide, and Refresh over Settings", () => {
    renderHome();

    press("ArrowUp");
    expect(useFocusStore.getState().focusedId).toBe("profile-switcher");
    press("ArrowDown");
    expect(useFocusStore.getState().focusedId).toBe("live");

    act(() => useFocusStore.getState().focus("series"));
    press("ArrowUp");
    expect(useFocusStore.getState().focusedId).toBe("home-search");
    act(() => useFocusStore.getState().focus("guide"));
    press("ArrowUp");
    expect(useFocusStore.getState().focusedId).toBe("home-search");
    act(() => useFocusStore.getState().focus("settings"));
    press("ArrowUp");
    expect(useFocusStore.getState().focusedId).toBe("refresh");
  });

  it("puts Search and Refresh Playlist in the top-right corner as icons, and Settings as the last card, with no Exit button", () => {
    const onSelectTile = vi.fn();
    renderHome(onSelectTile);
    expect(screen.getAllByRole("button", { name: "Refresh Playlist" })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Search" }).textContent).toBe(""); // icon only
    expect(screen.queryByRole("button", { name: "Exit" })).toBeNull();

    act(() => useFocusStore.getState().focus("home-search"));
    press("ArrowRight");
    expect(useFocusStore.getState().focusedId).toBe("refresh");
    press("ArrowRight");
    expect(useFocusStore.getState().focusedId).toBe("refresh"); // the corner
    press("ArrowDown");
    expect(useFocusStore.getState().focusedId).toBe("settings"); // the last card
    press("Enter");
    expect(onSelectTile).toHaveBeenCalledWith("settings");
  });

  it("closes the app when Back is pressed on Home", () => {
    const closeSpy = vi.spyOn(window, "close").mockImplementation(() => {});
    renderHome();
    act(() => vi.advanceTimersByTime(600));

    press("Escape");

    expect(closeSpy).toHaveBeenCalledTimes(1);
    closeSpy.mockRestore();
  });

  it("ignores Back right after Home appears, and held-Back auto-repeat, so arriving via Back never closes the app", () => {
    const closeSpy = vi.spyOn(window, "close").mockImplementation(() => {});
    renderHome();

    press("Escape"); // the tail of the Back press that navigated here
    act(() => vi.advanceTimersByTime(600));
    act(() => {
      fireEvent.keyDown(document, { key: "Escape", repeat: true });
    });

    expect(closeSpy).not.toHaveBeenCalled();
    closeSpy.mockRestore();
  });

  it("restores focus to the last opened tile when Home remounts", () => {
    const first = renderHome();
    act(() => useFocusStore.getState().focus("series"));
    press("Enter");
    first.unmount();

    renderHome();
    expect(useFocusStore.getState().focusedId).toBe("series");
  });

  it("clicking Refresh forces a sync of every stage without reloading the page", async () => {
    const reloadSpy = vi.fn();
    Object.defineProperty(window, "location", {
      value: { ...window.location, reload: reloadSpy },
      writable: true,
    });
    const { syncSource } = await import("../sync/sync-manager.js");

    renderHome();

    const refreshButton = screen.getByRole("button", { name: "Refresh Playlist" });
    await act(async () => {
      fireEvent.click(refreshButton);
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(syncSource).toHaveBeenCalledWith(source, { trigger: "manual", force: true });
    expect(reloadSpy).not.toHaveBeenCalled();
  });
});

describe("HomeScreen sync status", () => {
  beforeEach(async () => {
    clearAllCachedContent();
    __resetHomeFocusMemoryForTests();
    __resetSyncStoreForTests();
    useFocusStore.getState().clearGraph("home-grid");
    // The fake-timer tests above opened these connections without ever letting them settle — start fresh.
    __resetCatalogDbForTests();
    __resetEpgDbForTests();
    __resetLiveDbForTests();
    await __clearLiveDbForTests();
    vi.clearAllMocks();
  });
  afterEach(() => useFocusStore.getState().clearGraph("home-grid"));

  it("shows how fresh the playlist is, or what's syncing right now", async () => {
    await putLiveSyncMeta(await openLiveDb(), { sourceId: source.id, lastSyncedAt: Date.now() - 2 * 60 * 60 * 1000, generation: 1, channelCount: 5 });
    renderHome();
    expect(await screen.findByText("Updated 2h ago")).toBeTruthy();

    act(() => {
      useSyncStore.getState().beginRun(source.id, "interval");
      useSyncStore.getState().setStage(source.id, "vod", { status: "running", done: 4000 });
    });
    expect(screen.getByText("Sync in progress…")).toBeTruthy();
  });

  it("after Refresh, reports what's now stored", async () => {
    await putLiveSyncMeta(await openLiveDb(), { sourceId: source.id, lastSyncedAt: Date.now(), generation: 1, channelCount: 12430 });
    const { syncSource } = await import("../sync/sync-manager.js");
    vi.mocked(syncSource).mockResolvedValue({ stages: { live: "synced" }, errors: {} });
    renderHome();

    fireEvent.click(screen.getByRole("button", { name: "Refresh Playlist" }));
    expect(await screen.findByText(`Playlist updated · ${(12430).toLocaleString()} channels`)).toBeTruthy();
  });

  it("after a failed Refresh, says why and how to retry — without taking focus", async () => {
    const { syncSource } = await import("../sync/sync-manager.js");
    vi.mocked(syncSource).mockImplementation(async () => {
      useSyncStore.getState().setStage(source.id, "auth", { status: "failed", error: "The provider didn't respond within 15 seconds." });
      return { stages: { auth: "failed" }, errors: { auth: "The provider didn't respond within 15 seconds." } };
    });
    renderHome();
    act(() => useFocusStore.getState().focus("refresh"));

    fireEvent.click(screen.getByRole("button", { name: "Refresh Playlist" }));
    expect(await screen.findByRole("alert")).toHaveProperty(
      "textContent",
      "Refresh failed: The provider didn't respond within 15 seconds. Press Refresh Playlist to try again.",
    );
    expect(useFocusStore.getState().focusedId).toBe("refresh");
    expect(screen.getByText("Last refresh failed · press Refresh Playlist to retry")).toBeTruthy();
  });
});

describe("HomeScreen Search button", () => {
  beforeEach(() => {
    clearAllCachedContent();
    __resetHomeFocusMemoryForTests();
    useFocusStore.getState().clearGraph("home-grid");
  });
  afterEach(() => useFocusStore.getState().clearGraph("home-grid"));

  it("sits in the top bar right of the profile chip and opens Search", () => {
    const onSelectTile = vi.fn();
    renderHome(onSelectTile);
    act(() => useFocusStore.getState().focus(PROFILE_SWITCHER_FOCUS_ID));
    press("ArrowRight");
    expect(useFocusStore.getState().focusedId).toBe("home-search");
    press("Enter");
    expect(onSelectTile).toHaveBeenCalledWith("search");
  });
});

describe("HomeScreen playlist switching", () => {
  const second: PlaylistSource = { kind: "m3u-url", id: "src-2", name: "Sports Playlist", url: "http://example.com/list.m3u" };

  beforeEach(() => {
    clearAllCachedContent();
    __resetHomeFocusMemoryForTests();
    useFocusStore.getState().clearGraph("home-grid");
    Element.prototype.scrollIntoView = () => {};
  });
  afterEach(() => {
    useFocusStore.getState().clearGraph("home-grid");
    useFocusStore.getState().clearGraph("home-playlist-picker");
  });

  function renderWithPlaylists(sources: PlaylistSource[], onSelectSource = vi.fn()) {
    render(
      <HomeScreen source={source} sources={sources} onSelectSource={onSelectSource} platform="web" profile={profile} onSelectTile={() => {}} onOpenProfiles={() => {}} {...noPlayback} />,
    );
    return onSelectSource;
  }

  it("shows no playlist chip with a single playlist — Search then sits right of the profile chip", () => {
    renderWithPlaylists([source]);
    expect(screen.queryByRole("button", { name: /Switch playlist/ })).toBeNull();
    expect(useFocusStore.getState().nodes["home-playlist-chip"]).toBeUndefined();

    act(() => useFocusStore.getState().focus("home-search"));
    press("ArrowLeft");
    expect(useFocusStore.getState().focusedId).toBe(PROFILE_SWITCHER_FOCUS_ID);
  });

  it("with more than one, the header chip names the active playlist and sits left of the corner icons", () => {
    renderWithPlaylists([source, second]);
    expect(screen.getByRole("button", { name: "Playlist: My Source. Switch playlist" })).toBeTruthy();
    act(() => useFocusStore.getState().focus("home-search"));
    press("ArrowLeft");
    expect(useFocusStore.getState().focusedId).toBe("home-playlist-chip");
    press("ArrowLeft");
    expect(useFocusStore.getState().focusedId).toBe(PROFILE_SWITCHER_FOCUS_ID);
    act(() => useFocusStore.getState().focus("series"));
    press("ArrowUp");
    expect(useFocusStore.getState().focusedId).toBe("home-search"); // the rest of the right half goes to Search
    act(() => useFocusStore.getState().focus("live"));
    press("ArrowUp");
    expect(useFocusStore.getState().focusedId).toBe(PROFILE_SWITCHER_FOCUS_ID); // the left half still goes to the profile chip
  });

  it("the chip opens a picker on the active playlist; OK on another switches to it", () => {
    const onSelectSource = renderWithPlaylists([source, second]);
    act(() => useFocusStore.getState().focus("home-playlist-chip"));
    press("Enter");

    expect(screen.getByRole("dialog", { name: "Switch playlist" })).toBeTruthy();
    expect(useFocusStore.getState().focusedId).toBe(`home-playlist-option:${source.id}`);
    expect(screen.getAllByText(/Not downloaded yet/)).toHaveLength(2);
    expect(useFocusStore.getState().nodes.live).toBeUndefined(); // nothing behind the picker is reachable

    press("ArrowDown");
    press("Enter");
    expect(onSelectSource).toHaveBeenCalledWith("src-2");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Back (or OK on the active playlist) closes the picker without switching, back on the chip", () => {
    const onSelectSource = renderWithPlaylists([source, second]);
    act(() => useFocusStore.getState().focus("home-playlist-chip"));
    press("Enter");
    press("Escape");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(useFocusStore.getState().focusedId).toBe("home-playlist-chip");

    press("Enter");
    press("Enter"); // OK on the active row
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onSelectSource).not.toHaveBeenCalled();
  });
});

describe("describeExpiry", () => {
  const now = Date.parse("2026-09-25T12:00:00Z");
  it("reads as a date when far off, a countdown in the last month, and red once expired", () => {
    expect(describeExpiry(new Date("2027-09-15T12:00:00Z"), now)).toMatchObject({ tone: "ok", label: expect.stringMatching(/^Expires /) });
    expect(describeExpiry(new Date("2026-10-07T12:00:00Z"), now)).toEqual({ tone: "soon", label: "Expires in 12 days" });
    expect(describeExpiry(new Date("2026-09-26T12:00:00Z"), now)).toEqual({ tone: "soon", label: "Expires tomorrow" });
    expect(describeExpiry(new Date("2026-09-01T12:00:00Z"), now)).toMatchObject({ tone: "expired", label: expect.stringMatching(/^Expired /) });
    expect(describeExpiry(null, now)).toEqual({ tone: "ok", label: "No expiry" });
    expect(describeExpiry(undefined, now)).toEqual({ tone: "unknown", label: "Expiry unknown" });
  });
});

describe("HomeScreen footer playlist name", () => {
  beforeEach(() => {
    clearAllCachedContent();
    __resetHomeFocusMemoryForTests();
    useFocusStore.getState().clearGraph("home-grid");
  });
  afterEach(() => useFocusStore.getState().clearGraph("home-grid"));

  it("names the playlist in the footer only when there's no playlist chip", () => {
    const status = () => screen.getByRole("status", { name: "Current playlist" });
    const { unmount } = render(<HomeScreen source={source} platform="web" profile={profile} onSelectTile={() => {}} onOpenProfiles={() => {}} {...noPlayback} />);
    expect(status().textContent).toContain(source.name);
    unmount();

    const other = { ...source, id: "other", name: "Second List" };
    render(
      <HomeScreen source={source} sources={[source, other]} onSelectSource={() => {}} platform="web" profile={profile} onSelectTile={() => {}} onOpenProfiles={() => {}} {...noPlayback} />,
    );
    expect(status().textContent).not.toContain(source.name);
  });
});

describe("HomeScreen scrolling", () => {
  beforeEach(() => {
    clearAllCachedContent();
    localStorage.clear();
    liveChannels.length = 0;
    __resetHomeFocusMemoryForTests();
    useFocusStore.getState().clearGraph("home-grid");
  });
  afterEach(() => {
    useFocusStore.getState().clearGraph("home-grid");
    localStorage.clear();
    liveChannels.length = 0;
  });

  it("scrolls the page all the way back to the top when focus returns to the cards or the top bar", () => {
    for (let i = 1; i <= 5; i++) liveChannels.push({ id: `c${i}`, name: `Channel ${i}`, streamUrl: `l${i}`, kind: "live" });
    for (let i = 1; i <= 5; i++) toggleFavorite(profile.id, source.id, "live", `c${i}`);
    renderHome();
    const page = document.scrollingElement ?? document.documentElement;

    press("ArrowDown");
    expect(useFocusStore.getState().focusedId).toBe("home-mylist:c5");
    page.scrollTop = 400; // scrolled down to My Channels
    press("ArrowUp");
    expect(useFocusStore.getState().focusedId).toBe("live");
    expect(page.scrollTop).toBe(0);

    page.scrollTop = 400;
    act(() => useFocusStore.getState().focus("home-mylist:c5"));
    act(() => useFocusStore.getState().focus("settings"));
    expect(page.scrollTop).toBe(0);
  });
});

describe("HomeScreen Recently Watched and My List", () => {
  const base = { profileId: profile.id, sourceId: source.id };

  beforeEach(() => {
    clearAllCachedContent();
    localStorage.clear();
    liveChannels.length = 0;
    savedMovies.length = 0;
    savedSeries.length = 0;
    __resetHomeFocusMemoryForTests();
    useFocusStore.getState().clearGraph("home-grid");
  });
  afterEach(() => {
    useFocusStore.getState().clearGraph("home-grid");
    localStorage.clear();
    liveChannels.length = 0;
  });

  it("shows the last four films and series, newest first, as compact cards without channels, and opens them", () => {
    for (let i = 1; i <= 12; i++) {
      recordWatchHistory({ ...base, kind: "movie", contentId: `m${i}`, title: `Film ${i}`, streamUrl: `f${i}`, positionSeconds: 60, durationSeconds: 6000 });
    }
    recordWatchHistory({ ...base, kind: "live", contentId: "c1", title: "News 24", streamUrl: "l1" });
    const onPlayMovie = vi.fn();
    const onSelectTile = vi.fn();
    render(<HomeScreen source={source} platform="web" profile={profile} onSelectTile={onSelectTile} onOpenProfiles={() => {}} {...noPlayback} onPlayMovie={onPlayMovie} />);

    expect(screen.getByRole("heading", { name: "Recently Watched" })).toBeTruthy();
    expect(screen.getByText("Film 12")).toBeTruthy();
    expect(screen.getByText("Film 9")).toBeTruthy();
    expect(screen.queryByText("Film 8")).toBeNull();
    expect(screen.queryByText("News 24")).toBeNull();

    press("ArrowDown");
    expect(useFocusStore.getState().focusedId).toBe("home-recent:movie:m12");
    press("Enter");
    expect(onPlayMovie).toHaveBeenCalledWith(expect.objectContaining({ id: "m12" }), { resume: true });

    act(() => useFocusStore.getState().focus("home-recent:movie:m9"));
    press("ArrowRight");
    expect(useFocusStore.getState().focusedId).toBe("home-recent-all"); // the fifth column
    press("Enter");
    expect(onSelectTile).toHaveBeenCalledWith("history");
  });

  it("shows up to nine My List channels under the top row in the same grid, then a See all card for My List — no heading, no scrolling — and plays one with My List as the lineup", () => {
    for (let i = 1; i <= 12; i++) liveChannels.push({ id: `c${i}`, name: `Channel ${i}`, streamUrl: `l${i}`, kind: "live" });
    for (let i = 1; i <= 12; i++) toggleFavorite(profile.id, source.id, "live", `c${i}`);
    savedMovies.push({ id: "m1", name: "Inception", streamUrl: "f1", kind: "movie" });
    toggleFavorite(profile.id, source.id, "movie", "m1");
    const onPlayChannel = vi.fn();
    render(<HomeScreen source={source} platform="web" profile={profile} onSelectTile={() => {}} onOpenProfiles={() => {}} {...noPlayback} onPlayChannel={onPlayChannel} />);

    expect(screen.queryByRole("heading", { name: "My Channels" })).toBeNull();
    expect(screen.getByText("Channel 12")).toBeTruthy();
    expect(screen.getByText("Channel 4")).toBeTruthy(); // the newest nine…
    expect(screen.queryByText("Channel 3")).toBeNull(); // …and no more

    // Down from the top row: the first row of channels, then the second, then the next section.
    press("ArrowDown");
    expect(useFocusStore.getState().focusedId).toBe("home-mylist:c12");
    press("ArrowDown");
    expect(useFocusStore.getState().focusedId).toBe("home-mylist:c7");
    press("ArrowRight");
    press("ArrowRight");
    press("ArrowRight");
    press("ArrowRight");
    expect(useFocusStore.getState().focusedId).toBe("favourites"); // the tenth slot: See all (My List)
    press("ArrowRight");
    expect(useFocusStore.getState().focusedId).toBe("favourites"); // the grid's edge — no scrolling row
    act(() => useFocusStore.getState().focus("home-mylist:c7"));
    press("ArrowDown");
    expect(useFocusStore.getState().focusedId).toBe("home-mylist-title:movie:m1"); // the next section

    act(() => useFocusStore.getState().focus("home-mylist:c12"));
    press("Enter");
    const [channel, lineup] = onPlayChannel.mock.calls[0];
    expect(channel.id).toBe("c12");
    expect(lineup.lineup.map((c: Channel) => c.id)).toEqual(["c12", "c11", "c10", "c9", "c8", "c7", "c6", "c5", "c4", "c3", "c2", "c1"]); // CH+/− still walks all of My List
  });

  it("ends the channels with a See all card that opens My List, however few channels there are", () => {
    for (let i = 1; i <= 3; i++) liveChannels.push({ id: `c${i}`, name: `Channel ${i}`, streamUrl: `l${i}`, kind: "live" });
    for (let i = 1; i <= 3; i++) toggleFavorite(profile.id, source.id, "live", `c${i}`);
    const onSelectTile = vi.fn();
    render(<HomeScreen source={source} platform="web" profile={profile} onSelectTile={onSelectTile} onOpenProfiles={() => {}} {...noPlayback} />);

    expect(screen.getByRole("button", { name: "See all My List" })).toBeTruthy();
    act(() => useFocusStore.getState().focus("home-mylist:c1"));
    press("ArrowRight");
    expect(useFocusStore.getState().focusedId).toBe("favourites");
    press("Enter");
    expect(onSelectTile).toHaveBeenCalledWith("favourites");
  });

  it("shows no See all card in the grid when My List has no channels", () => {
    renderHome();
    expect(screen.queryByRole("button", { name: /^See all/ })).toBeNull();
  });

  it("ends with My List's latest films and series; a film plays, a series opens", () => {
    savedMovies.push({ id: "m1", name: "Inception", streamUrl: "f1", kind: "movie" });
    savedSeries.push({ id: "s1", name: "The Night Agent" });
    toggleFavorite(profile.id, source.id, "movie", "m1");
    toggleFavorite(profile.id, source.id, "series", "s1");
    recordWatchHistory({ ...base, kind: "movie", contentId: "w1", title: "Watched Film", streamUrl: "w", positionSeconds: 60, durationSeconds: 6000 });
    const onPlayMovie = vi.fn();
    const onOpenSeries = vi.fn();
    const onSelectTile = vi.fn();
    render(
      <HomeScreen source={source} platform="web" profile={profile} onSelectTile={onSelectTile} onOpenProfiles={() => {}} {...noPlayback} onPlayMovie={onPlayMovie} onOpenSeries={onOpenSeries} />,
    );

    expect(screen.getByRole("heading", { name: "My List · Movies & Series" })).toBeTruthy();
    press("ArrowDown"); // Recently Watched (no channels saved)
    expect(useFocusStore.getState().focusedId).toBe("home-recent:movie:w1");
    press("ArrowDown"); // newest saved first
    expect(useFocusStore.getState().focusedId).toBe("home-mylist-title:series:s1");
    press("Enter");
    expect(onOpenSeries).toHaveBeenCalledWith("s1");
    press("ArrowRight");
    press("Enter");
    expect(onPlayMovie).toHaveBeenCalledWith(expect.objectContaining({ id: "m1" }));
    press("ArrowRight");
    expect(useFocusStore.getState().focusedId).toBe("home-mylist-all");
    press("Enter");
    expect(onSelectTile).toHaveBeenCalledWith("favourites");
  });
});
