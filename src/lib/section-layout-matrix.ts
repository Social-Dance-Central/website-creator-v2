/**
 * @file section-layout-matrix.ts
 * @description Defines allowed layout combinations for each section type.
 * This is the single source of truth for section type × layout validation.
 * Used by the editor to filter the layout dropdown options per section type.
 * Ported from the v1 editor (`Social-Dance-Central/website-creator`, `src/lib/sectionLayoutMatrix.ts`); keys match v2's
 * exact section `type` strings (see `src/constants/section-types.ts`).
 */

import { SECTION_TYPE } from "@/constants/section-types";
import type { Section, SectionLayout, SectionType } from "@/types";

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

/**
 * Human-readable labels for each layout value, used by the Sections panel's list
 * meta line and the collapsed Type & layout summary. Kept here (a leaf module) so
 * both SectionsPanel and the pure panel-summaries builders can import it without a
 * component ↔ lib import cycle.
 */
export const LAYOUT_LABELS: Record<string, string> = {
  card: "Card",
  "card-half": "2 Cards",
  "card-third": "3 Cards",
  "card-quarter": "4 Cards",
  "full-width": "Full width",
};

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
 *
 * Exhaustively keyed by `SectionType`: adding a section without explicitly choosing
 * its supported layouts is a compile error.
 */
export const ALLOWED_LAYOUTS: Record<SectionType, readonly SectionLayout[]> = {
  // Content sections - most support all layouts
  about: NARROW_OK,
  highlights: NARROW_OK,
  info: NARROW_OK,
  countdown: NARROW_OK,
  attributes: NARROW_OK,

  // Media sections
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
  hero: WIDE_ONLY,
  empty: NARROW_OK, // Blank spacer works at any card width
  metadata: WIDE_ONLY,
  schedule: WIDE_ONLY,
  teams: WIDE_ONLY,
  session_list: WIDE_ONLY,
  page_menu: NARROW_OK,
  // section-scaffold:allowed-layout
};

/** True for the borderless, contentless spacer card used for grid alignment. */
export function isSpacerSection(type: string): boolean {
  return type === "empty";
}

/**
 * Section types whose content is a live third-party embed (a cross-origin
 * iframe and/or injected script): HTML blocks, scripts, shortcodes, ticketing
 * widgets. Card chrome for these must avoid GPU-compositing effects
 * (`backdrop-blur`, transform "lift") that visibly flicker on some GPUs when
 * layered over a constantly-repainting iframe — see SectionWrapper's
 * `hostsEmbed`.
 */
const EMBED_SECTION_TYPES: ReadonlySet<string> = new Set([
  SECTION_TYPE.HTML_BLOCK,
  SECTION_TYPE.SCRIPT,
  SECTION_TYPE.SHORTCODE,
  SECTION_TYPE.TICKET_TAILOR,
]);

/** True for sections that render a live third-party embed (iframe/script). */
export function isEmbedSection(type: string): boolean {
  return EMBED_SECTION_TYPES.has(type);
}

/**
 * Returns the ids of every card that shares one card-grid *row* (line) with the
 * given section, in visual order. Mirrors the renderers' row-packing: it walks
 * the consecutive same-layout run and packs cards into rows of `cols` span-units
 * (a wide card takes 2), then returns the row containing `sectionId`. For a
 * non-card-grid section it returns just `[sectionId]`. The editor uses this so a
 * line's shared "Background" can be read/written via its first card.
 */
export function getLineSectionIds(sections: Section[], sectionId: string): string[] {
  const target = sections.find((s) => s.id === sectionId);
  if (!target) return [sectionId];
  const cols = getCardGridColumns(target.layout);
  if (!cols) return [sectionId];

  const sorted = [...sections].sort((a, b) => a.sort_order - b.sort_order);
  const targetIdx = sorted.findIndex((s) => s.id === sectionId);
  if (targetIdx < 0) return [sectionId];

  // Rewind to the start of the consecutive same-layout run.
  let runStart = targetIdx;
  while (runStart - 1 >= 0 && sorted[runStart - 1]?.layout === target.layout) runStart--;

  // Pack the run into rows of `cols` span-units; return the row with the target.
  let i = runStart;
  while (i < sorted.length && sorted[i]?.layout === target.layout) {
    const row: string[] = [];
    let units = 0;
    while (i < sorted.length && sorted[i]?.layout === target.layout) {
      const s = sorted[i];
      if (!s) break;
      const span = getCardSpan(s.card_span, cols);
      if (units + span > cols && row.length > 0) break;
      row.push(s.id);
      units += span;
      i++;
    }
    if (row.includes(sectionId)) return row;
  }
  return [sectionId];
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

function isKnownSectionType(sectionType: string): sectionType is SectionType {
  return Object.hasOwn(ALLOWED_LAYOUTS, sectionType);
}

/**
 * Check if a layout is allowed for a given section type.
 * Returns true if the section type is unknown (permissive for future types).
 */
export function isLayoutAllowed(sectionType: string, layout: string): boolean {
  // If section type is unknown, allow all layouts (future-proof)
  if (!isKnownSectionType(sectionType)) {
    return true;
  }

  return ALLOWED_LAYOUTS[sectionType].includes(layout as SectionLayout);
}

/**
 * Get allowed layouts for a section type.
 * Returns all layouts if section type is unknown.
 */
export function getAllowedLayouts(sectionType: string): readonly SectionLayout[] {
  return isKnownSectionType(sectionType) ? ALLOWED_LAYOUTS[sectionType] : ALL_LAYOUTS;
}

/**
 * Get the default (fallback) layout for a section type.
 * Returns "card" as the safest default.
 */
export function getDefaultLayout(sectionType: string): SectionLayout {
  const allowed = getAllowedLayouts(sectionType);
  return allowed.includes("card") ? "card" : (allowed[0] ?? "card");
}
