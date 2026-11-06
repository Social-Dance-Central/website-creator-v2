// @vitest-environment node
/**
 * The editor's per-IP bucket key (server/shared/limiter-key.ts) and the exported
 * server.js copy (`limiterKey` in server/worker/templates/server/core.mjs) must agree:
 * both are run here over the same addresses (SEC-PUB-4).
 */
import { isIP } from "node:net";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { limiterKey } from "../limiter-key.js";
import { generateServerJs } from "../../worker/templates/scaffold.js";

function exportedLimiterKey(): (ip: string) => string {
  const js = generateServerJs("www.example.com");
  const start = js.indexOf("// ---WINDOW_LIMITER_START---");
  const end = js.indexOf("// ---WINDOW_LIMITER_END---");
  if (start < 0 || end < 0) throw new Error("Generated window limiter not found");
  return (runInNewContext(`${js.slice(start, end)}\n({ limiterKey });`, { Date, isIP, process: { env: {} } }) as { limiterKey: (ip: string) => string }).limiterKey;
}

const ADDRESSES = [
  "203.0.113.9",
  "::ffff:203.0.113.9",
  "::FFFF:198.51.100.1",
  "2001:db8:abcd:12::1",
  "2001:0DB8:ABCD:0012:ffff:ffff:ffff:ffff",
  "2001:db8::1",
  "2001:db8:0:0:5::",
  "::1",
  "::",
  "fe80::1%eth0",
  "64:ff9b::192.0.2.33",
  "2a02:1234:5678:9abc:1:2:3:4",
  "unknown",
  "",
];

describe("limiterKey", () => {
  it("keys IPv4 as is, IPv4-mapped as IPv4 and IPv6 by its /64", () => {
    expect(limiterKey("203.0.113.9")).toBe("203.0.113.9");
    expect(limiterKey("::ffff:203.0.113.9")).toBe("203.0.113.9");
    expect(limiterKey("2001:db8:abcd:12::1")).toBe("2001:db8:abcd:12");
    expect(limiterKey("2001:db8:abcd:12:ffff:1:2:3")).toBe("2001:db8:abcd:12");
    expect(limiterKey("2001:0DB8:ABCD:0012:ffff:ffff:ffff:ffff")).toBe("2001:db8:abcd:12");
    expect(limiterKey("2001:db8::1")).toBe("2001:db8:0:0");
    expect(limiterKey("::1")).toBe("0:0:0:0");
    expect(limiterKey("fe80::1%eth0")).toBe("fe80:0:0:0");
    expect(limiterKey(undefined)).toBe("unknown");
    expect(limiterKey("2001:db8:abcd:12::1")).not.toBe(limiterKey("2001:db8:abcd:13::1"));
  });

  it.each(ADDRESSES)("matches the exported server.js copy for %j", (address) => {
    expect(limiterKey(address)).toBe(exportedLimiterKey()(address));
  });
});
