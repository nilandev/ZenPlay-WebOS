import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ListVideo, RefreshCw, type LucideIcon } from "lucide-react";
import type { Channel, PlatformId, PlaylistSource, Profile, SeriesInfo, WatchHistoryEntry } from "@core";
import {
  BROWSE_GAP,
  BROWSE_SIDE_PADDING,
  buildShelfFocusGraph,
  Clock,
  Focusable,
  FocusCard,
  HeaderButton,
  SearchButton,
  LiftSurface,
  MeshBackground,
  POSTER_WIDTH,
  ProfileSwitcher,
  PROFILE_SWITCHER_FOCUS_ID,
  SECTION_ICONS,
  SeeAllCard,
  Shelf,
  slateBackground,
  slateEdge,
  TV_HEADING,
  TV_TEXT,
  URLImage,
  useFocusStore,
  useRemoteInput,
  useIsFocused,
  Toast,
} from "@ui";
import type { FocusNode } from "@ui";
import { loadPlaylistInfo } from "../content-loader.js";
import { withChannelNumbers, type ChannelLineup } from "../channel-lineup.js";
import { loadFavorites, loadWatchHistory } from "../profile-store.js";
import { syncSource } from "../sync/sync-manager.js";
import { useFavoritesRevision } from "../use-favorites-revision.js";
import { useLiveChannels } from "../use-live-channels.js";
import { PLAYLIST_CHIP_ID, PlaylistChip, PlaylistPicker } from "./PlaylistPicker.js";
import { useSavedRecords } from "./FavouritesScreen.js";
import { cardSubtitle, progressOf } from "./HistoryScreen.js";
import { ChannelTile } from "./ListTiles.js";
import { getSourceSyncState, useSourceSyncState } from "../sync/sync-store.js";
import { describeRunningSync, describeSyncFailure, formatCounts, formatSyncedAgo, readSyncSummary, useSyncSummary } from "../sync/sync-summary.js";
import { useCachedContent } from "../use-cached-content.js";

export interface HomeTile {
  id: string;
  label: string;
  icon: LucideIcon;
  /** The card's own colour: a gradient from `from` to `to`, and the glow it casts when focused. */
  color: { from: string; to: string; glow: string };
}

/**
 * The four destinations and App Settings, as cards across the top. Their colours are one warm family
 * taken from the ZenPlay mark (ember → orange → amber → gold, then a warm taupe for Settings), so the
 * row belongs to the brand and its amber accent, and stands apart from the cool slate cards below it.
 * Ids match App.tsx's TabId values, so selecting one is just onSelectTile(id).
 */
const PRIMARY_TILES: HomeTile[] = [
  { id: "live", label: "Live TV", icon: SECTION_ICONS.live, color: { from: "#D9541E", to: "#6E230B", glow: "rgba(217,84,30,0.5)" } },
  { id: "movies", label: "Movies", icon: SECTION_ICONS.movies, color: { from: "#E8771A", to: "#7A360A", glow: "rgba(232,119,26,0.5)" } },
  { id: "series", label: "Series", icon: SECTION_ICONS.series, color: { from: "#E0921F", to: "#7A4A0B", glow: "rgba(224,146,31,0.5)" } },
  { id: "guide", label: "Guide", icon: SECTION_ICONS.guide, color: { from: "#C79A3A", to: "#5E4313", glow: "rgba(199,154,58,0.45)" } },
  { id: "settings", label: "Settings", icon: SECTION_ICONS.settings, color: { from: "#8C6B4E", to: "#3A2A1C", glow: "rgba(140,107,78,0.45)" } },
];
/** Focus id of the See all card that ends the channels in Home's grid and opens the whole of My List. */
const MY_LIST_GRID_SEE_ALL_ID = "favourites";

/**
 * Back on Home closes the app — Home is the root, so there's nowhere left
 * to go back to (appinfo.json's disableBackHistoryAPI hands the Back key to
 * the app, and window.close() is how a webOS web app exits itself). Back
 * presses within this long of Home appearing are ignored: Home is usually
 * reached by pressing Back on another screen, and a slightly-long press
 * shouldn't carry through and close the app too.
 */
const BACK_TO_EXIT_GRACE_MS = 500;

const SCOPE = "home-grid";
/** How many items each section shows; the rows end in "See all" for the full screen. */
/** Recently Watched: one light row of the last few — four compact cards plus See all fill the grid's five columns. */
const RECENT_LIMIT = 4;
const MY_TITLES_LIMIT = 10;
/**
 * Columns of Home's grid: the top row's five cards, then up to two rows of My List's channels in the
 * same grid — same size, same gaps, no heading, no scrolling.
 */
const HOME_COLUMNS = 5;
/** At most two rows of channels: nine, then My List's See all card in the tenth slot. */
const MY_CHANNELS_LIMIT = 2 * HOME_COLUMNS - 1;
/** Space between the grid's rows: room for a focused card's lift and glow. */
const HOME_ROW_GAP = "3rem";
const HOME_CARD_WIDTH = `calc((100vw - 2 * ${BROWSE_SIDE_PADDING} - ${HOME_COLUMNS - 1} * ${BROWSE_GAP}) / ${HOME_COLUMNS})`;
/** Shared by the top-row cards and the channel tiles, so the two rows look the same. */
const CARD_RADIUS = "1rem";
/**
 * Base colour under Home's mesh lighting. Lighter than the app-wide near
 * black (on a TV that reads as an empty void).
 */
const HOME_BASE_COLOR = "#13151b";

const EMPTY_PLAYLIST_INFO = { name: "", expiresAt: null as Date | null };

/** Focus ids of the top bar's icon buttons. */
const SEARCH_BUTTON_ID = "home-search";
const REFRESH_ID = "refresh";
/** The top row's Settings card. */
const SETTINGS_ID = "settings";
const RECENT_SEE_ALL_ID = "home-recent-all";
const MY_LIST_SEE_ALL_ID = "home-mylist-all";
const recentId = (entry: WatchHistoryEntry) => `home-recent:${entry.kind}:${entry.contentId}`;
const channelId = (channel: Channel) => `home-mylist:${channel.id}`;
const titleId = (title: MyListTitle) => `home-mylist-title:${title.kind}:${title.id}`;

const EMPTY_MOVIES: Channel[] = [];
const EMPTY_SERIES: SeriesSummary[] = [];
type SeriesSummary = Pick<SeriesInfo, "id" | "name" | "posterUrl" | "groupTitle">;

/** A film or series saved to My List, as Home's row shows it. */
interface MyListTitle {
  kind: "movie" | "series";
  id: string;
  name: string;
  imageUrl?: string;
  /** Set for a film: what to play. */
  movie?: Channel;
}

/** Where focus starts on a fresh Home: Live TV, the first card. */
const DEFAULT_FOCUS_ID = "live";

/**
 * What was last chosen on Home, so coming back (Home remounts on every tab
 * switch — see App.tsx) lands focus where the user left rather than always
 * resetting to the first card. Module-level on purpose: it only needs to
 * outlive HomeScreen's own mount, not an app restart.
 */
let lastSelectedId: string = DEFAULT_FOCUS_ID;

/** Test-only: forgets the remembered card so each test starts from a fresh Home. */
export function __resetHomeFocusMemoryForTests(): void {
  lastSelectedId = DEFAULT_FOCUS_ID;
}

/**
 * The whole page as one focus graph. The header is the profile chip on the
 * left and, in the top-right corner, the playlist chip (when there's more
 * than one playlist), Search and Refresh. Below it the rows — the five
 * top-row cards, up to two rows of My List's channels, Recently Watched, then My List's films and
 * series — link Up/Down by nearest column. Up from the cards reaches the
 * header item above: the profile chip over the left half, Search over
 * Series and Guide, Refresh over Settings.
 */
function buildHomeFocusGraph(rows: string[][], hasPlaylistChip: boolean, onSelect: (id: string) => void): FocusNode[] {
  const primaryIds = rows[0];
  const lastPrimary = primaryIds[primaryIds.length - 1];
  const rightIds = [...(hasPlaylistChip ? [PLAYLIST_CHIP_ID] : []), SEARCH_BUTTON_ID, REFRESH_ID];
  const headerNodes: FocusNode[] = [
    { id: PROFILE_SWITCHER_FOCUS_ID, neighbors: { right: rightIds[0], down: primaryIds[0] } },
    ...rightIds.map((id, index) => ({
      id,
      neighbors: { left: rightIds[index - 1] ?? PROFILE_SWITCHER_FOCUS_ID, right: rightIds[index + 1], down: lastPrimary },
    })),
  ];
  const headerAbove = (index: number) =>
    index === primaryIds.length - 1 ? REFRESH_ID : index >= Math.floor(primaryIds.length / 2) ? SEARCH_BUTTON_ID : PROFILE_SWITCHER_FOCUS_ID;
  const bodyNodes = buildShelfFocusGraph(rows).map((node, index) =>
    index < primaryIds.length ? { ...node, neighbors: { ...node.neighbors, up: headerAbove(index) } } : node,
  );
  return [...headerNodes, ...bodyNodes].map((node) => ({ ...node, onSelect: () => onSelect(node.id) }));
}

export interface HomeScreenProps {
  source: PlaylistSource;
  /** Every configured playlist — the header offers switching between them when there's more than one. */
  sources?: PlaylistSource[];
  onSelectSource?: (sourceId: string) => void;
  platform: PlatformId;
  profile: Profile;
  onSelectTile: (tileId: string) => void;
  onOpenProfiles: () => void;
  /** The lineup lets the player change channel with CH+/CH− and number keys. */
  onPlayChannel: (channel: Channel, lineup: ChannelLineup) => void;
  /** resume: continue where it was left (no Resume/Start Over prompt). */
  onPlayMovie: (movie: Channel, options?: { resume?: boolean }) => void;
  /** Plays the series' saved episode (continuing it, or the next one). */
  onContinueSeries: (entry: WatchHistoryEntry) => void;
  onOpenSeries: (seriesId: string) => void;
  /** Bumped by the app whenever the player closes, so Recently Watched re-reads. */
  refreshKey?: number;
  /** True while PlayerScreen is open on top of Home — Home's own remote input is off meanwhile. */
  isPlaybackOpen?: boolean;
}

/**
 * Home, laid out like Apple TV / Google TV without the hero artwork or
 * carousels: a top bar (profile chip, clock; Search and Refresh Playlist as
 * icons in the top-right corner), the four destinations and Settings as
 * cards, then — in the same grid, no heading — up to nine channels from My
 * List, newest first, and a See all card for My List; then Recently Watched (the last
 * four films and episodes, as compact cards) and My List's latest ten films
 * and series. Back exits the app.
 *
 * Everything here is a local read: history and My List from localStorage,
 * and — only when My List has something in it — the live channel list and
 * the saved titles from the local tables. The one network call Home makes is the user-initiated
 * Refresh. The footer's playlist name/expiry comes from the cache the sync
 * manager's sign-in stage keeps, and its sync line from sync-store.ts and
 * the tables' own sync records.
 */
export function HomeScreen({
  source,
  sources = [],
  onSelectSource,
  platform,
  profile,
  onSelectTile,
  onOpenProfiles,
  onPlayChannel,
  onPlayMovie,
  onContinueSeries,
  onOpenSeries,
  refreshKey = 0,
  isPlaybackOpen = false,
}: HomeScreenProps): JSX.Element {
  const setGraph = useFocusStore((state) => state.setGraph);
  const clearGraph = useFocusStore((state) => state.clearGraph);

  // Set while a manual refresh is in flight so the Refresh icon can show a
  // spinning affordance instead of looking like a no-op click.
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [toast, setToast] = useState<{ message: string; tone: "success" | "error" } | null>(null);
  const dismissToast = useCallback(() => setToast(null), []);

  // A forced sync of every stage (see sync/sync-manager.ts) — real work
  // regardless of freshness, never a page reload. Joins a sync that's
  // already running rather than downloading everything twice. The result is
  // reported in a toast: what's now stored, or what failed and why.
  const isRefreshingRef = useRef(false);
  const handleRefresh = useCallback(() => {
    if (isRefreshingRef.current) return;
    isRefreshingRef.current = true;
    setIsRefreshing(true);
    setToast(null);
    void syncSource(source, { trigger: "manual", force: true })
      .then(async (outcome) => {
        const failure = describeSyncFailure(getSourceSyncState(source.id), source);
        const anySynced = Object.values(outcome.stages).some((status) => status === "synced");
        if (failure && !anySynced) {
          setToast({ tone: "error", message: `Refresh failed: ${failure.message} Press Refresh Playlist to try again.` });
          return;
        }
        if (failure) {
          setToast({ tone: "error", message: `Updated, except ${failure.message}` });
          return;
        }
        const counts = formatCounts(await readSyncSummary(source));
        setToast({ tone: "success", message: counts ? `Playlist updated · ${counts}` : "Playlist updated" });
      })
      .finally(() => {
        isRefreshingRef.current = false;
        setIsRefreshing(false);
      });
  }, [source]);

  // Footer status: what's syncing right now, why the last sync failed, or how fresh the data is.
  const syncState = useSourceSyncState(source.id);
  const syncSummary = useSyncSummary(source);
  const runningLabel = describeRunningSync(syncState);
  const failure = describeSyncFailure(syncState, source);
  const syncStatus = runningLabel
    ? runningLabel
    : failure
      ? "Last refresh failed · press Refresh Playlist to retry"
      : syncSummary.lastSyncedAt !== null
        ? `Updated ${formatSyncedAgo(syncSummary.lastSyncedAt)}`
        : null;

  const mountedAtRef = useRef(Date.now());
  const handleBack = useCallback(() => {
    if (Date.now() - mountedAtRef.current < BACK_TO_EXIT_GRACE_MS) return;
    window.close();
  }, []);

  const loadInfo = useCallback(() => loadPlaylistInfo(source), [source]);
  const { data: playlistInfo } = useCachedContent(`playlist-info:${source.id}`, "playlist-info", loadInfo, EMPTY_PLAYLIST_INFO, {
    enabled: false,
  });

  // Recently Watched: the latest films and series, newest first (channels are in the grid under the top row).
  const recent = useMemo(() => {
    void refreshKey;
    return loadWatchHistory(profile.id, source.id)
      .filter((e) => e.kind !== "live")
      .slice(0, RECENT_LIMIT);
  }, [profile.id, source.id, refreshKey]);

  // My List, newest first.
  const favoritesRevision = useFavoritesRevision();
  const favorites = useMemo(() => {
    void favoritesRevision;
    return loadFavorites(profile.id)
      .filter((f) => f.sourceId === source.id)
      .reverse();
  }, [profile.id, source.id, favoritesRevision]);
  const liveFavoriteIds = useMemo(() => favorites.filter((f) => f.contentKind === "live").map((f) => f.contentId), [favorites]);

  // My List's films and series: the latest few, resolved from the local catalog tables.
  const savedTitles = useMemo(() => favorites.filter((f) => f.contentKind !== "live").slice(0, MY_TITLES_LIMIT), [favorites]);
  const savedMovieIds = useMemo(() => savedTitles.filter((f) => f.contentKind === "movie").map((f) => f.contentId), [savedTitles]);
  const savedSeriesIds = useMemo(() => savedTitles.filter((f) => f.contentKind === "series").map((f) => f.contentId), [savedTitles]);
  const savedMovies = useSavedRecords(source, "vod", savedMovieIds, EMPTY_MOVIES);
  const savedSeries = useSavedRecords<SeriesSummary>(source, "series", savedSeriesIds, EMPTY_SERIES);
  const myTitles = useMemo<MyListTitle[]>(() => {
    const movieById = new Map(savedMovies.map((m) => [m.id, m]));
    const seriesById = new Map(savedSeries.map((x) => [x.id, x]));
    return savedTitles.flatMap((f): MyListTitle[] => {
      if (f.contentKind === "movie") {
        const movie = movieById.get(f.contentId);
        return movie ? [{ kind: "movie", id: movie.id, name: movie.name, imageUrl: movie.logoUrl, movie }] : [];
      }
      const info = seriesById.get(f.contentId);
      return info ? [{ kind: "series", id: info.id, name: info.name, imageUrl: info.posterUrl }] : [];
    });
  }, [savedTitles, savedMovies, savedSeries]);
  const { channels: liveChannels } = useLiveChannels(source, { enabled: liveFavoriteIds.length > 0 });
  const numberedLive = useMemo(() => withChannelNumbers(liveChannels), [liveChannels]);
  const favoriteChannels = useMemo(() => {
    const byId = new Map(numberedLive.map((c) => [c.id, c]));
    return liveFavoriteIds.flatMap((id) => byId.get(id) ?? []);
  }, [numberedLive, liveFavoriteIds]);
  // The channels Home's grid shows, followed by My List's See all card.
  const homeChannels = useMemo(() => favoriteChannels.slice(0, MY_CHANNELS_LIMIT), [favoriteChannels]);

  const openRecent = useCallback(
    (entry: WatchHistoryEntry) => {
      if (entry.kind === "movie") {
        onPlayMovie({ id: entry.contentId, name: entry.title, streamUrl: entry.streamUrl ?? "", logoUrl: entry.imageUrl, kind: "movie" }, { resume: !entry.finished });
      } else if (entry.finished) {
        onOpenSeries(entry.contentId);
      } else {
        onContinueSeries(entry);
      }
    },
    [onPlayMovie, onOpenSeries, onContinueSeries],
  );
  const openTitle = useCallback((title: MyListTitle) => (title.movie ? onPlayMovie(title.movie) : onOpenSeries(title.id)), [onPlayMovie, onOpenSeries]);
  const openChannel = useCallback(
    (channel: Channel) => onPlayChannel(channel, { lineup: favoriteChannels, directory: numberedLive }),
    [onPlayChannel, favoriteChannels, numberedLive],
  );

  // Playlist switching: a header chip, shown only when there's something to switch to.
  const canSwitchPlaylist = sources.length > 1 && onSelectSource !== undefined;
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const openPicker = useCallback(() => setIsPickerOpen(true), []);
  // Back on the chip once the picker closes — applied after the graph is rebuilt (focus() ignores ids not in it).
  const refocusChipRef = useRef(false);
  const closePicker = useCallback(() => {
    refocusChipRef.current = true;
    setIsPickerOpen(false);
  }, []);
  const selectPlaylist = useCallback(
    (sourceId: string) => {
      setIsPickerOpen(false);
      onSelectSource?.(sourceId);
    },
    [onSelectSource],
  );

  // What each focus id does on OK. Read through a ref so the graph only rebuilds when the layout changes.
  const selectRef = useRef<(id: string) => void>(() => {});
  selectRef.current = (id: string) => {
    if (id === PROFILE_SWITCHER_FOCUS_ID) return onOpenProfiles();
    if (id === PLAYLIST_CHIP_ID) return openPicker();
    if (id === REFRESH_ID) return handleRefresh();
    lastSelectedId = id;
    if (id === SEARCH_BUTTON_ID) return onSelectTile("search");
    if (id === SETTINGS_ID) return onSelectTile("settings");
    if (id === RECENT_SEE_ALL_ID) return onSelectTile("history");
    if (id === MY_LIST_SEE_ALL_ID) return onSelectTile("favourites");
    const entry = recent.find((candidate) => recentId(candidate) === id);
    if (entry) return openRecent(entry);
    const channel = homeChannels.find((candidate) => channelId(candidate) === id);
    if (channel) return openChannel(channel);
    const title = myTitles.find((candidate) => titleId(candidate) === id);
    if (title) return openTitle(title);
    onSelectTile(id);
  };

  const recentIds = recent.map(recentId);
  const channelIds = homeChannels.map(channelId);
  const titleIds = myTitles.map(titleId);
  const layoutKey = `${channelIds.join(",")}|${recentIds.join(",")}|${titleIds.join(",")}`;
  useEffect(() => {
    // The picker takes the D-pad while open: nothing behind it is reachable.
    if (isPickerOpen) {
      setGraph(SCOPE, []);
      return;
    }
    // The channels continue Home's grid, five to a row, ending with My List's See all card.
    const channelCells = channelIds.length > 0 ? [...channelIds, MY_LIST_GRID_SEE_ALL_ID] : [];
    const channelRows: string[][] = [];
    for (let i = 0; i < channelCells.length; i += HOME_COLUMNS) channelRows.push(channelCells.slice(i, i + HOME_COLUMNS));
    const rows = [
      PRIMARY_TILES.map((tile) => tile.id),
      ...channelRows,
      ...(recentIds.length > 0 ? [[...recentIds, RECENT_SEE_ALL_ID]] : []),
      ...(titleIds.length > 0 ? [[...titleIds, MY_LIST_SEE_ALL_ID]] : []),
    ];
    const nodes = buildHomeFocusGraph(rows, canSwitchPlaylist, (id) => selectRef.current(id));
    setGraph(SCOPE, nodes, nodes.some((node) => node.id === lastSelectedId) ? lastSelectedId : DEFAULT_FOCUS_ID);
    if (refocusChipRef.current) {
      refocusChipRef.current = false;
      useFocusStore.getState().focus(PLAYLIST_CHIP_ID);
    }
    // layoutKey stands in for recentIds and channelIds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setGraph, layoutKey, canSwitchPlaylist, isPickerOpen]);
  useEffect(() => () => clearGraph(SCOPE), [clearGraph]);

  // The page scrolls; back at the header or the destination cards, scroll the page all the way to the
  // top — not just the header into view, which would leave the top safe-area margin scrolled off and the
  // focused (enlarged) header button clipped at the screen edge. scrollTop rather than scrollTo(), which
  // older webOS browsers lack on elements.
  useEffect(() => {
    const topIds = new Set([PROFILE_SWITCHER_FOCUS_ID, PLAYLIST_CHIP_ID, SEARCH_BUTTON_ID, REFRESH_ID, SETTINGS_ID, ...PRIMARY_TILES.map((tile) => tile.id)]);
    return useFocusStore.subscribe((state, prev) => {
      if (state.focusedId !== prev.focusedId && state.focusedId && topIds.has(state.focusedId)) {
        (document.scrollingElement ?? document.documentElement).scrollTop = 0;
      }
    });
  }, []);

  // Every item carries its own node onSelect (see buildHomeFocusGraph),
  // which the focus store's select() invokes — so the only screen-level
  // handler is Back, which exits the app.
  useRemoteInput(platform, { onBack: () => (isPickerOpen ? closePicker() : handleBack()) }, !isPlaybackOpen);

  const select = (id: string) => () => selectRef.current(id);

  return (
    // Animated even on TVs: the mesh drifts on the compositor only (see
    // MeshBackground), and Home has nothing else competing for the GPU.
    <MeshBackground animate baseColor={HOME_BASE_COLOR}>
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        // TV-safe-area inset: most TVs overscan (crop) a few percent at each
        // edge, so the top and bottom keep the header and footer inside the visible area.
        padding: "2.5vh 0",
        boxSizing: "border-box",
      }}
    >
      <header
        style={{
          position: "relative",
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          flexShrink: 0,
          padding: `0 ${BROWSE_SIDE_PADDING}`,
        }}
      >
        {/* Sized to the chip, not Focusable's default 100% — otherwise the wrapper spans the whole header. */}
        <Focusable id={PROFILE_SWITCHER_FOCUS_ID} style={{ width: "auto", height: "auto" }}>
          <ProfileSwitcher profile={profile} onOpen={onOpenProfiles} />
        </Focusable>
        <div style={{ position: "absolute", left: "50%", top: 0, transform: "translateX(-50%)" }}>
          <Clock />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
          {canSwitchPlaylist && (
            <Focusable id={PLAYLIST_CHIP_ID} style={{ width: "auto", height: "auto" }}>
              <PlaylistChip source={source} onOpen={openPicker} />
            </Focusable>
          )}
          <SearchButton id={SEARCH_BUTTON_ID} onSelect={select(SEARCH_BUTTON_ID)} iconOnly />
          <HeaderButton id={REFRESH_ID} label="Refresh Playlist" icon={RefreshCw} onSelect={select(REFRESH_ID)} iconOnly spinning={isRefreshing} />
        </div>
      </header>

      <main style={{ flex: 1 }}>
        {/* One grid: the top-row cards, then My List's channels (up to two rows) under them in the same columns. */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${HOME_COLUMNS}, ${HOME_CARD_WIDTH})`,
            columnGap: BROWSE_GAP,
            rowGap: HOME_ROW_GAP,
            padding: `3rem ${BROWSE_SIDE_PADDING} 3.5rem`,
          }}
        >
          {PRIMARY_TILES.map((tile) => (
            <PrimaryTile key={tile.id} tile={tile} onSelect={select(tile.id)} />
          ))}
          {homeChannels.map((channel) => (
            <ChannelTile
              key={channel.id}
              id={channelId(channel)}
              title={channel.name}
              subtitle={channel.number !== undefined ? `CH ${channel.number}` : undefined}
              imageUrl={channel.logoUrl}
              seed={channel.id}
              isEditing={false}
              raised
              width="100%"
              onSelect={select(channelId(channel))}
            />
          ))}
          {homeChannels.length > 0 && (
            <SeeAllCard id={MY_LIST_GRID_SEE_ALL_ID} label="My List" shape="wide" width="100%" onSelect={select(MY_LIST_GRID_SEE_ALL_ID)} />
          )}
        </div>

        {/* Sections with nothing in them aren't shown at all. */}
        {recent.length > 0 && (
          // A light row rather than a shelf of posters: no sideways scrolling, a small thumbnail per
          // card, in the grid's columns — the last four watched, then See all.
          <section style={{ marginBottom: "3rem" }}>
            <h2 style={{ fontSize: TV_HEADING, fontWeight: 600, color: "var(--accent)", margin: `0 ${BROWSE_SIDE_PADDING} 1.5rem` }}>Recently Watched</h2>
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${HOME_COLUMNS}, ${HOME_CARD_WIDTH})`, columnGap: BROWSE_GAP, padding: `0 ${BROWSE_SIDE_PADDING}` }}>
              {recent.map((entry) => (
                <RecentCard key={recentId(entry)} id={recentId(entry)} entry={entry} onSelect={select(recentId(entry))} />
              ))}
              <SeeAllCard
                id={RECENT_SEE_ALL_ID}
                label="Recently Watched"
                width="100%"
                height={RECENT_CARD_HEIGHT}
                focusedScale={RECENT_FOCUSED_SCALE}
                onSelect={select(RECENT_SEE_ALL_ID)}
              />
            </div>
          </section>
        )}

        {myTitles.length > 0 && (
          <Shelf
            title="My List · Movies & Series"
            items={myTitles}
            getId={titleId}
            leftInset={BROWSE_SIDE_PADDING}
            trailing={<SeeAllCard id={MY_LIST_SEE_ALL_ID} label="My List" onSelect={select(MY_LIST_SEE_ALL_ID)} />}
            trailingId={MY_LIST_SEE_ALL_ID}
            renderItem={(title) => (
              <FocusCard
                id={titleId(title)}
                title={title.name}
                imageUrl={title.imageUrl}
                width={POSTER_WIDTH}
                placeholderIcon={title.kind === "movie" ? SECTION_ICONS.movies : SECTION_ICONS.series}
                onSelect={select(titleId(title))}
              />
            )}
          />
        )}
      </main>

      <footer style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "2rem", flexShrink: 0, padding: `0 ${BROWSE_SIDE_PADDING}` }}>
        <PlaylistStatusBar
          // Only when there's no playlist chip in the header to show it.
          name={canSwitchPlaylist ? undefined : playlistInfo.name || source.name || undefined}
          expiresAt={playlistInfo.name ? playlistInfo.expiresAt : undefined}
          syncStatus={syncStatus}
          syncTone={runningLabel ? "running" : failure ? "failed" : "ok"}
        />
        <div style={{ fontSize: "1.125rem", fontWeight: 500, color: "rgba(235,236,242,0.4)" }}>Version: {__APP_VERSION__}</div>
      </footer>
    </div>
    {toast && <Toast message={toast.message} tone={toast.tone} onDismiss={dismissToast} />}
    {isPickerOpen && <PlaylistPicker sources={sources} activeSourceId={source.id} onSelect={selectPlaylist} onClose={closePicker} />}
    </MeshBackground>
  );
}

const DAY_MS = 86_400_000;
/** Within this many days of expiry the chip turns amber, so there's time to renew. */
const EXPIRY_WARNING_DAYS = 30;

type ExpiryTone = "ok" | "soon" | "expired" | "unknown";

/** The expiry chip's wording and tone — "Expires Sep 15, 2027", "Expires in 12 days", "Expired Sep 1, 2026", "No expiry". */
export function describeExpiry(expiresAt: Date | null | undefined, now = Date.now()): { label: string; tone: ExpiryTone } {
  if (expiresAt === undefined) return { label: "Expiry unknown", tone: "unknown" };
  if (expiresAt === null) return { label: "No expiry", tone: "ok" };
  const date = expiresAt.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  const daysLeft = Math.ceil((expiresAt.getTime() - now) / DAY_MS);
  if (daysLeft <= 0) return { label: `Expired ${date}`, tone: "expired" };
  if (daysLeft <= EXPIRY_WARNING_DAYS) return { label: daysLeft === 1 ? "Expires tomorrow" : `Expires in ${daysLeft} days`, tone: "soon" };
  return { label: `Expires ${date}`, tone: "ok" };
}

/** Plain text while the expiry is fine; a pulsing dot and coloured text only when it needs attention (amber in the last month, red once expired). */
const EXPIRY_STYLES: Record<ExpiryTone, { dot?: string; text?: string }> = {
  ok: {},
  soon: { dot: "#f5b83d", text: "#f5c46b" },
  expired: { dot: "#ff5c5c", text: "#ff8a8a" },
  unknown: {},
};

/**
 * Home's footer: the current playlist as one quiet, informational line —
 * expiry · sync status, each led by a small status dot. The playlist's
 * name leads the line only when there's a single playlist — otherwise it's
 * already in the header's playlist chip. Colour is kept to the dots unless
 * something needs attention (expiry within a month or past, a failed
 * refresh); a sync in progress shows a small spinning icon instead of a
 * dot. No surface or glow, so it never competes with the tiles above it.
 */
function PlaylistStatusBar({
  name,
  expiresAt,
  syncStatus,
  syncTone,
}: {
  /** Set only when the header has no playlist chip (a single playlist). */
  name?: string;
  expiresAt: Date | null | undefined;
  syncStatus: string | null;
  syncTone: "running" | "failed" | "ok";
}): JSX.Element {
  const expiry = describeExpiry(expiresAt);
  const expiryStyle = EXPIRY_STYLES[expiry.tone];

  return (
    <div
      role="status"
      aria-label="Current playlist"
      style={{
        display: "flex",
        alignItems: "center",
        gap: "0.875rem",
        minWidth: 0,
        maxWidth: "75vw",
        fontSize: "1.125rem",
        fontWeight: 500,
        color: "rgba(235,236,242,0.55)",
        whiteSpace: "nowrap",
      }}
    >
      <style>{`
        @keyframes home-status-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        @keyframes home-status-pulse { 0% { transform: scale(1); opacity: 0.55; } 70%, 100% { transform: scale(2.6); opacity: 0; } }
      `}</style>
      {name && (
        <>
          <StatusItem indicator={<ListVideo size="1.125rem" strokeWidth={2} aria-hidden style={{ flexShrink: 0, opacity: 0.8 }} />}>
            <span style={{ color: "rgba(235,236,242,0.8)", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis" }}>{name}</span>
          </StatusItem>
          <Dot />
        </>
      )}
      <StatusItem indicator={expiryStyle.dot ? <StatusDot color={expiryStyle.dot} pulse /> : null} color={expiryStyle.text}>
        {expiry.label}
      </StatusItem>
      {syncStatus && (
        <>
          <Dot />
          <StatusItem
            indicator={
              syncTone === "running" ? (
                <RefreshCw size="1.125rem" strokeWidth={2} aria-hidden style={{ flexShrink: 0, opacity: 0.8, animation: "home-status-spin 1.1s linear infinite" }} />
              ) : (
                <StatusDot color={syncTone === "failed" ? "#ff5c5c" : "#2ecc8a"} pulse={syncTone === "ok"} />
              )
            }
            color={syncTone === "failed" ? "#ff8a8a" : undefined}
          >
            {syncStatus}
          </StatusItem>
        </>
      )}
    </div>
  );
}

function StatusItem({ indicator, color, children }: { indicator: React.ReactNode; color?: string; children: React.ReactNode }): JSX.Element {
  return (
    <span style={{ display: "flex", alignItems: "center", gap: "0.625rem", minWidth: 0, color }}>
      {indicator}
      {children}
    </span>
  );
}

/** A small coloured dot; `pulse` adds a soft expanding ring (transform/opacity only — cheap on TV GPUs). */
function StatusDot({ color, pulse }: { color: string; pulse: boolean }): JSX.Element {
  return (
    <span aria-hidden style={{ position: "relative", width: "0.625rem", height: "0.625rem", flexShrink: 0 }}>
      {pulse && <span style={{ position: "absolute", inset: 0, borderRadius: "50%", background: color, animation: "home-status-pulse 2.4s ease-out infinite" }} />}
      <span style={{ position: "absolute", inset: 0, borderRadius: "50%", background: color }} />
    </span>
  );
}

function Dot(): JSX.Element {
  return <span aria-hidden style={{ flexShrink: 0, opacity: 0.5 }}>·</span>;
}

/**
 * A top-row card's face: its own colour as a gradient. Unfocused, a dark veil (a second gradient
 * layer over the colour) keeps the row rich but calm; focused, the veil lifts so the card shows its
 * full colour, with a light top edge, while LiftSurface raises it with a glow in the same colour.
 * Static backgrounds only — no filters, blur or extra layers — so it costs the TV GPU nothing extra.
 */
function tileFaceStyle(tile: HomeTile, isFocused: boolean): React.CSSProperties {
  const colour = `linear-gradient(160deg, ${tile.color.from} 0%, ${tile.color.to} 100%)`;
  return {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: isFocused ? colour : `linear-gradient(rgba(10,10,11,0.38), rgba(10,10,11,0.38)), ${colour}`,
    boxShadow: isFocused
      ? "inset 0 1px 0 rgba(255,255,255,0.4), inset 0 0 0 1px rgba(255,255,255,0.18)"
      : "inset 0 1px 0 rgba(255,255,255,0.14), inset 0 0 0 1px rgba(255,255,255,0.06)",
    color: isFocused ? "#ffffff" : "rgba(255,255,255,0.88)",
  };
}

/** Height of a Recently Watched card — a compact strip, not a poster. */
const RECENT_CARD_HEIGHT = "8.5rem";
const RECENT_SHADOW = "0 1rem 2rem -0.5rem rgba(0,0,0,0.6)";
const RECENT_FOCUSED_SCALE = 1.05;

function recentFaceStyle(isFocused: boolean): React.CSSProperties {
  return {
    height: RECENT_CARD_HEIGHT,
    display: "flex",
    alignItems: "center",
    // The same dark slate as the channel tiles above and every See all card.
    background: slateBackground(isFocused),
    boxShadow: slateEdge(isFocused),
  };
}

/**
 * A recently watched film or episode as a compact card: a small thumbnail beside its title and
 * where it's up to, with a thin progress bar along the bottom. Light on purpose — one small image
 * per card, a smaller lift and shadow than a poster — so Home scrolls smoothly on a TV.
 */
function RecentCard({ id, entry, onSelect }: { id: string; entry: WatchHistoryEntry; onSelect: () => void }): JSX.Element {
  const isFocused = useIsFocused(id);
  const progress = entry.finished ? undefined : progressOf(entry);
  const subtitle = cardSubtitle(entry);
  return (
    <Focusable id={id}>
      <LiftSurface as="button" isFocused={isFocused} radius={CARD_RADIUS} focusedScale={RECENT_FOCUSED_SCALE} shadow={RECENT_SHADOW} onClick={onSelect} faceStyle={recentFaceStyle(isFocused)}>
        <div style={{ width: "4.75rem", height: "7rem", margin: "0 1rem 0 0.75rem", borderRadius: "0.5rem", overflow: "hidden", flexShrink: 0 }}>
          <URLImage src={entry.imageUrl} alt="" seed={entry.contentId} placeholderIcon={entry.kind === "movie" ? SECTION_ICONS.movies : SECTION_ICONS.series} />
        </div>
        <div style={{ flex: 1, minWidth: 0, paddingRight: "1rem", textAlign: "left" }}>
          <div style={{ fontSize: TV_TEXT, fontWeight: 700, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{entry.title}</div>
          {subtitle && (
            <div style={{ marginTop: "0.375rem", fontSize: "1.0625rem", color: "rgba(255,255,255,0.65)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {subtitle}
            </div>
          )}
        </div>
        {progress !== undefined && (
          <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: "0.3rem", background: "rgba(255,255,255,0.15)" }}>
            <div style={{ width: `${Math.round(progress * 100)}%`, height: "100%", background: "var(--accent)" }} />
          </div>
        )}
      </LiftSurface>
    </Focusable>
  );
}

/** A top-row card: 16:9 like the channel tiles under it, icon over its label. */
function PrimaryTile({ tile, onSelect }: { tile: HomeTile; onSelect: () => void }): JSX.Element {
  const isFocused = useIsFocused(tile.id);
  const Icon = tile.icon;

  return (
    <Focusable id={tile.id}>
      <LiftSurface
        as="button"
        isFocused={isFocused}
        radius={CARD_RADIUS}
        onClick={onSelect}
        shadow={`0 2.5rem 4rem -1rem rgba(0,0,0,0.75), 0 1rem 2rem rgba(0,0,0,0.45), 0 0 3rem -0.25rem ${tile.color.glow}`}
        faceStyle={{ ...tileFaceStyle(tile, isFocused), aspectRatio: "16 / 9", flexDirection: "column", gap: "1rem" }}
      >
        <Icon size="3.75rem" strokeWidth={1.5} color="currentColor" />
        <span style={{ fontSize: "1.75rem", fontWeight: 700 }}>{tile.label}</span>
      </LiftSurface>
    </Focusable>
  );
}
