/**
 * @file server/shared/html-escape.ts
 * @description The one HTML text/attribute escaper. Pure and dependency-free so the editor, the worker's
 * scaffold generator, the web routes and the exported site's `src/lib/public/*` code can all use it
 * (browser/export-safe: allow-listed in `eslint.config.js`, listed in `EXPORT_MANIFEST.sharedRegistryFiles`).
 *
 * The exported site's server.js (assembled from `server/worker/templates/server/*.mjs`) is a
 * standalone program that cannot import it, so it keeps ONE inline copy of this function (in
 * `forms.mjs`); `server/shared/__tests__/html-escape.test.ts` pins the two together.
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

/**
 * Serialize a value as JSON that can sit inside an inline `<script>` (JSON-LD, the
 * dynamic-url base, the app's build info): every `<` becomes the six characters
 * `\u003c`, so no `</script>` or `<!--` in the data can close or confuse the tag,
 * while `JSON.parse` still yields the original value.
 */
export function serializeJsonLd(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
