/**
 * @file reviews.ts
 * @description Pure resolver for the testimonials/reviews section's presentation.
 *
 * The testimonials section can render as a static grid (legacy) or an auto-rotating
 * reviews carousel with an aggregate rating badge, and it can show either manually
 * entered testimonials OR real Google reviews baked at export time
 * (server/worker/services/google-reviews.ts writes the `google*` fields). This module
 * collapses all of that into one typed shape the public renderer consumes, with the
 * graceful fallback baked in: when no Google data is present, the manual testimonials
 * and manual badge overrides drive everything, so the section is fully usable without
 * any API key or Place ID.
 *
 * Pure, no runtime deps beyond the sibling normalizers → export-safe (`src/lib/public`).
 */

import { toTestimonialItems, type PublicTestimonial } from "./section-items";

/** The aggregate rating badge ("★ 4.9 · 166 reviews on Google"). */
export interface ReviewBadge {
  /** Average rating (e.g. 4.9), or null when unknown. */
  rating: number | null;
  /** Total number of ratings (e.g. 166), or null when unknown. */
  count: number | null;
  /** Trailing label after the count (e.g. "reviews on Google"). */
  label: string;
  /** Optional link the badge points at (the Google profile / reviews page). */
  href?: string;
}

export interface ReviewsPresentation {
  /** The cards to render: baked Google reviews when present, else manual testimonials. */
  cards: PublicTestimonial[];
  displayMode: "grid" | "carousel";
  autoRotate: boolean;
  /** Clamped auto-advance interval in seconds. */
  rotationSeconds: number;
  badge: ReviewBadge | null;
}

const MIN_ROTATION_SECONDS = 2;
const MAX_ROTATION_SECONDS = 30;
const DEFAULT_ROTATION_SECONDS = 6;

function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function nonEmptyStr(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

/**
 * Resolve a testimonials section's raw `content` into its renderable presentation.
 * Tolerant of raw stored JSON (exported sites are never Zod-parsed): every field is
 * read defensively and any missing/garbage value falls back to the manual-data default.
 */
export function resolveReviewsPresentation(
  content: Readonly<Record<string, unknown>> | undefined,
): ReviewsPresentation {
  const c = content ?? {};

  // Cards: baked Google reviews take precedence; otherwise the manually-entered
  // testimonials (the graceful fallback — nothing breaks without credentials).
  const googleCards = toTestimonialItems(Array.isArray(c.googleReviews) ? c.googleReviews : undefined);
  const manualCards = toTestimonialItems(Array.isArray(c.testimonials) ? c.testimonials : undefined);
  const cards = googleCards.length > 0 ? googleCards : manualCards;

  const displayMode = c.displayMode === "carousel" ? "carousel" : "grid";
  const autoRotate = c.autoRotate !== false;

  const rawSeconds = num(c.rotationSeconds) ?? DEFAULT_ROTATION_SECONDS;
  const rotationSeconds = Math.min(MAX_ROTATION_SECONDS, Math.max(MIN_ROTATION_SECONDS, rawSeconds));

  // Badge: Google aggregates take precedence over the manual overrides.
  const googleRating = num(c.googleRating);
  const googleCount = num(c.googleReviewCount);
  const hasGoogleAggregate = googleRating !== undefined || googleCount !== undefined;

  const rating = googleRating ?? num(c.reviewRating) ?? null;
  const count = googleCount ?? num(c.reviewCount) ?? null;

  // Google data auto-enables the badge (unless explicitly turned off); manual data
  // requires an explicit opt-in so existing testimonials sections are unaffected.
  const badgeEnabled =
    c.showReviewBadge === true || (hasGoogleAggregate && c.showReviewBadge !== false);

  const badge: ReviewBadge | null =
    badgeEnabled && (rating !== null || count !== null)
      ? {
          rating,
          count,
          label: nonEmptyStr(c.reviewSourceLabel) ?? (hasGoogleAggregate ? "reviews on Google" : "reviews"),
          href: nonEmptyStr(c.googleProfileUrl) ?? nonEmptyStr(c.reviewProfileUrl),
        }
      : null;

  return { cards, displayMode, autoRotate, rotationSeconds, badge };
}
