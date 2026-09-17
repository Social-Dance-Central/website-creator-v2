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
});
