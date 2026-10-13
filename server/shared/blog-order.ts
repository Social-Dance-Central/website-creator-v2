/**
 * @file blog-order.ts
 * @description Server-side blog listing order for the export worker. Mirrors
 * `src/lib/public/blog-posts.ts` (server code cannot import `src/`): keep the two in sync.
 *
 * Only `published === true` rows reach the public site, ordered `published_at` DESC NULLS
 * LAST, then `created_at` DESC — the /blog index, prerendered routes, sitemap and llms.txt all
 * follow this order.
 */

type BlogRow = Record<string, unknown>;

function timeOf(value: unknown): number | null {
  if (typeof value !== "string" || value === "") return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : t;
}

export function compareBlogRowsNewestFirst(a: BlogRow, b: BlogRow): number {
  const pa = timeOf(a.published_at);
  const pb = timeOf(b.published_at);
  if (pa !== pb) {
    if (pa === null) return 1;
    if (pb === null) return -1;
    return pb - pa;
  }
  return (timeOf(b.created_at) ?? 0) - (timeOf(a.created_at) ?? 0);
}

/** Published rows, newest first — what the generated public site receives. */
export function publishedBlogRowsNewestFirst(rows: readonly BlogRow[]): BlogRow[] {
  return rows.filter((row) => row.published === true).sort(compareBlogRowsNewestFirst);
}
