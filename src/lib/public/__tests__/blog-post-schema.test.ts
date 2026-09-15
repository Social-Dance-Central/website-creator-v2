import { describe, it, expect } from "vitest";
import { buildBlogPostSchema } from "@/lib/public/blog-post-schema";
import type { BlogPost } from "@/types";

const base = "https://example.com";

/** Minimal published post; override per case. */
function makePost(overrides: Partial<BlogPost> = {}): BlogPost {
  return {
    slug: "hello-world",
    title: "Hello World",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
    ...overrides,
  } as BlogPost;
}

describe("buildBlogPostSchema", () => {
  it("emits a BlogPosting with url + mainEntityOfPage anchored to the base", () => {
    const schema = buildBlogPostSchema(makePost(), base);
    expect(schema["@context"]).toBe("https://schema.org");
    expect(schema["@type"]).toBe("BlogPosting");
    expect(schema.url).toBe("https://example.com/blog/hello-world");
    expect(schema.mainEntityOfPage).toEqual({
      "@type": "WebPage",
      "@id": "https://example.com/blog/hello-world",
    });
  });

  it("prefers seo_title/seo_description over title/excerpt", () => {
    const schema = buildBlogPostSchema(
      makePost({ seo_title: "SEO headline", title: "Plain title", seo_description: "SEO desc", excerpt: "Plain excerpt" }),
      base,
    );
    expect(schema.headline).toBe("SEO headline");
    expect(schema.description).toBe("SEO desc");
  });

  it("falls back to title/excerpt (empty string description when neither is set)", () => {
    const schema = buildBlogPostSchema(makePost({ excerpt: "An excerpt" }), base);
    expect(schema.headline).toBe("Hello World");
    expect(schema.description).toBe("An excerpt");
    expect(buildBlogPostSchema(makePost(), base).description).toBe("");
  });

  it("absolutizes a relative featured_image against the base, adding a leading slash", () => {
    expect(buildBlogPostSchema(makePost({ featured_image: "/img/a.jpg" }), base).image).toBe(
      "https://example.com/img/a.jpg",
    );
    expect(buildBlogPostSchema(makePost({ featured_image: "img/a.jpg" }), base).image).toBe(
      "https://example.com/img/a.jpg",
    );
  });

  it("leaves an absolute featured_image URL untouched", () => {
    expect(
      buildBlogPostSchema(makePost({ featured_image: "https://cdn.example/x.jpg" }), base).image,
    ).toBe("https://cdn.example/x.jpg");
  });

  it("drops undefined fields (no image / author keys when unset)", () => {
    const schema = buildBlogPostSchema(makePost(), base);
    expect("image" in schema).toBe(false);
    expect("author" in schema).toBe(false);
    expect("keywords" in schema).toBe(false);
  });

  it("adds an author Person and joins tags into keywords only when present", () => {
    const schema = buildBlogPostSchema(makePost({ author: "Ada", tags: ["a", "b"] }), base);
    expect(schema.author).toEqual({ "@type": "Person", name: "Ada" });
    expect(schema.keywords).toBe("a, b");
    expect("keywords" in buildBlogPostSchema(makePost({ tags: [] }), base)).toBe(false);
  });

  it("uses published_at for datePublished, falling back to created_at", () => {
    expect(
      buildBlogPostSchema(makePost({ published_at: "2026-03-03T00:00:00Z" }), base).datePublished,
    ).toBe("2026-03-03T00:00:00Z");
    expect(buildBlogPostSchema(makePost(), base).datePublished).toBe("2026-01-01T00:00:00Z");
  });
});
