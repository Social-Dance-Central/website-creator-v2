/**
 * The blog post fields the PUBLISHED site's client bundle may carry (src/data/blogData.ts).
 *
 * An ALLOWLIST, like the page one (public-page-fields.ts, SEC-PUB-3): the export job reads
 * whole `blog_posts` rows, so without it every column added later (an internal note, an
 * author email) would ship in every customer site's JavaScript by default. Every
 * `blog_posts` column must be classified exactly once, here or in
 * {@link NON_PUBLIC_BLOG_FIELDS}; `public-blog-fields.parity.test.ts` fails on an
 * unclassified column (blog schema and migrations) and on a private field that exported
 * code reads.
 *
 * Only `src/data/blogData.ts` is shaped here. The server-side generators (routes, sitemap,
 * llms.txt) and the GitHub recovery JSON still see the full rows.
 */

/** Blog post fields the exported site reads (blog schema order). */
export const PUBLIC_BLOG_FIELDS: ReadonlySet<string> = new Set<string>([
  "id", "slug", "title", "content", "featured_image", "featured_image_alt", "excerpt", "author", "tags",
  "published", "published_at", "created_at", "updated_at", "seo_title", "seo_description",
  "cta_enabled", "cta_text", "cta_url",
]);

/**
 * Blog post fields that never ship in the client bundle, each with why.
 * @internal read by public-blog-fields.parity.test.ts; the generator only needs the allowlist.
 */
export const NON_PUBLIC_BLOG_FIELDS = [
  // Editor/database bookkeeping: the owning page's row id (the site never needs it).
  "page_id",
  // SEO helper input the site never renders (also private at page level).
  "focus_keyword",
] as const;

/** One post shrunk to {@link PUBLIC_BLOG_FIELDS}. */
export function withPublicBlogFields(post: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(post).filter(([key]) => PUBLIC_BLOG_FIELDS.has(key)));
}
