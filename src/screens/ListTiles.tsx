import { Focusable, LiftSurface, SECTION_ICONS, TV_TEXT, URLImage, useIsFocused } from "@ui";
import { X } from "lucide-react";

/** Red ✕ shown on every card while a list is in edit (remove) mode — My List and Recently Watched. */
export function RemoveBadge(): JSX.Element {
  return (
    <span
      aria-label="Remove"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        width: "2.5rem",
        height: "2.5rem",
        borderRadius: 999,
        background: "#e0332f",
        color: "#fff",
        boxShadow: "0 0.25rem 0.75rem rgba(0,0,0,0.5)",
      }}
    >
      <X size="1.5rem" strokeWidth={3} />
    </span>
  );
}

/** A channel in a list: a wide tile with its logo and name (and an optional line under it), lifting on focus like every other card. */
export function ChannelTile({
  id,
  title,
  subtitle,
  imageUrl,
  seed,
  isEditing,
  onSelect,
  width = "24rem",
  tinted = false,
}: {
  id: string;
  title: string;
  subtitle?: string;
  imageUrl?: string;
  seed: string;
  isEditing: boolean;
  onSelect: () => void;
  /** Defaults to the My List / Recently Watched tile size. */
  width?: string;
  /** A colour of its own (picked from `seed`) instead of the neutral grey — Home's My Channels. */
  tinted?: boolean;
}): JSX.Element {
  const isFocused = useIsFocused(id);
  const background = tinted
    ? tintedTileBackground(seed, isFocused)
    : isFocused
      ? "linear-gradient(160deg, #3a3d48 0%, #262830 100%)"
      : "linear-gradient(160deg, #23252d 0%, #17181d 100%)";
  return (
    <Focusable id={id}>
      <LiftSurface
        isFocused={isFocused}
        radius="1rem"
        width={width}
        role="button"
        tabIndex={-1}
        onClick={onSelect}
        // Every tile is exactly 16:9: the logo and the text are positioned inside the face rather than
        // laid out in flow, so a logo's own size (a tall or very large image) can never stretch the
        // tile — tiles in a row stay the same height whatever their artwork.
        faceStyle={{
          aspectRatio: "16 / 9",
          background,
        }}
      >
        <div style={{ position: "absolute", top: "1.25rem", left: "2.5rem", right: "2.5rem", bottom: subtitle ? "4.5rem" : "3.25rem" }}>
          <URLImage src={imageUrl} alt="" seed={seed} objectFit="contain" placeholderIcon={SECTION_ICONS.live} />
        </div>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, padding: subtitle ? "0 1.25rem 0.875rem" : "0 1.25rem 1rem", textAlign: "center" }}>
          <div style={{ fontSize: TV_TEXT, fontWeight: 700, color: "#fff", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</div>
          {subtitle && (
            <div style={{ marginTop: "0.25rem", fontSize: "1.0625rem", color: "rgba(255,255,255,0.65)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {subtitle}
            </div>
          )}
        </div>
        {isEditing && (
          <div style={{ position: "absolute", top: "0.75rem", right: "0.75rem" }}>
            <RemoveBadge />
          </div>
        )}
      </LiftSurface>
    </Focusable>
  );
}

/** A stable hue (0–359) for a string, so a channel always gets the same colour. */
function hueFor(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  return Math.abs(hash) % 360;
}

/**
 * A channel tile's own colour: a deep, muted gradient in a hue picked from the channel id — dark
 * enough that white text and most logos stay readable, coloured enough that a row of channels isn't
 * a run of identical grey slabs. Focused, it brightens a step. Comma hsl() syntax for older webOS browsers.
 */
function tintedTileBackground(seed: string, isFocused: boolean): string {
  const hue = hueFor(seed);
  return isFocused
    ? `linear-gradient(160deg, hsl(${hue}, 48%, 36%) 0%, hsl(${hue}, 42%, 20%) 100%)`
    : `linear-gradient(160deg, hsl(${hue}, 42%, 25%) 0%, hsl(${hue}, 36%, 13%) 100%)`;
}
