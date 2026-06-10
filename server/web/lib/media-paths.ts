/**
 * @file server/web/lib/media-paths.ts
 * @description Pure helpers that scope media object keys to a page's prefix.
 *
 * These are the security-load-bearing pieces of the media routes: the upload
 * prefix and the delete key-set are derived here from an ownership-checked
 * `pageId`, never from a client-supplied path. Kept dependency-free so they can
 * be unit-tested without booting the web env/middleware.
 */

/**
 * Server-derived R2 key prefix for a page's media: `pages/{pageId}` plus an
 * optional, charset-restricted `subdir`. The prefix is NEVER taken from the
 * client — callers supply only an ownership-checked `pageId` (and an optional
 * subdir constrained to `[A-Za-z0-9_-]`), so a tenant cannot target another
 * tenant's `pages/{otherId}/...` prefix (IDOR).
 */
export function pageMediaPrefix(pageId: string, subdir?: string): string {
  return subdir ? `pages/${pageId}/${subdir}` : `pages/${pageId}`;
}

/**
 * Restrict a client-supplied key list to objects that live under the given
 * page's prefix. Anything outside `pages/{pageId}/` is dropped, so a delete
 * request can only ever remove the caller's own (ownership-checked) page media.
 */
export function filterKeysToPage(keys: string[], pageId: string): string[] {
  const prefix = `pages/${pageId}/`;
  return keys.filter((key) => key.startsWith(prefix));
}
