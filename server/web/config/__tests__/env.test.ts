// @vitest-environment node
/**
 * Tests for server/web/config/env.ts
 *
 * env.ts is import-time side-effectful: it calls loadEnv() at module level and
 * THROWS on invalid env. We use vi.stubEnv + vi.resetModules + dynamic import so
 * each test exercises the module fresh with controlled environment variables.
 */
import { describe, it, expect, vi, afterEach } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** Minimal env that satisfies the web envSchema */
function makeValidWebEnv(): Record<string, string> {
  return {
    NODE_ENV: "test",
    SUPABASE_SERVICE_ROLE_KEY: "svc-role-key-abc",
  };
}

describe("server/web/config/env.ts", () => {
  it.each(["", undefined, "warn"])("accepts LOG_LEVEL=%s at startup", async (level) => {
    for (const [k, v] of Object.entries(makeValidWebEnv())) vi.stubEnv(k, v);
    vi.stubEnv("LOG_LEVEL", level);
    vi.resetModules();
    const mod = await import("../env.js");
    expect(mod.env.LOG_LEVEL).toBe(level || undefined);
  });

  it("rejects an invalid nonempty LOG_LEVEL", async () => {
    for (const [k, v] of Object.entries(makeValidWebEnv())) vi.stubEnv(k, v);
    vi.stubEnv("LOG_LEVEL", "verbose");
    vi.resetModules();
    await expect(import("../env.js")).rejects.toThrow(/LOG_LEVEL/);
  });

  it("parses and exports a valid env object when required vars are set", async () => {
    const vars = makeValidWebEnv();
    for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);

    vi.resetModules();
    const mod = await import("../env.js");
    expect(mod.env).toMatchObject({
      NODE_ENV: "test",
      SUPABASE_SERVICE_ROLE_KEY: "svc-role-key-abc",
    });
  });

  it("defaults PORT to 8080 when not set", async () => {
    const vars = makeValidWebEnv();
    for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
    vi.stubEnv("PORT", "");

    vi.resetModules();
    // PORT="" would fail coerce.number — unset it instead
    delete process.env.PORT;
    const mod = await import("../env.js");
    expect(mod.env.PORT).toBe(8080);
  });

  it("throws when SUPABASE_SERVICE_ROLE_KEY is missing", async () => {
    vi.stubEnv("NODE_ENV", "test");
    // Ensure SUPABASE_SERVICE_ROLE_KEY is absent
    vi.resetModules();
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    await expect(import("../env.js")).rejects.toThrow(
      /Invalid environment variables/,
    );
  });

  it("throws with the field name in the error message", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.resetModules();
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    await expect(import("../env.js")).rejects.toThrow(
      /SUPABASE_SERVICE_ROLE_KEY/,
    );
  });

  it("preprocesses empty-string VITE_SUPABASE_URL to undefined (no URL error)", async () => {
    const vars = makeValidWebEnv();
    for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
    vi.stubEnv("VITE_SUPABASE_URL", "");

    vi.resetModules();
    const mod = await import("../env.js");
    expect(mod.env.VITE_SUPABASE_URL).toBeUndefined();
  });

  it("accepts a valid VITE_SUPABASE_URL", async () => {
    const vars = makeValidWebEnv();
    for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
    vi.stubEnv("VITE_SUPABASE_URL", "https://proj.supabase.co");

    vi.resetModules();
    const mod = await import("../env.js");
    expect(mod.env.VITE_SUPABASE_URL).toBe("https://proj.supabase.co");
  });

  it("accepts a 32+ character Cloudflare origin secret", async () => {
    const vars = makeValidWebEnv();
    for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
    vi.stubEnv("CLOUDFLARE_ORIGIN_SECRET", "test-cloudflare-origin-secret-123456789");

    vi.resetModules();
    const mod = await import("../env.js");
    expect(mod.env.CLOUDFLARE_ORIGIN_SECRET).toBe("test-cloudflare-origin-secret-123456789");
  });

  it("rejects a short Cloudflare origin secret", async () => {
    const vars = makeValidWebEnv();
    for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
    vi.stubEnv("CLOUDFLARE_ORIGIN_SECRET", "too-short");

    vi.resetModules();
    await expect(import("../env.js")).rejects.toThrow(/CLOUDFLARE_ORIGIN_SECRET/);
  });
});
