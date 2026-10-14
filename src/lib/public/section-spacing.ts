/**
 * @file section-spacing.ts
 * @description Single source of truth for the vertical spacing between sections,
 * driven by a section's `spacing_to_next` field. Both the standard section
 * wrapper (`SectionWrapper`) and the card-grid row (`CardGridRow`) use these
 * helpers so the two spacing paths stay in sync.
 *
 * Spacing is applied as PADDING (never negative margin) so background bands shrink
 * to hug their content — two "minimal" sections then sit flush with no overlap.
 *
 * The gap between two sections = this section's BOTTOM padding + the next
 * section's TOP padding. "minimal" zeroes both sides (the next section's top is
 * collapsed by the renderer via `collapseTop`), so the sections read as one block.
 */

export type SpacingToNext = "minimal" | "default" | "large" | undefined;

/** "standard" = the full-width/`card` section default; "grid" = the slightly
 *  tighter card-grid row default (`md:py-12` vs `md:py-16`). */
export type SpacingVariant = "standard" | "grid";

// Default TOP/BOTTOM padding per variant — these reproduce today's hard-coded
// values exactly (`py-8 sm:py-12 md:py-16` for standard, `py-8 md:py-12` for grid).
const DEFAULT_TOP: Record<SpacingVariant, string> = {
  standard: "pt-8 sm:pt-12 md:pt-16",
  grid: "pt-8 md:pt-12",
};
const DEFAULT_BOTTOM: Record<SpacingVariant, string> = {
  standard: "pb-8 sm:pb-12 md:pb-16",
  grid: "pb-8 md:pb-12",
};

/** The compact inset a BOXED block (card / card-grid row) gets where a full-bleed
 *  block would collapse to 0: a card never touches a band edge or the navbar. */
const COMPACT_TOP = "pt-4 sm:pt-6 md:pt-8";
const COMPACT_BOTTOM = "pb-4 sm:pb-6 md:pb-8";

/** Bottom padding for this section, driven by its own `spacing_to_next`.
 *  `boxed` (card / card-grid row): "minimal" keeps a compact inset instead of 0. */
export function bottomPadClass(
  spacing: SpacingToNext,
  variant: SpacingVariant = "standard",
  boxed = false,
): string {
  if (spacing === "minimal") return boxed ? COMPACT_BOTTOM : "pb-0";
  if (spacing === "large") return "pb-16 sm:pb-24 md:pb-28"; // ~64 → 112px
  return DEFAULT_BOTTOM[variant];
}

/** Top padding for this section; collapsed to 0 when the PREVIOUS section chose
 *  "minimal" (or it is a full-bleed first block under the navbar) so the two sit
 *  flush. `compact` is the BOXED equivalent of that collapse (a card / card-grid
 *  row): a small inset (~16 → 32px) instead of 0, so the card never touches the
 *  band above it or the navbar. `collapseTop` wins over `compact`. */
export function topPadClass(
  collapseTop: boolean,
  variant: SpacingVariant = "standard",
  compact = false,
): string {
  if (collapseTop) return "pt-0";
  if (compact) return COMPACT_TOP;
  return DEFAULT_TOP[variant];
}

/**
 * Bottom padding for a SELF-PADDED section — a full-width in-page hero, whose
 * content already carries its own symmetric vertical padding and min-height. The
 * wrapper adds none (stacking both double-padded the band and, with "minimal",
 * left the hero's content glued to its bottom edge); only an explicit "large"
 * still opens the big trailing gap. Its top padding is always `pt-0`.
 */
export function selfPaddedBottomPadClass(spacing: SpacingToNext): string {
  return spacing === "large" ? bottomPadClass("large") : "pb-0";
}

/**
 * SVG section dividers (`wave`/`slant`/`curve`/`triangle`) have real height
 * (`h-12 md:h-16`), so renderers draw them INSIDE the section's background band,
 * flush with its bottom edge — the shape then cuts into the section's own
 * background. Drawn after the band they were a separate in-flow strip whose
 * see-through areas showed the page background: a flat ~64px band that "minimal"
 * spacing could not remove. `glow`/`shadow` are zero-height overlays that straddle
 * the seam, so they stay after the band (inside it they would be clipped).
 */
export function isSvgDivider(type: string | undefined): boolean {
  return type === "wave" || type === "slant" || type === "curve" || type === "triangle";
}

export type FullWidthInset = "none" | "small" | "large" | undefined;

/**
 * Horizontal inset (side margins) for FULL-WIDTH sections only. Keeps edge-to-edge
 * content off the screen edges without shrinking it to card width — even "large"
 * stays wider than a card (`max-w-4xl` ≈ 896px). Returns padding classes as literal
 * strings so Tailwind emits them (it only sees verbatim class names).
 *
 * The default is "small": an absent/`undefined` value renders with the small inset,
 * so only an explicit "none" is edge-to-edge.
 */
export function fullWidthInsetClass(inset: FullWidthInset): string {
  if (inset === "none") return ""; // explicit edge-to-edge
  if (inset === "large") return "px-6 sm:px-16 md:px-32"; // 24 → 128px/side (< card's ~192px)
  return "px-4 sm:px-8 md:px-12"; // small = default (covers "small" and undefined) — 16 → 48px/side
}
