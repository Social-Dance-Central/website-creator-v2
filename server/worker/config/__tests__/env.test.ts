// @vitest-environment node
/**
 * Tests for server/worker/config/env.ts
 *
 * Same pattern as server/web/config/env.test.ts: the module calls loadEnv()
 * at import time and throws on invalid env. Use vi.stubEnv + vi.resetModules
 * + dynamic import per test.
 */
import { describe, it, expect, vi, afterEach } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

/** Minimal env that satisfies workerEnvSchema */
function makeValidWorkerEnv(): Record<string, string> {
  return {
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://localhost/test",
    SUPABASE_SERVICE_ROLE_KEY: "svc-key",
    VITE_SUPABASE_URL: "https://proj.supabase.co",
  };
}

describe("server/worker/config/env.ts", () => {
  it.each(["", undefined, "warn"])("accepts LOG_LEVEL=%s at startup", async (level) => {
    for (const [k, v] of Object.entries(makeValidWorkerEnv())) vi.stubEnv(k, v);
    vi.stubEnv("LOG_LEVEL", level);
    vi.resetModules();
    const mod = await import("../env.js");
    expect(mod.env.LOG_LEVEL).toBe(level || undefined);
  });

  it("rejects an invalid nonempty LOG_LEVEL", async () => {
    for (const [k, v] of Object.entries(makeValidWorkerEnv())) vi.stubEnv(k, v);
    vi.stubEnv("LOG_LEVEL", "verbose");
    vi.resetModules();
    await expect(import("../env.js")).rejects.toThrow(/LOG_LEVEL/);
  });

  it("parses and exports a valid env object when required vars are set", async () => {
    for (const [k, v] of Object.entries(makeValidWorkerEnv())) vi.stubEnv(k, v);

    vi.resetModules();
    const mod = await import("../env.js");
    expect(mod.env).toMatchObject({
      NODE_ENV: "test",
      DATABASE_URL: "postgresql://localhost/test",
      SUPABASE_SERVICE_ROLE_KEY: "svc-key",
    });
  });

  it("throws when DATABASE_URL is missing", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc-key");
    vi.resetModules();
    delete process.env.DATABASE_URL;

    await expect(import("../env.js")).rejects.toThrow(
      /Worker env validation failed/,
    );
  });

  it("throws when SUPABASE_SERVICE_ROLE_KEY is missing", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("DATABASE_URL", "postgresql://localhost/test");
    vi.resetModules();
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    await expect(import("../env.js")).rejects.toThrow(
      /Worker env validation failed/,
    );
  });

  it("includes the missing field name in the error message", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc-key");
    vi.resetModules();
    delete process.env.DATABASE_URL;

    await expect(import("../env.js")).rejects.toThrow(/DATABASE_URL/);
  });

  it("preprocesses empty-string VITE_SUPABASE_URL to undefined", async () => {
    for (const [k, v] of Object.entries(makeValidWorkerEnv())) vi.stubEnv(k, v);
    vi.stubEnv("VITE_SUPABASE_URL", "");

    vi.resetModules();
    const mod = await import("../env.js");
    expect(mod.env.VITE_SUPABASE_URL).toBeUndefined();
  });

  it("defaults R2_EXPORTS_BUCKET to 'sdc-exports' when not set", async () => {
    for (const [k, v] of Object.entries(makeValidWorkerEnv())) vi.stubEnv(k, v);
    vi.resetModules();
    delete process.env.R2_EXPORTS_BUCKET;

    const mod = await import("../env.js");
    expect(mod.env.R2_EXPORTS_BUCKET).toBe("sdc-exports");
  });
});
