/**
 * @file sectionVisual.ts
 * @description Maps a section type to its category and the category's icon-tile classes
 * (turn 32a "six-tone code"). Every section-type icon renders in a small tile tinted by
 * its SECTION_CATEGORY, so the Add Section picker and the section list are scannable by
 * colour before the label is read. Four rules keep this from leaking (see the design doc
 * "Panel Disclosure Options", turn 32):
 *   1. Tiles only — a category tint may only fill the small icon tile, never a row, card
 *      or band (that's what stops it colliding with open-card and selected-row tints).
 *   2. Category, never instance — the colour says *what kind*, never order/status/which.
 *   3. Colour is the second cue — the lucide glyph + label are always present.
 *   4. Pages get no code — page-kind icons stay neutral chrome accent (handled by callers
 *      simply not passing a category class).
 *
 * Colours live in chrome.css as `--chrome-cat-*` tokens (light + dark), consumed here via
 * arbitrary `var()` classes — NOT `@theme` utilities — so they're export-safe, and each
 * carries the LIGHT literal as a fallback so tiles stay coloured when they render in a
 * body-level portal (the Add Section dialog and the type Select dropdown mount outside
 * `[data-editor]`, where the scoped tokens are undefined — same reason RoleBadge does it).
 * The class strings must stay static literals so Tailwind's JIT emits them.
 */

import { SECTION_TYPES } from "@/constants/section-types";

const CATEGORY_OF = new Map<string, string>(
  SECTION_TYPES.map((s) => [s.value as string, s.category as string]),
);

/** The section type's category (falls back to "content" for unknown/page-node types). */
export function getSectionCategory(type: string): string {
  return CATEGORY_OF.get(type) ?? "content";
}

/** Neutral chrome-accent tile — the pre-32a default (pages, unknown categories). */
export const NEUTRAL_TILE_CLASS = "bg-chrome-accent-bg text-chrome-accent";

// bg + ink per category. Layout is deliberately fill-less with a dashed line (a spacer
// isn't content). Keep these as static literal strings for Tailwind JIT.
const TILE_CLASS: Record<string, string> = {
  content: "bg-[var(--chrome-cat-content-bg,#E6EDFD)] text-[var(--chrome-cat-content-ink,#1748CB)]",
  media: "bg-[var(--chrome-cat-media-bg,#DEF5F6)] text-[var(--chrome-cat-media-ink,#0F6B6F)]",
  venue: "bg-[var(--chrome-cat-venue-bg,#E2F0F9)] text-[var(--chrome-cat-venue-ink,#0E6E9E)]",
  commerce: "bg-[var(--chrome-cat-commerce-bg,#FBEEFD)] text-[var(--chrome-cat-commerce-ink,#8A2E96)]",
  embed: "bg-[var(--chrome-cat-embed-bg,#F1EDE9)] text-[var(--chrome-cat-embed-ink,#5F5B57)]",
  layout: "border border-dashed border-[var(--chrome-cat-layout-line,#C9BCB0)] text-[var(--chrome-cat-layout-ink,#7A736C)]",
};

/** Icon-tile classes (bg + ink) for a category. Falls back to the neutral accent tile. */
export function getCategoryTileClass(category: string): string {
  return TILE_CLASS[category] ?? NEUTRAL_TILE_CLASS;
}

/** Icon-tile classes for a section type — the common `getCategoryTileClass(getSectionCategory(t))`. */
export function getSectionTileClass(type: string): string {
  return getCategoryTileClass(getSectionCategory(type));
}
