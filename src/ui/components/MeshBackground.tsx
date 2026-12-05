import type { ReactNode } from "react";
import { LITE_EFFECTS } from "../perf-tier.js";

interface MeshBlob {
  /** Keyframes name for this blob's drift. */
  name: string;
  color: string;
  /** Size and resting position, in viewport units so the mesh scales with the screen. */
  width: string;
  height: string;
  left: string;
  top: string;
  /** Where the drift carries it (alternating back and forth) — translate + scale only. */
  to: string;
  durationS: number;
}

/**
 * The washes over the stage, the same as the phone and Android TV apps: the
 * stage itself is a neutral gradient from charcoal to near-black (see the
 * root below); over it drift a faint light sheen upper-right and the barest
 * warmth upper-left — depth rather than flat black, with no colour cast, so
 * artwork and the amber accent stay the only colour on screen.
 */
const BLOBS: MeshBlob[] = [
  { name: "mesh-blob-sheen", color: "rgba(255,255,255,0.05)", width: "75vw", height: "65vw", left: "45vw", top: "-32vw", to: "translate(-10vw, 10vh) scale(1.1)", durationS: 29 },
  { name: "mesh-blob-warm", color: "rgba(184,102,26,0.07)", width: "70vw", height: "60vw", left: "-24vw", top: "-28vw", to: "translate(12vw, 8vh) scale(1.12)", durationS: 23 },
];

export interface MeshBackgroundProps {
  children: ReactNode;
  /**
   * Whether the lighting drifts. Defaults to on everywhere except
   * LITE_EFFECTS devices (webOS TVs), where screens stay static unless they
   * opt in — Home does, since it has nothing else on screen competing for
   * the GPU (unlike e.g. Live TV, which is also decoding a video preview).
   */
  animate?: boolean;
  /** Base colour under the washes. */
  baseColor?: string;
}

/**
 * Shared charcoal-to-black backdrop with slowly drifting colour washes
 * ("dynamic lighting"), used across Home, Live TV, Guide, Favourites and
 * the profile/settings screens so they read as one app.
 *
 * Each wash is its own element holding a soft radial gradient, rasterised
 * once and then moved and scaled with `transform` — which the compositor
 * animates on its own thread without repainting anything. (The previous
 * version animated background-position, which repainted three
 * viewport-sized gradients on the main thread every frame; that's why it
 * had been frozen on TVs.) Respects prefers-reduced-motion.
 */
export function MeshBackground({ children, animate = !LITE_EFFECTS, baseColor = "#0a0a0b" }: MeshBackgroundProps): JSX.Element {
  return (
    <div style={{ minHeight: "100vh", position: "relative", backgroundColor: baseColor, backgroundImage: "linear-gradient(180deg, #17181c 0%, #0b0b0d 50%, #060607 100%)" }}>
      <div aria-hidden style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
        {BLOBS.map((blob) => (
          <div
            key={blob.name}
            className="mesh-background-blob"
            style={{
              position: "absolute",
              left: blob.left,
              top: blob.top,
              width: blob.width,
              height: blob.height,
              background: `radial-gradient(closest-side, ${blob.color}, rgba(0,0,0,0))`,
              animation: animate ? `${blob.name} ${blob.durationS}s ease-in-out infinite alternate` : "none",
            }}
          />
        ))}
      </div>
      {animate && (
        <style>{`
          ${BLOBS.map((blob) => `@keyframes ${blob.name} { from { transform: translate(0, 0) scale(1); } to { transform: ${blob.to}; } }`).join("\n")}
          @media (prefers-reduced-motion: reduce) { .mesh-background-blob { animation: none !important; } }
        `}</style>
      )}
      <div style={{ position: "relative" }}>{children}</div>
    </div>
  );
}
