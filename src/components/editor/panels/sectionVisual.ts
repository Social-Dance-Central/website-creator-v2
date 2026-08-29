/**
 * @file sectionVisual.ts
 * @description Maps a section type to its category and the category's tile colours
 * (tinted background + foreground) used by the redesigned Sections/Pages panels for
 * the small category tile behind each section's icon. Colours mirror the design mock.
 */

import { SECTION_TYPES } from "@/constants/section-types";

const CATEGORY_OF = new Map<string, string>(
  SECTION_TYPES.map((s) => [s.value as string, s.category as string]),
);

/** The section type's category (falls back to "content" for unknown/page-node types). */
export function getSectionCategory(type: string): string {
  return CATEGORY_OF.get(type) ?? "content";
}

export interface TileStyle {
  bg: string;
  fg: string;
}

const TILE = new Map<string, TileStyle>([
  ["content", { bg: "hsl(222 90% 53% / 0.12)", fg: "hsl(222 80% 45%)" }],
  ["media", { bg: "hsl(295 70% 60% / 0.14)", fg: "hsl(295 55% 45%)" }],
  ["venue", { bg: "hsl(177 70% 45% / 0.16)", fg: "hsl(177 60% 30%)" }],
  ["commerce", { bg: "hsl(145 60% 45% / 0.15)", fg: "hsl(145 55% 30%)" }],
  ["embed", { bg: "hsl(28 90% 55% / 0.15)", fg: "hsl(28 75% 38%)" }],
  ["layout", { bg: "hsl(220 10% 50% / 0.12)", fg: "hsl(220 9% 42%)" }],
]);

const DEFAULT_TILE: TileStyle = { bg: "hsl(222 90% 53% / 0.12)", fg: "hsl(222 80% 45%)" };

/** Tinted tile colours for a category (falls back to the "content" tint). */
export function getCategoryTileStyle(category: string): TileStyle {
  return TILE.get(category) ?? DEFAULT_TILE;
}
