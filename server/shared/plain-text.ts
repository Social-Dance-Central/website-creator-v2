/**
 * @file plain-text.ts
 * @description `toPlainText`: strip HTML tags and inline markdown down to plain text.
 * Pure and import-free so both the public renderers (re-exported from
 * src/lib/public/rich-text.ts) and the app identity (`app-identity.ts`, the in-app
 * name) use the same rule. Ships in exported sites
 * (EXPORT_MANIFEST.sharedRegistryFiles). Moved verbatim from rich-text.ts.
 */

/**
 * Strip HTML tags and inline markdown down to plain text. Used for contexts
 * that must not contain markup — SEO <meta> descriptions/titles, Open Graph
 * tags, schema.org JSON-LD, image alt text and copyright lines. Regex-based so
 * it runs in the static export path (no DOM required).
 */
export function toPlainText(value?: string | null): string {
  if (!value) return "";
  return value
    .replace(/<[^>]*>/g, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/\[(.+?)\]\(.+?\)/g, "$1")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}
