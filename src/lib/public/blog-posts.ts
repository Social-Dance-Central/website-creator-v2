/**
 * @file blog-posts.ts
 * @description Shared, pure blog-listing rules for every public surface (editor preview,
 * exported site, Blog section): which posts are listed, their canonical order, and how their
 * date is displayed.
 *
 * - **Listed** = `published === true` (the date does not gate visibility — no scheduling).
 * - **Order** = newest first by `published_at` (posts without one last), then `created_at`.
 *   The export worker applies the same order server-side (server/shared/blog-order.ts).
 * - **Date** = long date in the site's language, pinned to UTC so prerender (build host
 *   timezone) and hydration (visitor timezone) format identically.
 */

interface DatedPost {
  published?: boolean | null;
  published_at?: string | null;
  created_at?: string | null;
}

function timeOf(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  return Number.isNaN(t) ? null : t;
}

/** Canonical listing comparator: `published_at` DESC NULLS LAST, then `created_at` DESC. */
export function compareBlogPostsNewestFirst(a: DatedPost, b: DatedPost): number {
  const pa = timeOf(a.published_at);
  const pb = timeOf(b.published_at);
  if (pa !== pb) {
    if (pa === null) return 1;
    if (pb === null) return -1;
    return pb - pa;
  }
  return (timeOf(b.created_at) ?? 0) - (timeOf(a.created_at) ?? 0);
}

/** The published posts in canonical listing order (a new array; the input is not mutated). */
export function publishedBlogPostsNewestFirst<T extends DatedPost>(posts: readonly T[]): T[] {
  return posts.filter((post) => post.published === true).sort(compareBlogPostsNewestFirst);
}

/**
 * Format a post date for display in the site language (`es` → "26 de septiembre de 2026").
 * Pinned to UTC for SSR/hydration parity. Falls back to English for an unknown language tag.
 */
export function formatBlogDate(
  iso: string | null | undefined,
  language: string | null | undefined,
  month: "long" | "short" = "long",
): string {
  if (timeOf(iso) === null) return "";
  const options: Intl.DateTimeFormatOptions = { month, day: "numeric", year: "numeric", timeZone: "UTC" };
  const date = new Date(iso as string);
  try {
    return date.toLocaleDateString(language || "en-US", options);
  } catch {
    return date.toLocaleDateString("en-US", options);
  }
}
