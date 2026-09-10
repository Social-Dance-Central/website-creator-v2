/**
 * @file server/shared/ssrf.ts
 * @description Server-side request forgery policy for every outbound fetch of
 * a user-controlled URL (admin media migration, export media embedding).
 *
 * Dependency-free on purpose (node:net only) so the export worker can import
 * it without pulling the S3 SDK into the media path. Not export-safe — never
 * add it to EXPORT_MANIFEST.sharedRegistryFiles.
 */
import { isIPv4, isIPv6 } from "node:net";

const MAX_REDIRECTS = 3;

function isPrivateIPv4(host: string): boolean {
  return (
    host === "0.0.0.0" ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

function isPrivateIPv6(host: string): boolean {
  const h = host.toLowerCase();
  if (h === "::" || h === "::1") return true;
  // Unique-local fc00::/7 and link-local fe80::/10.
  if (/^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h)) return true;
  // IPv4-mapped (::ffff:a.b.c.d or ::ffff:hex) — re-run the v4 rules.
  const mapped = /^::ffff:(.+)$/.exec(h);
  if (mapped) {
    const tail = mapped[1] ?? "";
    if (isIPv4(tail)) return isPrivateIPv4(tail);
    const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(tail);
    if (hex) {
      const n = (parseInt(hex[1] ?? "0", 16) << 16) | parseInt(hex[2] ?? "0", 16);
      const v4 = [24, 16, 8, 0].map((s) => ((n >>> s) & 255).toString()).join(".");
      return isPrivateIPv4(v4);
    }
    return true; // unrecognised mapped form: fail closed
  }
  return false;
}

/**
 * Reject non-`https` URLs and hosts that resolve to the local machine or a
 * private network (IPv4 and IPv6 literals, plus local hostname suffixes).
 * Returns a reason string when the URL must be blocked, or null when allowed.
 * Performs no DNS resolution — DNS rebinding is out of scope.
 */
export function ssrfBlockReason(rawUrl: string): string | null {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return "invalid URL";
  }
  if (url.protocol !== "https:") return "only https URLs are allowed";

  const host = url.hostname.toLowerCase();
  const bare = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  if (
    bare === "localhost" ||
    bare.endsWith(".localhost") ||
    bare.endsWith(".internal") ||
    bare.endsWith(".local") ||
    (isIPv4(bare) && isPrivateIPv4(bare)) ||
    (isIPv6(bare) && isPrivateIPv6(bare))
  ) {
    return "host is not publicly routable";
  }
  return null;
}

/**
 * `fetch` under the SSRF policy: the initial URL and EVERY redirect hop must
 * pass `ssrfBlockReason`. Redirects are followed manually (`redirect: "manual"`)
 * so a public host cannot bounce the server into the private network; at most
 * MAX_REDIRECTS hops. Any `redirect` in `init` is overridden.
 */
export async function fetchWithSsrfPolicy(url: string, init: RequestInit = {}): Promise<Response> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const blocked = ssrfBlockReason(current);
    if (blocked) throw new Error(`Refusing to fetch ${current}: ${blocked}`);
    const response = await fetch(current, { ...init, redirect: "manual" });
    const isRedirect = response.status >= 300 && response.status < 400;
    if (!isRedirect) return response;
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location) throw new Error(`Redirect from ${current} has no location`);
    current = new URL(location, current).toString();
  }
  throw new Error(`Too many redirects from ${url}`);
}
