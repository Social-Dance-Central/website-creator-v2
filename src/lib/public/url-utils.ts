/**
 * URL utility functions for handling external and internal links.
 */

/**
 * Normalize a URL by adding https:// protocol if missing.
 * Handles external URLs, internal paths, anchors, mailto, and tel links.
 */
export function normalizeUrl(url: string): string {
  if (!url) return "#";

  // Block dangerous URL schemes (XSS protection)
  const lower = url.trim().toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("data:") ||
    lower.startsWith("vbscript:")
  ) {
    return "#";
  }

  // Already has protocol
  if (url.startsWith("http://") || url.startsWith("https://")) {
    return url;
  }

  // Internal path
  if (url.startsWith("/")) {
    return url;
  }

  // Anchor link
  if (url.startsWith("#")) {
    return url;
  }

  // Mailto or tel
  if (url.startsWith("mailto:") || url.startsWith("tel:")) {
    return url;
  }

  // WhatsApp URLs (wa.me) — treat as external
  if (url.startsWith("wa.me") || url.includes("wa.me/")) {
    return `https://${url}`;
  }

  // Looks like external URL (contains a dot) — add https://
  if (url.includes(".")) {
    return `https://${url}`;
  }

  // Default: treat as internal path
  return `/${url}`;
}

/**
 * Check if a URL is external (starts with http:// or https://).
 */
export function isExternalUrl(url: string): boolean {
  const normalized = normalizeUrl(url);
  return normalized.startsWith("http://") || normalized.startsWith("https://");
}

/**
 * If `target` resolves to an internal path (e.g. "/eventos" or a bare slug
 * "eventos"), return its slug without the leading slash ("" for the site root).
 * Returns `null` for external URLs, anchors (#...), mailto/tel, or empty/unsafe
 * targets — i.e. anything that must NOT switch the editor preview to a sub-page.
 */
export function internalPathSlug(target: string | null | undefined): string | null {
  if (!target) return null;
  const normalized = normalizeUrl(target);
  if (!normalized.startsWith("/")) return null;
  return normalized.slice(1).split(/[?#]/)[0] ?? "";
}
