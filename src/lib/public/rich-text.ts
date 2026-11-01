import { parseSimpleMarkdown } from "./simple-markdown";
import { toPlainText } from "@shared/plain-text";

// Strip HTML tags and inline markdown down to plain text (SEO meta, Open Graph,
// JSON-LD, alt text, copyright lines). Lives in server/shared so the app identity
// (@shared/app-identity) uses the same rule; re-exported here for public code.
export { toPlainText };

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
 * True when `value` carries real text once markup (HTML tags, inline markdown,
 * `&nbsp;`) is stripped. Section-title renderers use this to skip the heading element
 * entirely instead of emitting an empty `<h2>` (audit tools flag it even when it is
 * visually hidden), and `pageHasVisibleH1` uses it so both agree on what is "empty".
 */
export function hasPlainText(value?: string | null): boolean {
  return toPlainText(value) !== "";
}
