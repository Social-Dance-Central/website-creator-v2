/**
 * @file server/shared/website-url.ts
 * @description `normalizeWebsiteUrl`: a hand-typed website ("www.example.com",
 * "https:/example.com/book?ref=x") as an absolute http(s) URL, or "" when it has no usable
 * host. Unlike `normalizeSiteBaseUrl` (a site's canonical base: origin + path only) it keeps
 * the path, query and fragment, because a business website may point at a specific page.
 * Import-free and browser-safe: the live JSON-LD builder (`src/lib/public/schema-org.ts`,
 * shipped in exports via EXPORT_MANIFEST.sharedRegistryFiles) and the export shell
 * (`server/worker/templates/scaffold.ts`) both use this one copy.
 */

/** A hand-typed website as an absolute http(s) URL; "" when there is no usable host. */
export function normalizeWebsiteUrl(url: string | null | undefined): string {
  if (typeof url !== "string") return "";
  let value = url.trim();
  if (!value) return "";
  // Repair a collapsed protocol: "https:/host" → "https://host".
  value = value.replace(/^(https?):\/(?!\/)/i, "$1://");
  if (!/^https?:\/\//i.test(value)) {
    // A relative path or another scheme (mailto:, javascript:) is not a website.
    if (value.startsWith("/") || /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(value)) return "";
    value = `https://${value}`;
  }
  try {
    const parsed = new URL(value);
    if (!parsed.hostname) return "";
    // A bare site stays "https://host" (no trailing slash), as typed by most owners.
    return parsed.pathname === "/" && !parsed.search && !parsed.hash ? parsed.origin : parsed.href;
  } catch {
    return "";
  }
}
