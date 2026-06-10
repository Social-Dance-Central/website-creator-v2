/**
 * @file server/shared/assert-public-url.ts
 * @description SSRF guard for server-side fetches of user-supplied URLs.
 *
 * The export/migration pipeline downloads image URLs that come from page
 * content (i.e. attacker-influenceable). Without a guard, a value like
 * `http://169.254.169.254/latest/meta-data/` or `http://127.0.0.1:6379/` would
 * make the server fetch internal resources (cloud metadata, local services).
 *
 * `assertPublicHttpUrl` rejects non-http(s) schemes and any host that resolves
 * to a private / loopback / link-local / reserved address. Callers should also
 * pass `redirect: "error"` to fetch so a public URL can't 30x-redirect to a
 * private one after the check.
 */
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** Returns a human-readable reason if `address` is non-public, else null. */
export function blockedAddressReason(address: string): string | null {
  const kind = isIP(address);
  if (kind === 4) {
    const parts = address.split(".").map(Number);
    const [a = 0, b = 0] = parts;
    if (a === 0) return "reserved 0.0.0.0/8";
    if (a === 10) return "private 10.0.0.0/8";
    if (a === 127) return "loopback 127.0.0.0/8";
    if (a === 169 && b === 254) return "link-local 169.254.0.0/16"; // incl. cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return "private 172.16.0.0/12";
    if (a === 192 && b === 168) return "private 192.168.0.0/16";
    if (a === 100 && b >= 64 && b <= 127) return "CGNAT 100.64.0.0/10";
    if (a >= 224) return "multicast/reserved";
    return null;
  }
  if (kind === 6) {
    const addr = address.toLowerCase();
    if (addr === "::1") return "loopback ::1";
    if (addr === "::") return "unspecified ::";
    if (addr.startsWith("fe80")) return "link-local fe80::/10";
    if (addr.startsWith("fc") || addr.startsWith("fd")) return "unique-local fc00::/7";
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(addr);
    if (mapped?.[1]) return blockedAddressReason(mapped[1]);
    return null;
  }
  return "unparseable address";
}

/**
 * Validate that `rawUrl` is an http(s) URL whose host resolves only to public
 * addresses. Throws on any violation; returns the parsed URL on success.
 */
export async function assertPublicHttpUrl(rawUrl: string): Promise<URL> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("Blocked URL: not a valid URL");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`Blocked URL: scheme ${url.protocol} is not http(s)`);
  }

  const host = url.hostname.startsWith("[") && url.hostname.endsWith("]")
    ? url.hostname.slice(1, -1)
    : url.hostname;

  if (host === "localhost" || host.endsWith(".localhost")) {
    throw new Error("Blocked URL: localhost is not public");
  }

  const addresses = isIP(host)
    ? [host]
    : await lookup(host, { all: true })
        .then((records) => records.map((r) => r.address))
        .catch(() => {
          throw new Error(`Blocked URL: cannot resolve host ${host}`);
        });

  if (addresses.length === 0) {
    throw new Error(`Blocked URL: host ${host} did not resolve`);
  }

  for (const address of addresses) {
    const reason = blockedAddressReason(address);
    if (reason) {
      throw new Error(`Blocked URL: ${host} → ${address} is not public (${reason})`);
    }
  }

  return url;
}
