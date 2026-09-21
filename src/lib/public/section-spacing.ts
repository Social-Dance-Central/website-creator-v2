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

/** Bottom padding for this section, driven by its own `spacing_to_next`. */
export function bottomPadClass(spacing: SpacingToNext, variant: SpacingVariant = "standard"): string {
  if (spacing === "minimal") return "pb-0";
  if (spacing === "large") return "pb-16 sm:pb-24 md:pb-28"; // ~64 → 112px
  return DEFAULT_BOTTOM[variant];
}

/** Top padding for this section; collapsed to 0 when the PREVIOUS section chose
 *  "minimal" so the two sit flush. */
export function topPadClass(collapseTop: boolean, variant: SpacingVariant = "standard"): string {
  return collapseTop ? "pt-0" : DEFAULT_TOP[variant];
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
