import { describe, expect, it } from "vitest";
import { compareBlogRowsNewestFirst, publishedBlogRowsNewestFirst } from "../../../../server/shared/blog-order.ts";
import { compareBlogPostsNewestFirst, publishedBlogPostsNewestFirst } from "../blog-posts.ts";

/**
 * The blog listing order is implemented twice: `src/lib/public/blog-posts.ts` (the
 * client /blog index) and `server/shared/blog-order.ts` (the export worker's sitemap,
 * llms.txt and prerendered routes). Server code cannot import `src/`, so both run over
 * the same fixture here and must produce the identical order, including ties, nulls
 * and unparseable dates.
 */
const dates = [null, undefined, "", "not-a-date", "2026-01-01T00:00:00Z", "2026-05-25T00:00:00Z", "2026-09-26T00:00:00Z"];
const rows = dates.flatMap((published_at, i) =>
  dates.map((created_at, j) => ({ slug: `p${String(i)}-c${String(j)}`, published: (i + j) % 3 !== 0, published_at, created_at })),
);

describe("blog listing order parity (client vs export worker)", () => {
  it("compares every pair of rows identically", () => {
    for (const a of rows) {
      for (const b of rows) {
        expect(Math.sign(compareBlogRowsNewestFirst(a, b)), `${a.slug} vs ${b.slug}`).toBe(Math.sign(compareBlogPostsNewestFirst(a, b)));
      }
    }
  });

  it("returns the same published rows in the same order", () => {
    expect(publishedBlogRowsNewestFirst(rows).map((r) => r.slug)).toEqual(publishedBlogPostsNewestFirst(rows).map((r) => r.slug));
  });
});
