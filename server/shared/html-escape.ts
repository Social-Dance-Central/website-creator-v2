/**
 * @file server/shared/html-escape.ts
 * @description The one HTML text/attribute escaper. Pure and dependency-free so the editor, the worker's
 * scaffold generator, the web routes and the exported site's `src/lib/public/*` code can all use it
 * (browser/export-safe: allow-listed in `eslint.config.js`, listed in `EXPORT_MANIFEST.sharedRegistryFiles`).
 *
 * `express-server.mjs` is an untyped template shipped verbatim into customer sites, so it keeps ONE
 * inline copy of this function; `server/shared/__tests__/html-escape.test.ts` pins the two together.
 */

/** Escape `& < > " '` so a value can sit in HTML text or in a quoted attribute. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
