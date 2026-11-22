import { describe, it, expect, vi } from "vitest";
import {
  transformPlacesResult,
  fetchPlaceDetails,
  bakeGoogleReviews,
  type FetchImpl,
  type GooglePlaceDetailsResult,
} from "../google-reviews.js";

/** A minimal Response-like object for mocking `fetch` without the network. */
function jsonResponse(body: unknown, init: { ok?: boolean; status?: number } = {}): Response {
  return {
    ok: init.ok ?? true,
    status: init.status ?? 200,
    json: () => Promise.resolve(body),
  } as unknown as Response;
}

const SAMPLE_RESULT: GooglePlaceDetailsResult = {
  rating: 4.9,
  user_ratings_total: 166,
  url: "https://maps.google.com/?cid=123",
  reviews: [
    {
      author_name: "Ana",
      rating: 5,
      text: "Fantastic",
      profile_photo_url: "https://photo/ana.jpg",
      relative_time_description: "a week ago",
      time: 1000,
    },
    { author_name: "Beto", rating: 4, text: "Good" },
  ],
};

describe("transformPlacesResult", () => {
  it("maps reviews, aggregates and the profile URL into the baked fields", () => {
    const baked = transformPlacesResult(SAMPLE_RESULT, new Date("2026-01-02T03:04:05.000Z"));
    expect(baked.googleRating).toBe(4.9);
    expect(baked.googleReviewCount).toBe(166);
    expect(baked.googleProfileUrl).toBe("https://maps.google.com/?cid=123");
    expect(baked.googleSyncedAt).toBe("2026-01-02T03:04:05.000Z");
    expect(baked.googleReviews).toHaveLength(2);
    expect(baked.googleReviews[0]).toMatchObject({
      authorName: "Ana",
      quote: "Fantastic",
      authorTitle: "a week ago",
      authorImage: "https://photo/ana.jpg",
      rating: 5,
    });
  });

  it("caps the reviews at the API's limit of 5", () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ author_name: `U${String(i)}`, text: "x" }));
    const baked = transformPlacesResult({ reviews: many });
    expect(baked.googleReviews).toHaveLength(5);
  });

  it("drops reviews with no author name (the card is keyed on it)", () => {
    const baked = transformPlacesResult({ reviews: [{ text: "anon" }, { author_name: "Named", text: "ok" }] });
    expect(baked.googleReviews.map((r) => r.authorName)).toEqual(["Named"]);
  });

  it("tolerates a result with no reviews/aggregates", () => {
    const baked = transformPlacesResult({});
    expect(baked.googleReviews).toEqual([]);
    expect(baked.googleRating).toBeUndefined();
    expect(baked.googleReviewCount).toBeUndefined();
  });
});

describe("fetchPlaceDetails", () => {
  it("returns the result on an OK response", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({ status: "OK", result: SAMPLE_RESULT }),
    ) as unknown as FetchImpl;
    const result = await fetchPlaceDetails("place-1", "key", { fetchImpl });
    expect(result?.rating).toBe(4.9);
    const calledUrl = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as string;
    expect(calledUrl).toContain("place_id=place-1");
    expect(calledUrl).toContain("key=key");
    expect(calledUrl).not.toContain(" "); // encoded
  });

  it("returns null on a non-OK Places status (e.g. quota/invalid key)", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({ status: "REQUEST_DENIED", error_message: "bad key" }),
    ) as unknown as FetchImpl;
    expect(await fetchPlaceDetails("p", "key", { fetchImpl })).toBeNull();
  });

  it("returns null on an HTTP error", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(
      jsonResponse({}, { ok: false, status: 500 }),
    ) as unknown as FetchImpl;
    expect(await fetchPlaceDetails("p", "key", { fetchImpl })).toBeNull();
  });

  it("returns null when the request throws (network/abort)", async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new Error("aborted")) as unknown as FetchImpl;
    expect(await fetchPlaceDetails("p", "key", { fetchImpl })).toBeNull();
  });
});

describe("bakeGoogleReviews", () => {
  const okFetch = () =>
    vi.fn().mockResolvedValue(jsonResponse({ status: "OK", result: SAMPLE_RESULT })) as unknown as FetchImpl;

  const pageWith = (content: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
    ...extra,
    sections: [
      { id: "a", type: "about", content: { text: "hi" } },
      { id: "t", type: "testimonials", content },
    ],
  });

  it("bakes Google data using the PER-PAGE key, never writing the key back", async () => {
    const fetchImpl = okFetch();
    const page = pageWith(
      { googlePlaceId: "place-1", testimonials: [{ authorName: "Manual", quote: "m" }] },
      { google_places_api_key: "per-page-key" },
    );

    const { rewrittenPageData, errors } = await bakeGoogleReviews(page, { fetchImpl });
    expect(errors).toEqual([]);
    const sections = rewrittenPageData.sections as Array<Record<string, unknown>>;
    const baked = sections[1]?.content as Record<string, unknown>;
    expect(baked.googleRating).toBe(4.9);
    expect((baked.googleReviews as unknown[]).length).toBe(2);
    // Manual testimonials are preserved alongside the baked data.
    expect(baked.testimonials).toEqual([{ authorName: "Manual", quote: "m" }]);
    // The per-page key was used for the fetch…
    const calledUrl = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as string;
    expect(calledUrl).toContain("key=per-page-key");
    // …and the key is NEVER baked into the section content.
    expect(JSON.stringify(baked)).not.toContain("per-page-key");
  });

  it("falls back to the platform envApiKey only when the page has no key", async () => {
    const fetchImpl = okFetch();
    const page = pageWith({ googlePlaceId: "place-1" });
    await bakeGoogleReviews(page, { fetchImpl, envApiKey: "platform-fallback" });
    const calledUrl = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as string;
    expect(calledUrl).toContain("key=platform-fallback");
  });

  it("prefers the per-page key over the envApiKey fallback", async () => {
    const fetchImpl = okFetch();
    const page = pageWith({ googlePlaceId: "place-1" }, { google_places_api_key: "per-page-key" });
    await bakeGoogleReviews(page, { fetchImpl, envApiKey: "platform-fallback" });
    const calledUrl = (fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as string;
    expect(calledUrl).toContain("key=per-page-key");
  });

  it("is a no-op (no fetch) when NO key resolves, keeping manual testimonials", async () => {
    const fetchImpl = vi.fn() as unknown as FetchImpl;
    const page = pageWith({ googlePlaceId: "place-1", testimonials: [{ authorName: "Manual", quote: "m" }] });
    const { rewrittenPageData, errors } = await bakeGoogleReviews(page, { fetchImpl });
    expect(errors).toEqual([]);
    expect((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
    const sections = rewrittenPageData.sections as Array<Record<string, unknown>>;
    expect((sections[1]?.content as Record<string, unknown>).googleReviews).toBeUndefined();
  });

  it("keeps manual testimonials and records an error when the fetch fails", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(jsonResponse({ status: "NOT_FOUND" })) as unknown as FetchImpl;
    const page = pageWith(
      { googlePlaceId: "missing", testimonials: [{ authorName: "Manual", quote: "m" }] },
      { google_places_api_key: "per-page-key" },
    );

    const { rewrittenPageData, errors } = await bakeGoogleReviews(page, { fetchImpl });
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("missing");
    const sections = rewrittenPageData.sections as Array<Record<string, unknown>>;
    const content = sections[1]?.content as Record<string, unknown>;
    expect(content.googleReviews).toBeUndefined();
    expect(content.testimonials).toEqual([{ authorName: "Manual", quote: "m" }]);
  });

  it("ignores testimonials sections without a Place ID and non-testimonials sections", async () => {
    const fetchImpl = vi.fn() as unknown as FetchImpl;
    const page = pageWith({ testimonials: [{ authorName: "Manual", quote: "m" }] }, { google_places_api_key: "k" });
    const { errors } = await bakeGoogleReviews(page, { fetchImpl });
    expect(errors).toEqual([]);
    expect((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
  });

  it("fetches each distinct Place ID only once across sections", async () => {
    const fetchImpl = okFetch();
    const page = {
      google_places_api_key: "k",
      sections: [
        { id: "t1", type: "testimonials", content: { googlePlaceId: "dup" } },
        { id: "t2", type: "testimonials", content: { googlePlaceId: "dup" } },
      ],
    };
    await bakeGoogleReviews(page, { fetchImpl });
    expect((fetchImpl as unknown as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1);
  });

  it("is a no-op for a page with no sections array", async () => {
    const { rewrittenPageData, errors } = await bakeGoogleReviews({ google_places_api_key: "k" }, {});
    expect(errors).toEqual([]);
    expect(rewrittenPageData).toEqual({ google_places_api_key: "k" });
  });
});
