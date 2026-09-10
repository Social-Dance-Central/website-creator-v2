/**
 * @file server/shared/media-keys.ts
 * @description The single source of truth for the R2 media key layout.
 *
 * All page media lives in one shared bucket, so the *key prefix* is the only
 * tenant boundary there is: `pages/{pageId}/...`. Every producer (presigned
 * upload, migration, SVG sanitization) and every consumer (cleanup,
 * transcode/variant authorization) must derive that prefix from here --
 * otherwise a drift between two hand-written template literals silently
 * reopens a cross-tenant hole.
 *
 * Deliberately dependency-free and browser-safe: no node builtins, no env
 * reads, no imports.
 */
/* eslint-disable no-control-regex -- Reject control bytes in storage identities. */

/**
 * Everything owned by a page, with a trailing slash. Cleanup deletes this whole
 * subtree and ownership checks test membership of it.
 */
export function mediaKeyPrefixForPage(pageId: string): string {
  return `pages/${pageId}/`;
}

/**
 * The directory *new* uploads for a page are written under, WITHOUT a trailing
 * slash: it is the `path` argument of `generateMediaUploadUrl`, which appends
 * `/{uuid}-{filename}` itself. A sub-path of {@link mediaKeyPrefixForPage}, so
 * historical objects written directly under `pages/{pageId}/` still pass
 * ownership checks and are still cleaned up.
 */
export function mediaUploadPathForPage(pageId: string): string {
  return `${mediaKeyPrefixForPage(pageId)}media`;
}

/** Require a canonical key under the complete authorized page prefix. */
export function isPageMediaKey(key: string, pageId: string): boolean {
  return key.startsWith(mediaKeyPrefixForPage(pageId)) && key.split("/").every((part) =>
    part.length > 0 && part !== "." && part !== ".." && !/[\\%?#\u0000-\u001f]/.test(part));
}
