/**
 * @file plain-text.ts
 * @description `toPlainText`: strip HTML tags and inline markdown down to plain text, and
 * `decodeEntities`, the one HTML-entity decoder behind it. Pure and import-free so both the
 * public renderers (re-exported from src/lib/public/rich-text.ts and
 * src/lib/public/decode-entities.ts) and the app identity (`app-identity.ts`, the in-app
 * name) use the same rule. Ships in exported sites (EXPORT_MANIFEST.sharedRegistryFiles).
 * `toPlainText` moved verbatim from rich-text.ts.
 */

/**
 * Decode the handful of HTML entities that can appear in plain-text fields (captions, alt
 * text, JSON-LD text) — the v1 editor stored such fields HTML-escaped, and React renders them
 * as plain text without decoding.
 *
 * `&amp;` is decoded LAST so that sequences like "&amp;lt;" decode once to "&lt;" rather than
 * cascading to "<" (which a later tag strip would then delete).
 */
export function decodeEntities(text: string): string {
  if (!text || !text.includes("&")) return text;
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

/**
 * Strip HTML tags and inline markdown down to plain text. Used for contexts
 * that must not contain markup — SEO <meta> descriptions/titles, Open Graph
 * tags, schema.org JSON-LD, image alt text and copyright lines. Regex-based so
 * it runs in the static export path (no DOM required).
 */
export function toPlainText(value?: string | null): string {
  if (!value) return "";
  return decodeEntities(
    value
      // A line break or the end of a block ("<p>One</p><p>Two</p>") separates words.
      .replace(/<br\b[^>]*>|<\/(?:p|div|li|h[1-6]|blockquote|tr|td|th)\s*>/gi, " ")
      .replace(/<[^>]*>/g, "")
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .replace(/\*(.+?)\*/g, "$1")
      .replace(/\[(.+?)\]\(.+?\)/g, "$1"),
  )
    .replace(/\s+/g, " ")
    .trim();
}
