// @vitest-environment node
/**
 * Tests for server/web/config/cors-origins.ts
 *
 * Verifies the production CORS allow-list: no localhost leakage, APP_ORIGIN
 * inclusion, and that the Railway origin regex is anchored + https-only.
 */
import { describe, it, expect } from "vitest";
import { buildAllowedOrigins, RAILWAY_ORIGIN } from "../cors-origins.js";

/**
 * Mirrors how the `cors` package matches an entry against a request origin:
 * strings match by strict equality, RegExps match via `.test(origin)`.
 * See node_modules/cors/lib/index.js isOriginAllowed().
 */
function isAllowed(origins: (string | RegExp)[], origin: string): boolean {
  return origins.some((o) =>
    o instanceof RegExp ? o.test(origin) : o === origin,
  );
}

describe("buildAllowedOrigins", () => {
  it("includes APP_ORIGIN when set", () => {
    const origins = buildAllowedOrigins({ APP_ORIGIN: "https://app.example.com" });
    expect(origins).toContain("https://app.example.com");
    expect(isAllowed(origins, "https://app.example.com")).toBe(true);
  });

  it("omits APP_ORIGIN when unset", () => {
    const origins = buildAllowedOrigins({ APP_ORIGIN: undefined });
    expect(origins.every((o) => typeof o !== "string")).toBe(true);
  });

  it("never allow-lists localhost origins", () => {
    const withApp = buildAllowedOrigins({ APP_ORIGIN: "https://app.example.com" });
    const withoutApp = buildAllowedOrigins({ APP_ORIGIN: undefined });
    for (const origins of [withApp, withoutApp]) {
      expect(isAllowed(origins, "http://localhost:8080")).toBe(false);
      expect(isAllowed(origins, "http://localhost:5173")).toBe(false);
    }
  });

  it("always includes the Railway origin matcher", () => {
    const origins = buildAllowedOrigins({ APP_ORIGIN: undefined });
    expect(origins).toContain(RAILWAY_ORIGIN);
  });
});

describe("RAILWAY_ORIGIN", () => {
  it("matches https Railway subdomains", () => {
    expect(RAILWAY_ORIGIN.test("https://foo.up.railway.app")).toBe(true);
    expect(RAILWAY_ORIGIN.test("https://web-production-1234.up.railway.app")).toBe(true);
  });

  it("rejects plaintext (http) Railway origins", () => {
    expect(RAILWAY_ORIGIN.test("http://foo.up.railway.app")).toBe(false);
  });

  it("rejects hostnames that only end past the anchor", () => {
    expect(RAILWAY_ORIGIN.test("https://foo.up.railway.app.evil.com")).toBe(false);
  });

  it("rejects origins that merely contain the pattern as a substring", () => {
    expect(RAILWAY_ORIGIN.test("https://notrailway.com/?x=.up.railway.app")).toBe(false);
  });

  it("rejects unrelated origins", () => {
    expect(RAILWAY_ORIGIN.test("https://evil.com")).toBe(false);
  });
});
