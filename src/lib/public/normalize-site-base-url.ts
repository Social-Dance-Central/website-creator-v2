/**
 * @file normalize-site-base-url.ts
 * @description Single source of truth for turning a stored/entered site base URL
 * (canonical URL) into a clean, absolute, well-formed origin+path with no trailing
 * slash. Pure + dependency-free so it can be shipped into exported sites and shared
 * by the export generator (sitemap/robots/index.html), the per-route head builder,
 * and the editor's SEO panel.
 *
 * Repairs the two malformed shapes we see in the wild:
 *   1. A collapsed protocol — `https:/host` (a single slash) → `https://host`.
 *   2. A bare host with no protocol — `host` → `https://host`.
 * Strips trailing slashes and returns `""` only when there is no usable host, so
 * callers can guard on the empty string instead of ever emitting a relative or
 * `https:/`-single-slash URL.
 *
 * NOTE: `server/shared/site-base-url.ts` keeps a server copy of this logic (used by the
 * export scaffold and the Claude connector) because server code (rootDir `server`, no `@/*` path alias) cannot import
 * from `src`. Keep the two in sync — both are covered by tests.
 */
export function normalizeSiteBaseUrl(url: string | null | undefined): string {
  if (typeof url !== "string") return "";
  let value = url.trim();
  if (!value) return "";

  // Repair a collapsed protocol: "https:/host" → "https://host" (leave "https://" intact).
  value = value.replace(/^(https?):\/(?!\/)/i, "$1://");

  // Prepend https:// when a bare host (or host/path) is given with no protocol.
  // A leading slash means a relative path (no host) — reject it rather than
  // fabricate a bogus `https:///path`.
  if (!/^https?:\/\//i.test(value)) {
    if (value.startsWith("/")) return "";
    value = `https://${value}`;
  }

  // Strip trailing slashes.
  value = value.replace(/\/+$/, "");

  // Reject anything that doesn't parse to a real host.
  try {
    const parsed = new URL(value);
    if (!parsed.hostname) return "";
  } catch {
    return "";
  }

  return value;
}
