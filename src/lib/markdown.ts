const DANGEROUS_PROTOCOLS = /^(javascript|data|vbscript):/i;

function isAllowedUrl(url: string): boolean {
  try {
    const trimmed = url.trim();
    if (DANGEROUS_PROTOCOLS.test(trimmed)) return false;
    return true;
  } catch {
    return false;
  }
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function parseSimpleMarkdown(text: string): string {
  if (!text) return "";

  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*(.+?)\*/g, "<em>$1</em>")
    // eslint-disable-next-line security/detect-unsafe-regex -- linear: the alternation is disjoint (non-paren vs a fully bracketed (...) group), so there is no ambiguous/catastrophic backtracking despite the nested star
    .replace(/\[(.+?)\]\(((?:[^)(]|\([^)]*\))*)\)/g, (_match, linkText: string, url: string) => {
      if (!isAllowedUrl(url)) return linkText;
      return `<a href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">${linkText}</a>`;
    });
}
