import { History, type LucideIcon } from "lucide-react";
import { ZenLiveTv, ZenMovies, ZenMyList, ZenSearch, ZenSeries, ZenSettings, ZenTvGuide } from "./zen-icons.js";

/**
 * One icon per app section, shared by Home's menu tiles and each section's
 * artwork placeholders — so a movie with no poster shows the same icon the
 * user tapped on Home to get there, and the two can never drift apart.
 */
export const SECTION_ICONS = {
  live: ZenLiveTv,
  movies: ZenMovies,
  series: ZenSeries,
  guide: ZenTvGuide,
  favourites: ZenMyList,
  history: History,
  settings: ZenSettings,
  search: ZenSearch,
} satisfies Record<string, LucideIcon>;
