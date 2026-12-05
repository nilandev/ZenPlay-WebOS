import { LITE_EFFECTS } from "../perf-tier.js";

/** Cinematic colour grades for the drawn frames, warm-leaning to sit with the amber accent. */
const GRADES: Array<[top: string, bottom: string, light: string, lightX: string]> = [
  ["#3a1f5c", "#0e0a1f", "rgba(255,79,163,0.7)", "70%"], // neon night
  ["#7a3b12", "#1c0e05", "rgba(255,179,71,0.7)", "30%"], // desert dusk
  ["#0f3b4a", "#041218", "rgba(95,227,240,0.6)", "60%"], // deep ocean
  ["#5c1a1a", "#140606", "rgba(255,106,61,0.7)", "50%"], // volcano
  ["#2a3b1a", "#0a1006", "rgba(200,240,106,0.55)", "25%"], // forest
  ["#4a3a20", "#120e07", "rgba(245,208,138,0.7)", "75%"], // golden hour
  ["#1e2350", "#080a1c", "rgba(143,162,255,0.6)", "40%"], // midnight
  ["#5a2440", "#16070f", "rgba(255,158,196,0.65)", "55%"], // romance
];

const ROWS = 4;
const FRAMES_PER_ROW = 16; // two copies of 8, so a half-width drift loops seamlessly

export interface FilmStripBackdropProps {
  /** Whether the strips drift. Off on webOS TVs (LITE_EFFECTS) unless a screen opts in. */
  animate?: boolean;
}

/**
 * The welcome stage, shared in spirit with the mobile and Android TV apps: a
 * wall of film frames on tilted celluloid strips, faded under the content.
 *
 * Before the first sync there's no artwork, so the frames are drawn — a
 * two-tone grade with a soft key light each — rather than pretending to be
 * real titles. Every frame is a plain gradient rasterised once; the optional
 * drift moves whole strips with `transform`, which the compositor animates
 * without repainting. Respects prefers-reduced-motion.
 */
export function FilmStripBackdrop({ animate = !LITE_EFFECTS }: FilmStripBackdropProps): JSX.Element {
  return (
    <div aria-hidden style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: "-15%",
          right: "-15%",
          top: "-20%",
          bottom: "-20%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: "1.5rem",
          transform: "rotate(-8deg)",
          opacity: 0.55,
        }}
      >
        {Array.from({ length: ROWS }, (_, row) => (
          <div
            key={row}
            className="film-strip-row"
            style={{
              display: "flex",
              gap: "1.25rem",
              padding: "1.5rem 1.25rem",
              width: "max-content",
              backgroundColor: "#151310",
              // Sprocket holes along both edges of the celluloid.
              backgroundImage:
                "repeating-linear-gradient(90deg, #2b2823 0 1.5rem, transparent 1.5rem 3.25rem), repeating-linear-gradient(90deg, #2b2823 0 1.5rem, transparent 1.5rem 3.25rem)",
              backgroundSize: "100% 0.75rem, 100% 0.75rem",
              backgroundPosition: "0 0.375rem, 0 calc(100% - 0.375rem)",
              backgroundRepeat: "no-repeat",
              marginLeft: row % 2 === 0 ? "-10rem" : "-30rem",
              animation: animate ? `film-strip-${row % 2 === 0 ? "left" : "right"} ${60 + row * 8}s linear infinite` : "none",
            }}
          >
            {Array.from({ length: FRAMES_PER_ROW }, (_, i) => {
              const [top, bottom, light, lightX] = GRADES[(row * 3 + i) % GRADES.length];
              return (
                <div
                  key={i}
                  style={{
                    width: "13rem",
                    height: "18.5rem",
                    flexShrink: 0,
                    borderRadius: "0.75rem",
                    boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.06)",
                    background: `linear-gradient(180deg, rgba(0,0,0,0) 55%, rgba(0,0,0,0.75) 100%), radial-gradient(70% 45% at ${lightX} 38%, ${light}, rgba(0,0,0,0)), linear-gradient(160deg, ${top}, ${bottom})`,
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
      {/* Melt the wall into the stage: dark behind the text column, softer toward the right; translucent, so the stage's colour glows come through. */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "linear-gradient(90deg, rgba(10,10,11,0.78) 0%, rgba(10,10,11,0.5) 40%, rgba(10,10,11,0.62) 100%), linear-gradient(180deg, rgba(10,10,11,0) 60%, rgba(10,10,11,0.6) 100%)",
        }}
      />
      {animate && (
        <style>{`
          @keyframes film-strip-left { from { transform: translateX(0); } to { transform: translateX(-50%); } }
          @keyframes film-strip-right { from { transform: translateX(-50%); } to { transform: translateX(0); } }
          @media (prefers-reduced-motion: reduce) { .film-strip-row { animation: none !important; } }
        `}</style>
      )}
    </div>
  );
}
