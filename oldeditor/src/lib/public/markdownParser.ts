/**
 * Parses markdown content to HTML, while preserving existing HTML.
 * Handles common markdown syntax for blog posts.
 */
export function parseMarkdown(content: string): string {
  if (!content) return "";

  // If content already contains significant HTML tags, assume it's already formatted
  const htmlTagPattern = /<(p|div|h[1-6]|ul|ol|li|strong|em|a|br|span)[^>]*>/i;
  if (htmlTagPattern.test(content)) {
    return content;
  }

  let html = content;

  // Escape HTML special characters (but not existing tags)
  html = html.replace(/&/g, "&amp;");
  html = html.replace(/</g, "&lt;");
  html = html.replace(/>/g, "&gt;");

  // Parse headings (must be at start of line)
  html = html.replace(/^### (.+)$/gm, "<h3>$1</h3>");
  html = html.replace(/^## (.+)$/gm, "<h2>$1</h2>");
  html = html.replace(/^# (.+)$/gm, "<h1>$1</h1>");

  // Parse bold and italic
  html = html.replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>");
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");

  // Parse links [text](url)
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');

  // Parse unordered lists (lines starting with - or *)
  html = html.replace(/^[-*] (.+)$/gm, "<li>$1</li>");
  html = html.replace(/(<li>.*<\/li>\n?)+/g, "<ul>$&</ul>");

  // Parse ordered lists (lines starting with numbers)
  html = html.replace(/^\d+\. (.+)$/gm, "<li>$1</li>");

  // Parse horizontal rules
  html = html.replace(/^---$/gm, "<hr>");

  // Parse inline code
  html = html.replace(/`([^`]+)`/g, "<code>$1</code>");

  // Convert double newlines to paragraph breaks
  html = html.replace(/\n\n+/g, "</p><p>");

  // Convert single newlines to line breaks
  html = html.replace(/\n/g, "<br>");

  // Wrap in paragraph tags
  html = `<p>${html}</p>`;

  // Clean up empty paragraphs
  html = html.replace(/<p><\/p>/g, "");
  html = html.replace(/<p>(<h[1-6]>)/g, "$1");
  html = html.replace(/(<\/h[1-6]>)<\/p>/g, "$1");
  html = html.replace(/<p>(<ul>)/g, "$1");
  html = html.replace(/(<\/ul>)<\/p>/g, "$1");
  html = html.replace(/<p>(<hr>)<\/p>/g, "$1");

  return html;
}
