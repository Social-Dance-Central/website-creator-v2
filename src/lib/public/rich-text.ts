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
