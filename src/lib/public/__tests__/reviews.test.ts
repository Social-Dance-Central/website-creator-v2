import { describe, it, expect } from "vitest";
import { resolveReviewsPresentation } from "../reviews";

describe("resolveReviewsPresentation — cards (manual vs Google fallback)", () => {
  it("uses manual testimonials when no Google reviews are baked", () => {
    const { cards } = resolveReviewsPresentation({
      testimonials: [{ authorName: "Alice", quote: "Great classes" }],
    });
    expect(cards).toHaveLength(1);
    expect(cards[0]?.authorName).toBe("Alice");
  });

  it("prefers baked Google reviews over manual testimonials", () => {
    const { cards } = resolveReviewsPresentation({
      testimonials: [{ authorName: "Manual", quote: "manual" }],
      googleReviews: [
        { authorName: "GoogleUser", quote: "from google" },
        { authorName: "GoogleUser2", quote: "also google" },
      ],
    });
    expect(cards.map((c) => c.authorName)).toEqual(["GoogleUser", "GoogleUser2"]);
  });

  it("falls back to manual when googleReviews is present but empty", () => {
    const { cards } = resolveReviewsPresentation({
      testimonials: [{ authorName: "Manual", quote: "manual" }],
      googleReviews: [],
    });
    expect(cards.map((c) => c.authorName)).toEqual(["Manual"]);
  });

  it("returns an empty array (not a crash) for garbage content", () => {
    expect(resolveReviewsPresentation(undefined).cards).toEqual([]);
    expect(resolveReviewsPresentation({ testimonials: "nope" }).cards).toEqual([]);
  });
});

describe("resolveReviewsPresentation — display mode and rotation", () => {
  it("defaults to grid with auto-rotate on and a 6s interval", () => {
    const p = resolveReviewsPresentation({});
    expect(p.displayMode).toBe("grid");
    expect(p.autoRotate).toBe(true);
    expect(p.rotationSeconds).toBe(6);
  });

  it("honours carousel mode and an explicit auto-rotate off", () => {
    const p = resolveReviewsPresentation({ displayMode: "carousel", autoRotate: false });
    expect(p.displayMode).toBe("carousel");
    expect(p.autoRotate).toBe(false);
  });

  it("clamps rotationSeconds into 2–30", () => {
    expect(resolveReviewsPresentation({ rotationSeconds: 0 }).rotationSeconds).toBe(2);
    expect(resolveReviewsPresentation({ rotationSeconds: 999 }).rotationSeconds).toBe(30);
    expect(resolveReviewsPresentation({ rotationSeconds: 10 }).rotationSeconds).toBe(10);
  });
});

describe("resolveReviewsPresentation — badge", () => {
  it("is hidden by default (no opt-in, no Google data)", () => {
    expect(resolveReviewsPresentation({ reviewRating: 4.9 }).badge).toBeNull();
  });

  it("shows manual rating/count when explicitly enabled", () => {
    const { badge } = resolveReviewsPresentation({
      showReviewBadge: true,
      reviewRating: 4.9,
      reviewCount: 166,
      reviewSourceLabel: "reseñas en Google",
    });
    expect(badge).not.toBeNull();
    expect(badge?.rating).toBe(4.9);
    expect(badge?.count).toBe(166);
    expect(badge?.label).toBe("reseñas en Google");
  });

  it("auto-enables and prefers Google aggregates over manual overrides", () => {
    const { badge } = resolveReviewsPresentation({
      reviewRating: 3.0,
      reviewCount: 10,
      googleRating: 4.8,
      googleReviewCount: 240,
    });
    expect(badge?.rating).toBe(4.8);
    expect(badge?.count).toBe(240);
    expect(badge?.label).toBe("reviews on Google");
  });

  it("can be force-hidden even with Google data", () => {
    const { badge } = resolveReviewsPresentation({
      showReviewBadge: false,
      googleRating: 4.8,
      googleReviewCount: 240,
    });
    expect(badge).toBeNull();
  });

  it("prefers the Google profile URL, then the manual link, for the badge href", () => {
    expect(
      resolveReviewsPresentation({
        showReviewBadge: true,
        reviewRating: 4.9,
        reviewProfileUrl: "https://manual.example",
        googleProfileUrl: "https://maps.google/x",
        googleRating: 4.9,
      }).badge?.href,
    ).toBe("https://maps.google/x");

    expect(
      resolveReviewsPresentation({
        showReviewBadge: true,
        reviewRating: 4.9,
        reviewProfileUrl: "https://manual.example",
      }).badge?.href,
    ).toBe("https://manual.example");
  });
});
