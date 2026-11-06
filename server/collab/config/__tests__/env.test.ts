// @vitest-environment node
/**
 * @file Regression coverage for collaboration-service port selection.
 * Railway's platform PORT must work without overriding an explicit COLLAB_PORT.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

function setValidEnvironment(): void {
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-key");
}

describe("server/collab/config/env.ts", () => {
  it("uses Railway's injected PORT when COLLAB_PORT is absent", async () => {
    setValidEnvironment();
    vi.stubEnv("PORT", "4567");
    delete process.env.COLLAB_PORT;

    const { env } = await import("../env.js");

    expect(env.COLLAB_PORT).toBe(4567);
  });

  it("prefers an explicit COLLAB_PORT over PORT", async () => {
    setValidEnvironment();
    vi.stubEnv("PORT", "4567");
    vi.stubEnv("COLLAB_PORT", "6789");

    const { env } = await import("../env.js");

    expect(env.COLLAB_PORT).toBe(6789);
  });

  it("defaults to 1234 when neither port setting is present", async () => {
    setValidEnvironment();
    delete process.env.PORT;
    delete process.env.COLLAB_PORT;

    const { env } = await import("../env.js");

    expect(env.COLLAB_PORT).toBe(1234);
  });

  it("reads an optional Cloudflare origin secret of 32+ characters (SEC-PUB-2)", async () => {
    setValidEnvironment();
    vi.stubEnv("CLOUDFLARE_ORIGIN_SECRET", "");
    expect((await import("../env.js")).env.CLOUDFLARE_ORIGIN_SECRET).toBeUndefined();

    vi.resetModules();
    vi.stubEnv("CLOUDFLARE_ORIGIN_SECRET", "test-cloudflare-origin-secret-123456789");
    expect((await import("../env.js")).env.CLOUDFLARE_ORIGIN_SECRET)
      .toBe("test-cloudflare-origin-secret-123456789");

    vi.resetModules();
    vi.stubEnv("CLOUDFLARE_ORIGIN_SECRET", "too-short");
    await expect(import("../env.js")).rejects.toThrow(/CLOUDFLARE_ORIGIN_SECRET/);
  });
});
