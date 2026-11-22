/**
 * @file server/worker/services/google-reviews.ts
 * @description Export-time Google Places integration for the testimonials section.
 *
 * When a testimonials section carries a `googlePlaceId` AND the worker's server-only
 * `GOOGLE_PLACES_API_KEY` is configured, the export fetches that place's aggregate
 * rating, total rating count and up to 5 reviews from the Google Places "Place Details"
 * API and BAKES them into the section's content (`googleReviews` / `googleRating` /
 * `googleReviewCount` / `googleProfileUrl` / `googleSyncedAt`). The published site then
 * renders that baked data statically — it never calls Google per visitor, and the API
 * key never leaves the worker (only the fetched review text is shipped).
 *
 * Everything here is non-fatal: any failure (no key, bad Place ID, HTTP/quota error,
 * timeout) leaves the section's manually-entered `testimonials` untouched, so the
 * section degrades gracefully to manual data. Mirrors the export-time outbound-fetch
 * pattern of media-embedder.ts (errors collected, never thrown).
 *
 * NOTE: the Google Places Place Details endpoint returns AT MOST 5 reviews — that is a
 * hard API limit, not a choice here.
 */

import { getLogger } from "../../shared/logger.js";

const PLACES_DETAILS_URL = "https://maps.googleapis.com/maps/api/place/details/json";
const FETCH_TIMEOUT_MS = 10_000;
/** Google Place Details returns at most 5 reviews — an API limit, not ours. */
const MAX_REVIEWS = 5;

export interface GooglePlaceReview {
  author_name?: string;
  rating?: number;
  text?: string;
  profile_photo_url?: string;
  relative_time_description?: string;
  author_url?: string;
  time?: number;
}

export interface GooglePlaceDetailsResult {
  rating?: number;
  user_ratings_total?: number;
  reviews?: GooglePlaceReview[];
  /** The place's Google Maps URL (used as the badge link). */
  url?: string;
}

export interface GooglePlaceDetailsResponse {
  status?: string;
  error_message?: string;
  result?: GooglePlaceDetailsResult;
}

/** One baked review card, shaped like `testimonialItemSchema`. */
export interface BakedReviewCard {
  id: string;
  quote: string;
  authorName: string;
  authorTitle?: string;
  authorImage?: string;
  rating?: number;
}

/** The fields written into a testimonials section's content on a successful sync. */
export interface BakedGoogleReviews {
  googleReviews: BakedReviewCard[];
  googleRating?: number;
  googleReviewCount?: number;
  googleProfileUrl?: string;
  googleSyncedAt: string;
}

export type FetchImpl = typeof fetch;

/**
 * Pure transform: a Place Details `result` → the baked section-content fields. A review
 * with no author name is dropped (the card is keyed on it); the list is capped at the
 * API's 5. Exported for tests. `now` is injectable for deterministic timestamps.
 */
export function transformPlacesResult(
  result: GooglePlaceDetailsResult,
  now: Date = new Date(),
): BakedGoogleReviews {
  const reviews = Array.isArray(result.reviews) ? result.reviews.slice(0, MAX_REVIEWS) : [];
  const googleReviews: BakedReviewCard[] = reviews
    .filter((r): r is GooglePlaceReview & { author_name: string } =>
      typeof r.author_name === "string" && r.author_name.trim() !== "")
    .map((r, i) => ({
      id: `google-${String(r.time ?? i)}`,
      quote: typeof r.text === "string" ? r.text : "",
      authorName: r.author_name,
      authorTitle:
        typeof r.relative_time_description === "string" ? r.relative_time_description : undefined,
      authorImage: typeof r.profile_photo_url === "string" ? r.profile_photo_url : undefined,
      rating: typeof r.rating === "number" ? r.rating : undefined,
    }));

  return {
    googleReviews,
    googleRating: typeof result.rating === "number" ? result.rating : undefined,
    googleReviewCount:
      typeof result.user_ratings_total === "number" ? result.user_ratings_total : undefined,
    googleProfileUrl: typeof result.url === "string" ? result.url : undefined,
    googleSyncedAt: now.toISOString(),
  };
}

/**
 * Fetch one place's details. Returns `null` on ANY failure (bad key, non-OK status,
 * HTTP error, invalid JSON, timeout) — the caller keeps the section's manual fallback.
 * `fetchImpl` is injectable so tests never hit the network.
 */
export async function fetchPlaceDetails(
  placeId: string,
  apiKey: string,
  opts: { fetchImpl?: FetchImpl; language?: string } = {},
): Promise<GooglePlaceDetailsResult | null> {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const url = new URL(PLACES_DETAILS_URL);
  url.searchParams.set("place_id", placeId);
  url.searchParams.set("fields", "rating,user_ratings_total,reviews,url");
  url.searchParams.set("key", apiKey);
  if (opts.language) url.searchParams.set("language", opts.language);

  const controller = new AbortController();
  const timer = setTimeout(() => { controller.abort(); }, FETCH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url.toString(), { signal: controller.signal });
    if (!res.ok) {
      getLogger().warn({ placeId, status: res.status }, "google places http error");
      return null;
    }
    const body = (await res.json()) as GooglePlaceDetailsResponse;
    if (body.status !== "OK" || !body.result) {
      getLogger().warn(
        { placeId, status: body.status, error: body.error_message },
        "google places non-OK response",
      );
      return null;
    }
    return body.result;
  } catch (err) {
    getLogger().warn({ placeId, err: (err as Error).message }, "google places fetch failed");
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Walk the page's sections; for every testimonials section with a non-empty
 * `googlePlaceId`, fetch its Google reviews and bake them into the section's content.
 *
 * MULTI-TENANT: the key is resolved PER PAGE from the admin-entered
 * `pageData.google_places_api_key` (never a shared platform key), so each client fetches
 * with — and pays for — their own Google credential. `envApiKey` is only a last-resort
 * platform fallback for a page that has a Place ID but no per-page key. The key is read
 * here and never written back into the page, so it cannot leak into the baked site.
 *
 * Returns a shallow-rewritten `pageData` (never mutates the input) and a list of
 * non-fatal error strings (the caller pushes them into the export's `errors[]`). Repeated
 * Place IDs across sections share a single fetch. A no-op when no key resolves.
 */
export async function bakeGoogleReviews(
  pageData: Record<string, unknown>,
  opts: { envApiKey?: string; fetchImpl?: FetchImpl; language?: string } = {},
): Promise<{ rewrittenPageData: Record<string, unknown>; errors: string[] }> {
  const errors: string[] = [];
  const pageKey = typeof pageData.google_places_api_key === "string"
    ? pageData.google_places_api_key.trim()
    : "";
  const apiKey = pageKey || (opts.envApiKey ?? "").trim();
  // No key anywhere → nothing to fetch; every testimonials section keeps its manual data.
  if (apiKey.length === 0) return { rewrittenPageData: pageData, errors };

  const sections = pageData.sections;
  if (!Array.isArray(sections)) return { rewrittenPageData: pageData, errors };

  // One fetch per distinct Place ID. The in-flight PROMISE is cached (not the resolved
  // value) so concurrent sections sharing a Place ID dedupe onto a single request.
  const cache = new Map<string, Promise<GooglePlaceDetailsResult | null>>();

  const newSections = await Promise.all(
    (sections as unknown[]).map(async (section) => {
      if (!section || typeof section !== "object") return section;
      const s = section as Record<string, unknown>;
      if (s.type !== "testimonials") return section;

      const content =
        s.content && typeof s.content === "object"
          ? (s.content as Record<string, unknown>)
          : undefined;
      const placeId = content?.googlePlaceId;
      if (typeof placeId !== "string" || placeId.trim() === "") return section;

      let pending = cache.get(placeId);
      if (!pending) {
        pending = fetchPlaceDetails(placeId, apiKey, {
          fetchImpl: opts.fetchImpl,
          language: opts.language,
        });
        cache.set(placeId, pending);
      }
      const result = await pending;
      if (!result) {
        errors.push(`Google reviews: could not fetch Place ID "${placeId}" (kept manual testimonials)`);
        return section; // graceful fallback — manual testimonials preserved
      }

      const baked = transformPlacesResult(result);
      getLogger().info(
        { placeId, reviews: baked.googleReviews.length, rating: baked.googleRating },
        "baked google reviews into testimonials section",
      );
      return { ...s, content: { ...content, ...baked } };
    }),
  );

  return { rewrittenPageData: { ...pageData, sections: newSections }, errors };
}
