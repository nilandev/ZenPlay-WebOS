/**
 * The dark slate face shared by Home's channel tiles, its Recently Watched cards and every "See all"
 * card in the app, so the cards that aren't artwork read as one set.
 */
export const SLATE = { from: "#3F4A5C", to: "#1A212C" };
const SLATE_GRADIENT = `linear-gradient(160deg, ${SLATE.from} 0%, ${SLATE.to} 100%)`;

/** The slate face: dimmed by a dark veil at rest (like Home's top-row cards), full when focused. */
export function slateBackground(isFocused: boolean): string {
  return isFocused ? SLATE_GRADIENT : `linear-gradient(rgba(10,10,11,0.38), rgba(10,10,11,0.38)), ${SLATE_GRADIENT}`;
}

/** The slate face's faint edge, a step brighter when focused. */
export function slateEdge(isFocused: boolean): string {
  return isFocused ? "inset 0 0 0 1px rgba(255,255,255,0.18)" : "inset 0 0 0 1px rgba(255,255,255,0.06)";
}
