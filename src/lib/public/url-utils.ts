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
 * Whether `url` is a valid absolute canonical URL: parseable and http/https.
 * Used by the SEO editors to warn on malformed canonical input (site-wide
 * `canonical_url` and the per-page Advanced SEO override). Empty/blank → false.
 */
export function isValidCanonicalUrl(url?: string): boolean {
  if (!url || !url.trim()) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Check if a URL is external (starts with http:// or https://).
 * @internal used by scripts/wordpress-import (outside the production graph) and tests.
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

/**
 * If `target` is an absolute URL whose origin equals `siteBaseUrl`'s origin,
 * return its path + hash as a same-site relative destination
 * (`{ path, hash }`, e.g. `{ path: "/eventos", hash: "#section-abc" }`). Returns
 * `null` when `target` isn't absolute, `siteBaseUrl` is missing/unparseable, or
 * the origins differ — i.e. anything that must stay an external, new-tab link.
 *
 * Pure (no `window`) so it is deterministic across SSR/prerender and hydration:
 * a same-site self-URL relativizes identically on the server and the client.
 * `path` is always at least "/" (the site root). Query strings are preserved on
 * the path.
 */
export function sameSiteRelativeTarget(
  target: string | null | undefined,
  siteBaseUrl: string | null | undefined,
): { path: string; hash: string } | null {
  if (!target || !siteBaseUrl) return null;
  const trimmed = target.trim();
  // Only absolute URLs can be misclassified as external; relative targets are
  // already handled by internalPathSlug/normalizeUrl.
  if (!/^https?:\/\//i.test(trimmed)) return null;
  let url: URL;
  let base: URL;
  try {
    url = new URL(trimmed);
    base = new URL(siteBaseUrl.trim());
  } catch {
    return null;
  }
  if (url.origin !== base.origin) return null;
  return { path: `${url.pathname}${url.search}` || "/", hash: url.hash };
}
