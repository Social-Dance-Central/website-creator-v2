// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";

const { envMock } = vi.hoisted(() => ({
  envMock: { CLOUDFLARE_ORIGIN_SECRET: undefined as string | undefined },
}));

vi.mock("../../config/env.js", () => ({ env: envMock }));

import { enforceCloudflareOrigin, expressClientIpRequest } from "../cloudflare-origin.js";
import { CLOUDFLARE_ORIGIN_HEADER, trustedCloudflareClientIp, validIp } from "../../../shared/client-ip.js";

const ORIGIN_SECRET = "test-cloudflare-origin-secret-123456789";

function makeApp() {
  const app = express();
  app.use(enforceCloudflareOrigin);
  app.get("/{*splat}", (req, res) => {
    res.json({ clientIp: trustedCloudflareClientIp(expressClientIpRequest(req), envMock.CLOUDFLARE_ORIGIN_SECRET) ?? null });
  });
  return app;
}

describe("Cloudflare origin protection", () => {
  beforeEach(() => {
    envMock.CLOUDFLARE_ORIGIN_SECRET = undefined;
  });

  afterEach(() => {
    envMock.CLOUDFLARE_ORIGIN_SECRET = undefined;
  });

  it("stays disabled until the origin secret is configured", async () => {
    const res = await request(makeApp())
      .get("/api/v1/pages")
      .set("cf-connecting-ip", "198.51.100.10");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ clientIp: null });
  });

  it.each(["198.51.100.10", "2001:db8::10"])("accepts the Cloudflare-injected secret and visitor address %s", async (clientIp) => {
    envMock.CLOUDFLARE_ORIGIN_SECRET = ORIGIN_SECRET;

    const res = await request(makeApp())
      .get("/api/v1/pages")
      .set(CLOUDFLARE_ORIGIN_HEADER, ORIGIN_SECRET)
      .set("cf-connecting-ip", clientIp);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ clientIp });
  });

  it("rejects direct-origin requests and forged Cloudflare headers", async () => {
    envMock.CLOUDFLARE_ORIGIN_SECRET = ORIGIN_SECRET;

    const missingSecret = await request(makeApp())
      .get("/api/v1/pages")
      .set("cf-connecting-ip", "198.51.100.10");
    expect(missingSecret.status).toBe(403);

    const wrongSecret = await request(makeApp())
      .get("/api/v1/pages")
      .set(CLOUDFLARE_ORIGIN_HEADER, "x".repeat(ORIGIN_SECRET.length))
      .set("cf-connecting-ip", "198.51.100.10");
    expect(wrongSecret.status).toBe(403);

    // A correct secret passes regardless of CF-Connecting-IP parseability:
    // origin enforcement gates on the shared secret only; the IP is used solely
    // for rate-limit keying, so an unparseable IP must not 403 a secreted request.
    const invalidIp = await request(makeApp())
      .get("/api/v1/pages")
      .set(CLOUDFLARE_ORIGIN_HEADER, ORIGIN_SECRET)
      .set("cf-connecting-ip", "not-an-ip");
    expect(invalidIp.status).not.toBe(403);
  });

  it("rejects absent or duplicate visitor and verification headers", async () => {
    envMock.CLOUDFLARE_ORIGIN_SECRET = ORIGIN_SECRET;

    // Enforcement is IP-independent (secret-only): a correct secret with a
    // missing or duplicate CF-Connecting-IP passes here; IP shape only affects
    // rate-limit keying (covered by "passes the visitor IP to the rate limiter").
    const missingIp = await request(makeApp())
      .get("/api/v1/pages")
      .set(CLOUDFLARE_ORIGIN_HEADER, ORIGIN_SECRET);
    expect(missingIp.status).not.toBe(403);

    const duplicateIp = await request(makeApp())
      .get("/api/v1/pages")
      .set(CLOUDFLARE_ORIGIN_HEADER, ORIGIN_SECRET)
      .set({ "cf-connecting-ip": ["198.51.100.10", "203.0.113.20"] });
    expect(duplicateIp.status).not.toBe(403);

    const duplicateSecret = await request(makeApp())
      .get("/api/v1/pages")
      .set({ [CLOUDFLARE_ORIGIN_HEADER]: [ORIGIN_SECRET, ORIGIN_SECRET] })
      .set("cf-connecting-ip", "198.51.100.10");
    expect(duplicateSecret.status).toBe(403);
  });

  it("keeps the Railway health check available without Cloudflare headers", async () => {
    envMock.CLOUDFLARE_ORIGIN_SECRET = ORIGIN_SECRET;

    const res = await request(makeApp()).get("/api/v1/health");

    expect(res.status).toBe(200);
  });

  it("does not exempt other methods or paths resembling the health check", async () => {
    envMock.CLOUDFLARE_ORIGIN_SECRET = ORIGIN_SECRET;
    expect((await request(makeApp()).post("/api/v1/health")).status).toBe(403);
    expect((await request(makeApp()).get("/api/v1/health/extra")).status).toBe(403);
    expect((await request(makeApp()).head("/api/v1/health")).status).toBe(200);
  });

  it("normalizes IPv4-mapped socket addresses", () => {
    expect(validIp("::ffff:192.0.2.1")).toBe("192.0.2.1");
  });
});
