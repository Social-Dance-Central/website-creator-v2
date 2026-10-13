import { parseSimpleMarkdown } from "./simple-markdown";

// Detects whether a stored value already contains HTML tags. RichTextEditor
// (Tiptap) emits HTML; legacy titles/subtitles were plain text or inline
// markdown (**bold**, *italic*, [link](url)).
const HTML_TAG_RE = /<\/?[a-z][\s\S]*>/i;

/**
 * Render helper for subtitle / tagline fields that now hold rich HTML from the
 * RichTextEditor. Pass HTML straight through (SafeHtml sanitizes it); upgrade
 * legacy markdown/plain values so existing pages keep rendering their bold /
 * italic / links instead of showing raw "**text**".
 */
export function richTextHtml(value?: string | null): string {
  if (!value) return "";
  return HTML_TAG_RE.test(value) ? value : parseSimpleMarkdown(value);
}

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

/**
 * True when `value` carries real text once markup (HTML tags, inline markdown,
 * `&nbsp;`) is stripped. Section-title renderers use this to skip the heading element
 * entirely instead of emitting an empty `<h2>` (audit tools flag it even when it is
 * visually hidden), and `pageHasVisibleH1` uses it so both agree on what is "empty".
 */
export function hasPlainText(value?: string | null): boolean {
  return toPlainText(value) !== "";
}
