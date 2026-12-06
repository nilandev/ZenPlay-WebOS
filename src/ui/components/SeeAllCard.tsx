import { ArrowRight } from "lucide-react";
import { Focusable } from "../focus/Focusable.js";
import { useIsFocused } from "../focus/focus-store.js";
import { slateBackground, slateEdge } from "../slate.js";
import { POSTER_WIDTH, TV_TEXT } from "../tv-metrics.js";
import { LiftSurface } from "./LiftSurface.js";

export interface SeeAllCardProps {
  id: string;
  /** What it opens (a category, My List, Recently Watched), shown under "See all". */
  label: string;
  onSelect: () => void;
  /** Defaults to POSTER_WIDTH; screens with a narrower content area pass their own card width. */
  width?: number | string;
  /** "poster" (2:3) matches a poster row; "wide" (16:9) matches a row of channel tiles, with its contents side by side. */
  shape?: "poster" | "wide";
  /** A fixed height instead of the shape's aspect ratio — to match a row of compact cards (Home's Recently Watched). */
  height?: string;
  /** How far it rises when focused — match the row's other cards. */
  focusedScale?: number;
}

/**
 * The one "See all" card used everywhere a row or grid stops short of everything it could show: it
 * opens the full list. Shaped like the cards around it (a poster, a wide channel tile, or a compact
 * strip) but always the same design — the dark slate face, a round arrow badge, "See all" and what it
 * opens. Focused, it lifts like any card and the badge fills with the accent, so it reads as the way on.
 */
export function SeeAllCard({ id, label, onSelect, width = POSTER_WIDTH, shape = "poster", height, focusedScale }: SeeAllCardProps): JSX.Element {
  const isFocused = useIsFocused(id);
  const wide = shape === "wide" || height !== undefined;
  const badgeSize = wide ? "3.5rem" : "4.5rem";

  return (
    <Focusable id={id}>
      <LiftSurface
        isFocused={isFocused}
        radius="1rem"
        width={width}
        focusedScale={focusedScale}
        role="button"
        tabIndex={-1}
        onClick={onSelect}
        faceStyle={{
          ...(height !== undefined ? { height } : { aspectRatio: wide ? "16 / 9" : "2 / 3" }),
          display: "flex",
          flexDirection: wide ? "row" : "column",
          alignItems: "center",
          justifyContent: "center",
          gap: wide ? "1rem" : "1.25rem",
          padding: wide ? "1rem 1.25rem" : "1.5rem",
          textAlign: wide ? "left" : "center",
          background: slateBackground(isFocused),
          boxShadow: slateEdge(isFocused),
          color: isFocused ? "#ffffff" : "rgba(235,236,242,0.8)",
        }}
      >
        <div
          style={{
            width: badgeSize,
            height: badgeSize,
            flexShrink: 0,
            borderRadius: 999,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: isFocused ? "var(--accent)" : "transparent",
            color: isFocused ? "var(--on-focus)" : "currentColor",
            boxShadow: isFocused ? "none" : "inset 0 0 0 2px currentColor",
          }}
        >
          <ArrowRight size={wide ? "1.75rem" : "2rem"} strokeWidth={2.25} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: wide ? "0.25rem" : "0.75rem", minWidth: 0, maxWidth: "100%", alignItems: wide ? "flex-start" : "center" }}>
          <div style={{ fontSize: wide ? "1.5rem" : "1.75rem", fontWeight: 800 }}>See all</div>
          <div style={{ fontSize: TV_TEXT, fontWeight: 500, opacity: 0.75, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%" }}>{label}</div>
        </div>
      </LiftSurface>
    </Focusable>
  );
}
