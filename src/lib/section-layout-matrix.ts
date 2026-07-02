/**
 * @file section-layout-matrix.ts
 * @description Defines allowed layout combinations for each section type.
 * This is the single source of truth for section type × layout validation.
 * Used by the editor to filter the layout dropdown options per section type.
 * Ported from v1 (`oldeditor/src/lib/sectionLayoutMatrix.ts`); keys match v2's
 * exact section `type` strings (see `src/constants/section-types.ts`).
 */

import type { SectionLayout } from "@/types";

/**
 * Card-grid layouts render N equal-width cards side-by-side in one row.
 * Maps each layout value to the number of cards it packs per row. This is the
 * single source of truth consumed by the renderers (grouping + width) and the
 * editor — prefer `getCardGridColumns`/`isCardGridLayout` over `=== "card-half"`.
 */
export const CARD_GRID_COLUMNS = {
  "card-half": 2,
  "card-third": 3,
  "card-quarter": 4,
} as const satisfies Partial<Record<SectionLayout, number>>;

/** Returns the cards-per-row for a card-grid layout, or undefined if not one. */
export function getCardGridColumns(layout: string): number | undefined {
  return CARD_GRID_COLUMNS[layout as keyof typeof CARD_GRID_COLUMNS];
}

/** True for the side-by-side card layouts (card-half / card-third / card-quarter). */
export function isCardGridLayout(layout: string): boolean {
  return getCardGridColumns(layout) !== undefined;
}

/**
 * Resolves how many slots a card occupies in a card-grid row of `cols` columns.
 * A card may span 2 slots, but only in 3-up / 4-up rows (a "wide" card); 2-up
 * rows always use 1 slot (span-2 there == full-width, use that layout instead).
 * Clamps to `cols` so malformed data can never overflow a row.
 */
export function getCardSpan(rawSpan: number | undefined, cols: number): number {
  if (cols < 3) return 1;
  return rawSpan === 2 ? Math.min(2, cols) : 1;
}

/** True for card-grid layouts where a card is allowed to span 2 slots (3/4-up). */
export function supportsCardSpan(layout: string): boolean {
  const cols = getCardGridColumns(layout);
  return cols !== undefined && cols >= 3;
}

// Narrow content works in any card-grid width; wide/complex content needs a full row.
const NARROW_OK: readonly SectionLayout[] = [
  "card",
  "card-half",
  "card-third",
  "card-quarter",
  "full-width",
];
const WIDE_ONLY: readonly SectionLayout[] = ["card", "full-width"];

/**
 * Allowed layouts per section type.
 * - "card": Standard card with padding and background
 * - "card-half" / "card-third" / "card-quarter": 2/3/4 cards per row - NOT
 *   suitable for complex/wide content
 * - "full-width": Edge-to-edge layout without card styling
 */
export const ALLOWED_LAYOUTS: Record<string, readonly SectionLayout[]> = {
  // Content sections - most support all layouts
  about: NARROW_OK,
  highlights: NARROW_OK,
  info: NARROW_OK,
  countdown: NARROW_OK,
  attributes: NARROW_OK,

  // Media sections
  gallery: NARROW_OK, // Grid adapts columns for narrow cards
  enhanced_gallery: NARROW_OK,
  image: NARROW_OK, // Single image works at any card width
  video: WIDE_ONLY, // Video needs width
  downloads: NARROW_OK, // File list stacks vertically

  // Interactive sections
  links: NARROW_OK, // Link lists work narrow
  button: NARROW_OK, // Single button works narrow

  // Complex sections - require more space
  testimonials: WIDE_ONLY, // Carousel/grid needs space
  pricing: WIDE_ONLY, // Pricing tiers need space
  form: WIDE_ONLY, // Form inputs need width

  // Venue sections
  location: NARROW_OK, // Compact venue info works narrow
  details: WIDE_ONLY, // Details list needs space

  // Embed sections - flexible based on content
  html_block: NARROW_OK,
  script: NARROW_OK,
  shortcode: NARROW_OK,
  ticket_tailor: WIDE_ONLY, // Widget needs space

  // Blog section
  blog: WIDE_ONLY, // Post grid needs space

  // Layout helpers
  empty: NARROW_OK, // Blank spacer works at any card width
};

/** True for the borderless, contentless spacer card used for grid alignment. */
export function isSpacerSection(type: string): boolean {
  return type === "empty";
}

/**
 * All possible layout values.
 */
export const ALL_LAYOUTS: readonly SectionLayout[] = [
  "card",
  "card-half",
  "card-third",
  "card-quarter",
  "full-width",
];

/**
 * Check if a layout is allowed for a given section type.
 * Returns true if the section type is unknown (permissive for future types).
 */
export function isLayoutAllowed(sectionType: string, layout: string): boolean {
  const allowedLayouts = ALLOWED_LAYOUTS[sectionType];

  // If section type is unknown, allow all layouts (future-proof)
  if (!allowedLayouts) {
    return true;
  }

  return allowedLayouts.includes(layout as SectionLayout);
}

/**
 * Get allowed layouts for a section type.
 * Returns all layouts if section type is unknown.
 */
export function getAllowedLayouts(sectionType: string): readonly SectionLayout[] {
  return ALLOWED_LAYOUTS[sectionType] ?? ALL_LAYOUTS;
}

/**
 * Get the default (fallback) layout for a section type.
 * Returns "card" as the safest default.
 */
export function getDefaultLayout(sectionType: string): SectionLayout {
  const allowed = getAllowedLayouts(sectionType);
  return allowed.includes("card") ? "card" : (allowed[0] ?? "card");
}
