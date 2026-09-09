import { describe, it, expect } from "vitest";
import { blogPostSchema } from "../blog";

function minimalPost(overrides: Record<string, unknown> = {}) {
  return {
    id: "post-1",
    page_id: "page-1",
    slug: "my-post",
    title: "My Post",
    content: "Body",
    featured_image: null,
    excerpt: "Excerpt",
    author: "Author",
    published: false,
    published_at: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("blogPostSchema", () => {
  it("parses a minimal valid post", () => {
    const result = blogPostSchema.parse(minimalPost());
    expect(result.slug).toBe("my-post");
    expect(result.published).toBe(false);
  });

  it("accepts tags as undefined, null, or an array (nullish)", () => {
    expect(blogPostSchema.parse(minimalPost({ tags: undefined })).tags).toBeUndefined();
    expect(blogPostSchema.parse(minimalPost({ tags: null })).tags).toBeNull();
    expect(blogPostSchema.parse(minimalPost({ tags: ["a", "b"] })).tags).toEqual(["a", "b"]);
  });

  it("accepts published:true with a non-null published_at", () => {
    const result = blogPostSchema.parse(
      minimalPost({ published: true, published_at: "2026-02-01T00:00:00.000Z" }),
    );
    expect(result.published).toBe(true);
    expect(result.published_at).toBe("2026-02-01T00:00:00.000Z");
  });

  it("rejects a post missing a required field", () => {
    const raw = minimalPost();
    delete (raw as Record<string, unknown>).slug;
    expect(blogPostSchema.safeParse(raw).success).toBe(false);
  });
});
