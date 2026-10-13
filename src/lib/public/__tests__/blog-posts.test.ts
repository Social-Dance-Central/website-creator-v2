import { describe, it, expect } from "vitest";
import { formatBlogDate, publishedBlogPostsNewestFirst } from "@/lib/public/blog-posts";

describe("blog-posts", () => {
  it("lists published posts newest first (the client's /blog order); drafts excluded, dates don't gate", () => {
    const posts = [
      { slug: "recuperar-movilidad-articulaciones-toledo", published: true, published_at: "2026-05-25T00:00:00Z", created_at: "2026-05-25T00:00:00Z" },
      { slug: "old-2023", published: true, published_at: "2023-03-01T00:00:00Z", created_at: "2023-03-01T00:00:00Z" },
      { slug: "suelo-pelvico-entrenamiento-online-desde-casa", published: true, published_at: "2026-09-26T00:00:00Z", created_at: "2026-09-26T00:00:00Z" },
      { slug: "undated", published: true, published_at: null, created_at: "2026-10-01T00:00:00Z" },
      { slug: "draft", published: false, published_at: null, created_at: "2026-10-02T00:00:00Z" },
    ];
    expect(publishedBlogPostsNewestFirst(posts).map((p) => p.slug)).toEqual([
      "suelo-pelvico-entrenamiento-online-desde-casa",
      "recuperar-movilidad-articulaciones-toledo",
      "old-2023",
      "undated",
    ]);
  });

  it("formats dates in the site language, pinned to UTC", () => {
    expect(formatBlogDate("2026-09-26T00:30:00Z", "es")).toBe("26 de septiembre de 2026");
    expect(formatBlogDate("2026-09-26T00:30:00Z", "en")).toBe("September 26, 2026");
    expect(formatBlogDate("2026-09-26T00:30:00Z", "es", "short")).toBe("26 sept 2026");
    expect(formatBlogDate(null, "es")).toBe("");
    expect(formatBlogDate("not-a-date", "es")).toBe("");
  });

  it("falls back to English for an invalid language tag", () => {
    expect(formatBlogDate("2026-09-26T00:00:00Z", "not a tag!!")).toBe("September 26, 2026");
  });
});
