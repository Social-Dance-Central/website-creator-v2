// @vitest-environment node
/**
 * Tests for server/web/config/cors-origins.ts
 *
 * Verifies the production CORS allow-list: no localhost leakage, APP_ORIGIN
 * inclusion, and that Railway's shared *.up.railway.app domain is NOT allowed.
 */
import { describe, it, expect } from "vitest";
import { buildAllowedOrigins } from "../cors-origins.js";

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

  it("is empty when APP_ORIGIN is unset", () => {
    const origins = buildAllowedOrigins({ APP_ORIGIN: undefined });
    expect(origins).toEqual([]);
  });

  it("never allow-lists localhost origins", () => {
    const withApp = buildAllowedOrigins({ APP_ORIGIN: "https://app.example.com" });
    const withoutApp = buildAllowedOrigins({ APP_ORIGIN: undefined });
    for (const origins of [withApp, withoutApp]) {
      expect(isAllowed(origins, "http://localhost:8080")).toBe(false);
      expect(isAllowed(origins, "http://localhost:5173")).toBe(false);
    }
  });

  it("never allow-lists Railway's shared *.up.railway.app domain", () => {
    const withApp = buildAllowedOrigins({ APP_ORIGIN: "https://app.example.com" });
    const withoutApp = buildAllowedOrigins({ APP_ORIGIN: undefined });
    for (const origins of [withApp, withoutApp]) {
      expect(isAllowed(origins, "https://foo.up.railway.app")).toBe(false);
      expect(isAllowed(origins, "https://web-production-1234.up.railway.app")).toBe(false);
    }
  });
});
