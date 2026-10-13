// @vitest-environment node
import { describe, it, expect } from "vitest";
import { compareBlogRowsNewestFirst, publishedBlogRowsNewestFirst } from "../blog-order.js";

describe("blog-order", () => {
  it("orders published_at DESC NULLS LAST, then created_at DESC", () => {
    const rows = [
      { slug: "undated-old", published_at: null, created_at: "2026-01-01T00:00:00Z" },
      { slug: "may", published_at: "2026-05-25T00:00:00Z", created_at: "2023-01-01T00:00:00Z" },
      { slug: "sep", published_at: "2026-09-26T00:00:00Z", created_at: "2026-09-26T00:00:00Z" },
      { slug: "undated-new", published_at: null, created_at: "2026-02-01T00:00:00Z" },
    ];
    expect([...rows].sort(compareBlogRowsNewestFirst).map((r) => r.slug)).toEqual([
      "sep", "may", "undated-new", "undated-old",
    ]);
  });

  it("keeps only published rows (a future published_at is NOT filtered — no scheduling)", () => {
    const rows = [
      { slug: "draft", published: false, published_at: null },
      { slug: "future", published: true, published_at: "2099-12-01T00:00:00Z" },
      { slug: "live", published: true, published_at: "2026-10-01T00:00:00Z" },
    ];
    expect(publishedBlogRowsNewestFirst(rows).map((r) => r.slug)).toEqual(["future", "live"]);
  });
});
