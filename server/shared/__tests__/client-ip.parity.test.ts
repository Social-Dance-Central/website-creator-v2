// @vitest-environment node
/**
 * The editor host's client-address rule (server/shared/client-ip.ts, used by the web
 * server and the collab server) and the exported server.js copy (`clientIp` in
 * server/worker/templates/server/core.mjs) must agree on everything the exported site
 * shares: Railway's `X-Real-IP` only when the Railway marker is set, else the socket peer.
 * The exported site never trusts Cloudflare's `CF-Connecting-IP` (it has no origin
 * secret), so the editor rule is run here without one. DEAD-HYG-6 / SEC-PUB-2.
 */
import { isIP } from "node:net";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import {
  nodeClientIpRequest,
  resolveClientIp,
  trustedCloudflareClientIp,
} from "../client-ip.js";
import { generateServerJs } from "../../worker/templates/scaffold.js";

interface FakeRequest {
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress?: string };
}

function exportedClientIp(onRailway: boolean): (req: FakeRequest) => string {
  const js = generateServerJs("www.example.com");
  const start = js.indexOf("// ---WINDOW_LIMITER_START---");
  const end = js.indexOf("// ---WINDOW_LIMITER_END---");
  if (start < 0 || end < 0) throw new Error("Generated window limiter block not found");
  const env = onRailway ? { RAILWAY_ENVIRONMENT_ID: "env-1" } : {};
  return (runInNewContext(`${js.slice(start, end).replace(/^export /gm, "")}\n({ clientIp });`, {
    Date,
    isIP,
    process: { env },
  }) as { clientIp: (req: FakeRequest) => string }).clientIp;
}

const SECRET = "test-cloudflare-origin-secret-123456789";

const REQUESTS: Array<[string, FakeRequest]> = [
  ["peer only", { headers: {}, socket: { remoteAddress: "203.0.113.4" } }],
  ["IPv4-mapped peer", { headers: {}, socket: { remoteAddress: "::ffff:203.0.113.4" } }],
  ["no peer", { headers: {}, socket: {} }],
  ["X-Real-IP", { headers: { "x-real-ip": "198.51.100.2" }, socket: { remoteAddress: "10.0.0.1" } }],
  ["X-Real-IP padded", { headers: { "x-real-ip": "  198.51.100.2 " }, socket: { remoteAddress: "10.0.0.1" } }],
  ["X-Real-IP IPv6", { headers: { "x-real-ip": "2001:db8::5" }, socket: { remoteAddress: "10.0.0.1" } }],
  ["X-Real-IP garbage", { headers: { "x-real-ip": "not-an-ip" }, socket: { remoteAddress: "10.0.0.1" } }],
  ["X-Real-IP empty", { headers: { "x-real-ip": "" }, socket: { remoteAddress: "10.0.0.1" } }],
  ["X-Forwarded-For only", { headers: { "x-forwarded-for": "198.51.100.9, 10.0.0.2" }, socket: { remoteAddress: "10.0.0.1" } }],
  ["unverified CF-Connecting-IP", { headers: { "cf-connecting-ip": "198.51.100.3", "x-real-ip": "172.70.1.1" }, socket: { remoteAddress: "10.0.0.1" } }],
  ["CF-Connecting-IP with a secret header", {
    headers: { "cf-connecting-ip": "198.51.100.3", "x-sdc-origin-verify": SECRET, "x-real-ip": "172.70.1.1" },
    socket: { remoteAddress: "10.0.0.1" },
  }],
];

describe("client address rule (editor host vs exported server.js)", () => {
  for (const onRailway of [false, true]) {
    it.each(REQUESTS)(`agrees on %s (Railway marker ${String(onRailway)})`, (_name, req) => {
      const editor = resolveClientIp(nodeClientIpRequest(req), { onRailway }).ip;
      expect(editor).toBe(exportedClientIp(onRailway)(req));
    });
  }

  it("trusts CF-Connecting-IP only with the matching origin secret", () => {
    const headers = { "cf-connecting-ip": " ::ffff:198.51.100.3 ", "x-sdc-origin-verify": SECRET, "x-real-ip": "172.70.1.1" };
    const req = nodeClientIpRequest({ headers, socket: { remoteAddress: "10.0.0.1" } });
    expect(resolveClientIp(req, { onRailway: true, cloudflareOriginSecret: SECRET }))
      .toEqual({ ip: "198.51.100.3", source: "cloudflare" });
    expect(resolveClientIp(req, { onRailway: true })).toEqual({ ip: "172.70.1.1", source: "railway" });
    expect(resolveClientIp(req, { onRailway: true, cloudflareOriginSecret: `${SECRET}x` }))
      .toEqual({ ip: "172.70.1.1", source: "railway" });
    expect(trustedCloudflareClientIp(
      nodeClientIpRequest({ headers: { ...headers, "cf-connecting-ip": "nope" }, socket: {} }),
      SECRET,
    )).toBeUndefined();
    // A repeated header (two values) is not a single trustworthy value.
    expect(trustedCloudflareClientIp(
      nodeClientIpRequest({ headers: { ...headers, "x-sdc-origin-verify": [SECRET, SECRET] }, socket: {} }),
      SECRET,
    )).toBeUndefined();
  });
});
