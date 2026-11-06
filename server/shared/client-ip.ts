import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

/**
 * The client address behind every per-IP limit on the editor host: the web server
 * (`server/web/middleware/rate-limit.ts`) and the collab server's pre-auth
 * `/api/session` + `/api/flush` buckets (`server/collab/collab-server.ts`). One rule, in
 * this order:
 *
 * 1. `CF-Connecting-IP`, but only when the request also carries the Cloudflare origin
 *    secret (`X-SDC-Origin-Verify`, compared in constant time). Cloudflare writes both
 *    headers on the way to the origin, so together they are the real visitor. Without the
 *    secret the header is client-supplied and ignored.
 * 2. `X-Real-IP` when Railway's environment marker says we run there: Railway OVERWRITES it
 *    with the address its edge received the connection from. Behind Cloudflare that is the
 *    shared Cloudflare EDGE address, not the visitor (source `"railway"`), so many visitors
 *    share it. `X-Forwarded-For` is never read: its length varies with the hops in front.
 * 3. The direct socket peer (fail closed, never a client-supplied header).
 *
 * The exported site's server.js cannot import this module, so it carries its own copy of
 * steps 2 and 3 (`clientIp` in server/worker/templates/server/core.mjs; it never trusts
 * Cloudflare's header because published sites have no origin secret).
 * server/shared/__tests__/client-ip.parity.test.ts runs both over the same requests.
 */

export const CLOUDFLARE_ORIGIN_HEADER = "x-sdc-origin-verify";
export const CLOUDFLARE_CLIENT_IP_HEADER = "cf-connecting-ip";
export const RAILWAY_CLIENT_IP_HEADER = "x-real-ip";

/** Where the address came from. `"railway"` behind a CDN is the CDN edge, shared by many visitors. */
export type ClientIpSource = "cloudflare" | "railway" | "peer";

/** The parts of a request the rule reads; adapters exist for Express and node:http. */
export interface ClientIpRequest {
  /** The value of a header by its lower-case name; `undefined` when absent. */
  header(name: string): string | undefined;
  /** The socket peer address. */
  remoteAddress: string | undefined;
}

export interface ClientIpPolicy {
  /** The Cloudflare origin secret, when the service has one configured. */
  cloudflareOriginSecret?: string | undefined;
  /** True when Railway's runtime marker (`RAILWAY_ENVIRONMENT_ID`) is set. */
  onRailway: boolean;
}

function trimmed(value: string | undefined): string | undefined {
  const text = value?.trim();
  return text || undefined;
}

/** A parseable IP address, IPv4-mapped IPv6 unwrapped to IPv4; otherwise `undefined`. */
export function validIp(value: string | undefined): string | undefined {
  if (!value) return undefined;
  // Node commonly exposes IPv4 socket peers as IPv4-mapped IPv6 addresses.
  const normalized = value.startsWith("::ffff:") ? value.slice(7) : value;
  return isIP(normalized) === 0 ? undefined : normalized;
}

/** Constant-time comparison of the origin-secret header with the configured secret. */
export function originSecretMatches(actual: string | undefined, expected: string | undefined): boolean {
  if (!actual || !expected) return false;
  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

/** The verified Cloudflare visitor address, or `undefined` for a request without the origin secret. */
export function trustedCloudflareClientIp(
  request: ClientIpRequest,
  cloudflareOriginSecret: string | undefined,
): string | undefined {
  if (!originSecretMatches(trimmed(request.header(CLOUDFLARE_ORIGIN_HEADER)), cloudflareOriginSecret)) {
    return undefined;
  }
  return validIp(trimmed(request.header(CLOUDFLARE_CLIENT_IP_HEADER)));
}

/** The client address of a request and where it came from (see the file header for the rule). */
export function resolveClientIp(
  request: ClientIpRequest,
  policy: ClientIpPolicy,
): { ip: string; source: ClientIpSource } {
  const cloudflareIp = trustedCloudflareClientIp(request, policy.cloudflareOriginSecret);
  if (cloudflareIp) return { ip: cloudflareIp, source: "cloudflare" };

  if (policy.onRailway) {
    const railwayIp = trimmed(request.header(RAILWAY_CLIENT_IP_HEADER));
    if (railwayIp && isIP(railwayIp)) return { ip: railwayIp, source: "railway" };
  }

  return { ip: request.remoteAddress || "unknown", source: "peer" };
}

/** Adapt a node:http request (`IncomingMessage`) to {@link ClientIpRequest}. A repeated header is not trusted. */
export function nodeClientIpRequest(request: {
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string | undefined } | undefined;
}): ClientIpRequest {
  return {
    header: (name) => {
      const value = request.headers[name];
      return typeof value === "string" ? value : undefined;
    },
    remoteAddress: request.socket?.remoteAddress,
  };
}
