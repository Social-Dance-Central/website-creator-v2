/**
 * @file blog-order.ts
 * @description Server-side blog listing order for the export worker. Mirrors
 * `src/lib/public/blog-posts.ts` (server code cannot import `src/`): keep the two in sync.
 *
 * Only `published === true` rows reach the public site, ordered `published_at` DESC NULLS
 * LAST, then `created_at` DESC — the /blog index, prerendered routes, sitemap and llms.txt all
 * follow this order.
 *
 * Scheduling: a published row whose `published_at` is still in the future at publish time is
 * SCHEDULED (splitScheduledBlogRows). It stays out of the site's bundle; the exported server.js
 * starts serving it on its own once that time has passed, with no republish.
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

/** True when the row has a valid `published_at` later than `now` (ms). */
export function isScheduledBlogRow(row: BlogRow, now: number): boolean {
  const t = timeOf(row.published_at);
  return t !== null && t > now;
}

/**
 * Published rows (as from publishedBlogRowsNewestFirst) split at `now`: `live` rows are
 * already out; `scheduled` rows go live later, both keeping their order.
 */
export function splitScheduledBlogRows(
  rows: readonly BlogRow[],
  now: number,
): { live: BlogRow[]; scheduled: BlogRow[] } {
  const live: BlogRow[] = [];
  const scheduled: BlogRow[] = [];
  for (const row of rows) (isScheduledBlogRow(row, now) ? scheduled : live).push(row);
  return { live, scheduled };
}
