import { sanitizeStrict } from "@/lib/sanitize";

/**
 * Simple markdown parser for section descriptions.
 * Supports: **bold**, *italic*, [link text](url), newlines → <br>
 * Returns sanitized HTML string.
 */
export function parseSimpleMarkdown(text: string): string {
  if (!text) return "";

  const raw = text
    // Escape HTML entities first to prevent XSS before we inject safe tags
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    // Bold: **text**
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    // Italic: *text* (must come after bold to avoid partial matches)
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    // Links: [text](url)
    .replace(
      /\[(.+?)\]\((.+?)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer" class="underline hover:opacity-80">$1</a>',
    )
    // Newlines → <br>
    .replace(/\n/g, "<br>");

  return sanitizeStrict(raw);
}
