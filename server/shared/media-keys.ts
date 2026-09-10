/**
 * @file server/shared/media-keys.ts
 * @description The single source of truth for the R2 media key layout.
 *
 * All page media lives in one shared bucket, so the *key prefix* is the only
 * tenant boundary there is: `pages/{pageId}/…`. Every producer (presigned
 * upload, migration) and every consumer (cleanup, transcode/variant
 * authorization) must derive that prefix from here, otherwise a drift between
 * two hand-written template literals silently reopens a cross-tenant hole.
 *
 * Deliberately dependency-free and browser-safe: no node builtins, no env
 * reads, no imports. It can be pulled into the client bundle or a worker job
 * without dragging the R2 SDK along.
 */

/** Bucket name used when `R2_MEDIA_BUCKET` is unset. */
export const MEDIA_BUCKET_DEFAULT = "sdc-media";

/**
 * Everything owned by a page. Cleanup deletes this whole subtree, and
 * ownership checks test membership of it.
 */
export function mediaKeyPrefixForPage(pageId: string): string {
  return `pages/${pageId}/`;
}

/**
 * Where *new* uploads for a page are written. A sub-prefix of
 * {@link mediaKeyPrefixForPage} so historical objects written directly under
 * `pages/{pageId}/` still pass ownership checks and are still cleaned up.
 */
export function uploadKeyPrefixForPage(pageId: string): string {
  return `${mediaKeyPrefixForPage(pageId)}media/`;
}

/**
 * True when `key` belongs to `pageId`.
 *
 * Traversal segments are rejected outright: `pages/{a}/../{b}/x.jpg` starts
 * with the right prefix but resolves outside it, and R2 stores such a key
 * verbatim while some clients normalize it.
 */
export function isKeyOwnedByPage(key: string, pageId: string): boolean {
  if (!key || !pageId) return false;
  if (key.split("/").includes("..")) return false;
  return key.startsWith(mediaKeyPrefixForPage(pageId));
}
