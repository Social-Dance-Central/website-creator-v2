// @vitest-environment node
import { createServer, type Server } from "node:http";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { envMock } = vi.hoisted(() => ({
  envMock: {
    NODE_ENV: "production",
    PORT: 0,
    APP_ORIGIN: "https://editor.example.com",
    CLOUDFLARE_ORIGIN_SECRET: "test-cloudflare-origin-secret-123456789",
    // Small ceiling so the quota-exhaustion test below stays fast and
    // deterministic (production default is 1500).
    GLOBAL_RATE_LIMIT_MAX: 5,
  },
}));

vi.mock("../config/env.js", () => ({ env: envMock }));

import { createApp } from "../app.js";
import { resetRateLimiters } from "../middleware/rate-limit.js";

describe("editor server middleware ordering", () => {
  // One listening server per test, driven by supertest. Handing supertest an
  // *already listening* server matters here: given a bare app it opens and
  // closes an ephemeral server per request, and the quota-exhaustion test
  // below churns a request per slot — which is what made this file flake with
  // `socket hang up` when the whole suite ran in parallel with a large ceiling.
  let app: Server;

  beforeEach(async () => {
    // The rate limiters are module-scoped singletons shared by every app built
    // from this factory. Without a reset, the exhaustion test below poisons the
    // quota for whatever runs next and the observed boundary wanders (this file
    // was intermittently red on `404 to be 401` / `429 to be 401`).
    resetRateLimiters();
    // A fresh app per test keeps route state out of the picture too; only the
    // limiter stores are genuinely shared.
    app = createServer(createApp());
    await new Promise<void>((resolve) => { app.listen(0, resolve); });
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => { app.close(() => { resolve(); }); });
  });

  it("charges one global quota slot per request across router fallthroughs", async () => {
    const res = await request(app)
      .post("/api/v1/check-repo")
      .set("x-sdc-origin-verify", envMock.CLOUDFLARE_ORIGIN_SECRET)
      .set("cf-connecting-ip", "198.51.100.10")
      .send({ repoName: "test" });

    expect(res.status).toBe(401);
    expect(res.headers["ratelimit-remaining"]).toBe(String(envMock.GLOBAL_RATE_LIMIT_MAX - 1));
  });

  it("keeps health available after the visitor exhausts the API quota", async () => {
    for (let i = 0; i < envMock.GLOBAL_RATE_LIMIT_MAX; i++) {
      const res = await request(app)
        .post("/api/v1/check-repo")
        .set("x-sdc-origin-verify", envMock.CLOUDFLARE_ORIGIN_SECRET)
        .set("cf-connecting-ip", "198.51.100.20");
      expect(res.status).toBe(401);
    }

    const limited = await request(app)
      .post("/api/v1/check-repo")
      .set("x-sdc-origin-verify", envMock.CLOUDFLARE_ORIGIN_SECRET)
      .set("cf-connecting-ip", "198.51.100.20");
    expect(limited.status).toBe(429);

    const health = await request(app)
      .get("/api/v1/health")
      .set("x-sdc-origin-verify", envMock.CLOUDFLARE_ORIGIN_SECRET)
      .set("cf-connecting-ip", "198.51.100.20");
    expect(health.status).toBe(200);
    expect(health.headers).not.toHaveProperty("ratelimit-limit");

    const railwayHealth = await request(app).get("/api/v1/health");
    expect(railwayHealth.status).toBe(200);
  });

  it("mounts /readiness behind the quota and /health in front of it", async () => {
    // Readiness costs a live round-trip per hit, so unlike liveness it is inside
    // the global quota (and carries its own tighter limiter — see
    // routes/__tests__/readiness.test.ts).
    const readiness = await request(app)
      .get("/api/v1/readiness")
      .set("x-sdc-origin-verify", envMock.CLOUDFLARE_ORIGIN_SECRET)
      .set("cf-connecting-ip", "198.51.100.40");
    expect(readiness.headers).toHaveProperty("ratelimit-limit");

    const health = await request(app)
      .get("/api/v1/health")
      .set("x-sdc-origin-verify", envMock.CLOUDFLARE_ORIGIN_SECRET)
      .set("cf-connecting-ip", "198.51.100.40");
    expect(health.status).toBe(200);
    expect(health.headers).not.toHaveProperty("ratelimit-limit");
  });

  it("rejects direct-origin requests before parsing their bodies", async () => {
    const res = await request(app)
      .post("/api/v1/check-repo")
      .set("Content-Type", "application/json")
      .send("{malformed json");
    expect(res.status).toBe(403);
  });

  it("enforces origin verification before CORS handles preflights", async () => {
    const direct = await request(app)
      .options("/api/v1/check-repo")
      .set("Origin", envMock.APP_ORIGIN)
      .set("Access-Control-Request-Method", "POST");
    expect(direct.status).toBe(403);

    const proxied = await request(app)
      .options("/api/v1/check-repo")
      .set("Origin", envMock.APP_ORIGIN)
      .set("Access-Control-Request-Method", "POST")
      .set("x-sdc-origin-verify", envMock.CLOUDFLARE_ORIGIN_SECRET)
      .set("cf-connecting-ip", "198.51.100.30");
    expect(proxied.status).toBe(204);
    expect(proxied.headers["access-control-allow-origin"]).toBe(envMock.APP_ORIGIN);
  });

  // SEC-PUB-1: nothing frames the editor, not even an author iframe of its own origin.
  it("forbids framing every editor response, the SPA pages appended after the API included", async () => {
    const withSpa = createApp();
    // What index.ts appends after the factory: the static files and the SPA fallback.
    withSpa.get("/{*splat}", (_req, res) => { res.type("html").send("<!doctype html><title>editor</title>"); });
    const server = createServer(withSpa);
    await new Promise<void>((resolve) => { server.listen(0, resolve); });
    try {
      for (const path of ["/edit/00000000-0000-4000-8000-000000000000", "/", "/api/v1/health"]) {
        const res = await request(server)
          .get(path)
          .set("x-sdc-origin-verify", envMock.CLOUDFLARE_ORIGIN_SECRET)
          .set("cf-connecting-ip", "198.51.100.50");
        expect(res.status).toBe(200);
        expect(res.headers["x-frame-options"]).toBe("DENY");
        expect(res.headers["content-security-policy"]).toBe("frame-ancestors 'none'");
      }
    } finally {
      await new Promise<void>((resolve) => { server.close(() => { resolve(); }); });
    }
  });
});
