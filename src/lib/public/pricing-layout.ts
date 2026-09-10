/**
 * @file pricing-layout.ts
 * @description Shared layout math for the Pricing section so the renderer
 * (PricingSection) and the section wrapper (SectionPagePreview / PublicLanding)
 * agree on how many columns are actually shown and how wide the card should be.
 */
import type { ContentOf } from "@/lib/public/section-fields";


const PRICING_DEFAULT_COLUMNS = 3;

/** Normalize the configured columns-per-row to a supported value (2/3/4). */
export function pricingConfiguredColumns(columns?: number): 2 | 3 | 4 {
  return columns === 2 || columns === 4 ? columns : PRICING_DEFAULT_COLUMNS;
}

/**
 * Columns actually rendered: the configured value capped at the tier count so
 * we never render empty columns. Always at least 1.
 */
export function pricingEffectiveColumns(tiersLength: number, columns?: number): number {
  return Math.min(pricingConfiguredColumns(columns), Math.max(tiersLength, 1));
}

/**
 * A wider card-container class so a 4-up pricing row uses most of the screen
 * on wide (16:9) displays instead of being squeezed into the default card
 * width. Returns undefined for 1/2/3-up so the default `max-w-4xl` applies.
 *
 * Takes the pricing section's own content (typed by `pricingContentSchema`) and still
 * reads `tiers` / `pricingColumns` defensively: an exported site renders its stored
 * page JSON raw, so the declared types are not runtime guarantees.
 */
export function pricingCardMaxWidthClass(
  content: ContentOf<"pricing"> | undefined,
): string | undefined {
  const tiers: unknown = content?.tiers;
  const tiersLength = Array.isArray(tiers) ? tiers.length : 0;
  const columns = typeof content?.pricingColumns === "number" ? content.pricingColumns : undefined;
  return pricingEffectiveColumns(tiersLength, columns) === 4 ? "max-w-[90rem]" : undefined;
}
