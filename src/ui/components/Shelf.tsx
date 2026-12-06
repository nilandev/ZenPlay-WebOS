import { useEffect, useMemo, useRef } from "react";
import { FocusScrollManagedContext } from "../focus/Focusable.js";
import { useFocusStore } from "../focus/focus-store.js";
import { BROWSE_CONTENT_LEFT, BROWSE_GAP, BROWSE_SIDE_PADDING, TV_HEADING } from "../tv-metrics.js";

export interface ShelfProps<T> {
  /** Row heading; omit for a bare row (e.g. the episode row under season tabs). */
  title?: string;
  items: T[];
  getId: (item: T) => string;
  renderItem: (item: T) => React.ReactNode;
  /** Optional extra card after the items (e.g. SeeAllCard), and its focus id so the row scrolls to it too. */
  trailing?: React.ReactNode;
  trailingId?: string;
  /** Left inset of the row. Defaults to BROWSE_CONTENT_LEFT (clearing the category rail); pages without the rail pass BROWSE_SIDE_PADDING. */
  leftInset?: string;
}

/**
 * A horizontally-scrolling row of focusable cards, Apple TV "shelf" style.
 * The row scrolls only when the focused card isn't already in view (see shelfScrollTarget); focus-graph wiring
 * (left/right within the row, up/down across rows) is the caller's job via
 * buildShelfFocusGraph, since only the screen composing multiple shelves
 * knows the full cross-row layout.
 *
 * Follows focus via a store subscription rather than subscribing to
 * focusedId as render state: a D-pad press then re-renders only the two
 * cards whose focused state actually changed (each FocusCard subscribes to
 * its own id), not every card in every shelf on screen. Scrolling is also
 * owned entirely here (FocusScrollManagedContext switches off Focusable's
 * own scrollIntoView for the cards inside), so there's exactly one scroll
 * request per press instead of two competing ones.
 */
/** A focused card grows (LiftSurface's scale 1.1, ~5% each side): keep that much clear when deciding it's in view. */
const FOCUS_GROWTH = 0.05;

/**
 * Where a shelf should scroll to show the focused card, or null to stay put. Apple TV-style: the row
 * only moves when the card isn't already fully in view, and then just far enough to bring it in at
 * the row's own inset — so moving Down from the 5th column of one row onto the 5th card of the next,
 * already on screen, doesn't slide that row along. (Centring every focused card did, which looked odd.)
 * Positions are in the track's own coordinates: its padding is the row's left inset and right margin.
 */
export function shelfScrollTarget(m: {
  scrollLeft: number;
  clientWidth: number;
  paddingLeft: number;
  paddingRight: number;
  cardLeft: number;
  cardWidth: number;
}): number | null {
  const margin = m.cardWidth * FOCUS_GROWTH;
  const cardStart = m.cardLeft - margin;
  const cardEnd = m.cardLeft + m.cardWidth + margin;
  const viewStart = m.scrollLeft + m.paddingLeft;
  const viewEnd = m.scrollLeft + m.clientWidth - m.paddingRight;
  let target: number | null = null;
  if (cardStart < viewStart) target = Math.max(0, cardStart - m.paddingLeft);
  else if (cardEnd > viewEnd) target = cardEnd + m.paddingRight - m.clientWidth;
  // Already there (e.g. the first card, whose lift reaches into the row's inset at scroll 0).
  return target !== null && Math.abs(target - m.scrollLeft) >= 1 ? target : null;
}

export function Shelf<T>({ title, items, getId, renderItem, trailing, trailingId, leftInset = BROWSE_CONTENT_LEFT }: ShelfProps<T>): JSX.Element {
  const sectionRef = useRef<HTMLElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);

  // getId is typically an inline arrow from the caller — read through a ref
  // so a parent re-render doesn't rebuild the id set and re-subscribe.
  const getIdRef = useRef(getId);
  getIdRef.current = getId;
  const ids = useMemo(() => {
    const set = new Set(items.map((item) => getIdRef.current(item)));
    if (trailingId) set.add(trailingId);
    return set;
  }, [items, trailingId]);

  useEffect(() => {
    function scrollToFocused(focusedId: string | null): void {
      const track = trackRef.current;
      if (!focusedId || !ids.has(focusedId) || !track) return;
      const focusedEl = Array.from(track.querySelectorAll<HTMLElement>("[data-focus-id]")).find((el) => el.dataset.focusId === focusedId);
      if (!focusedEl) return;
      // Scroll only as far as needed to show the card (see shelfScrollTarget). The track is
      // position: relative, so offsetLeft is measured against it; setting scrollLeft picks up the
      // track's own scroll-behavior: smooth.
      const style = getComputedStyle(track);
      const target = shelfScrollTarget({
        scrollLeft: track.scrollLeft,
        clientWidth: track.clientWidth,
        paddingLeft: parseFloat(style.paddingLeft) || 0,
        paddingRight: parseFloat(style.paddingRight) || 0,
        cardLeft: focusedEl.offsetLeft,
        cardWidth: focusedEl.offsetWidth,
      });
      if (target !== null) track.scrollLeft = target;
      sectionRef.current?.scrollIntoView?.({ block: "nearest" });
    }

    scrollToFocused(useFocusStore.getState().focusedId);
    return useFocusStore.subscribe((state, prev) => {
      if (state.focusedId !== prev.focusedId) scrollToFocused(state.focusedId);
    });
  }, [ids]);

  if (items.length === 0) return <></>;

  return (
    <section ref={sectionRef} style={{ marginBottom: "2.5rem" }}>
      {title && (
        // The title in the accent, as on the other ZenPlay apps.
        <h2
          style={{
            fontSize: TV_HEADING,
            fontWeight: 600,
            color: "var(--accent)",
            margin: `0 0 -0.5rem ${leftInset}`,
          }}
        >
          {title}
        </h2>
      )}
      <div
        ref={trackRef}
        style={{
          position: "relative",
          display: "flex",
          gap: BROWSE_GAP,
          overflowX: "auto",
          // overflow-x: auto forces overflow-y to clip too (the two axes
          // can't be independently visible/auto per spec), so the padding
          // has to contain FocusCard's focused-state lift — otherwise it gets
          // cut off by this track. Top: the scale(1.1) growth (~1.3rem on a
          // POSTER_WIDTH card). Bottom: that growth plus the lift shadow
          // falling beneath the card (see FocusCard's shadow).
          padding: `2.25rem ${BROWSE_SIDE_PADDING} 3.5rem ${leftInset}`,
          scrollbarWidth: "none",
          scrollBehavior: "smooth",
        }}
      >
        <FocusScrollManagedContext.Provider value={true}>
          {items.map((item) => (
            <div key={getId(item)} style={{ flex: "0 0 auto" }}>
              {renderItem(item)}
            </div>
          ))}
          {trailing && <div style={{ flex: "0 0 auto" }}>{trailing}</div>}
        </FocusScrollManagedContext.Provider>
      </div>
    </section>
  );
}
