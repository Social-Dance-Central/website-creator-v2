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
    GLOBAL_RATE_LIMIT_MAX: 1000,
  },
}));

vi.mock("../config/env.js", () => ({ env: envMock }));
// Real auth would call Supabase. The stand-in keeps the property under test:
// no Bearer header -> 401 before anything else runs.
vi.mock("../middleware/auth.js", () => ({
  requireAuth: (req: any, res: any, next: any) => {
    if (!req.headers.authorization?.startsWith("Bearer ")) {
      res.status(401).json({ error: "Missing or invalid authorization header" });
      return;
    }
    req.user = { id: "user-1" };
    next();
  },
  requireAdmin: (_req: any, _res: any, next: any) => next(),
}));
// Reaching ownership means the body was parsed; a 204 proves the route got that far.
vi.mock("../middleware/authorize.js", () => ({
  authorizeOwnership: (req: any, res: any) => {
    res.status(204).set("x-body-keys", Object.keys(req.body ?? {}).join(",")).end();
  },
  isPageMediaKey: () => true,
}));

import { createApp } from "../app.js";
import { resetRateLimiters } from "../middleware/rate-limit.js";

const BYPASS = { "x-sdc-origin-verify": envMock.CLOUDFLARE_ORIGIN_SECRET, "cf-connecting-ip": "198.51.100.77" };
const BEARER = { authorization: "Bearer t" };
const JSON_TYPE = { "content-type": "application/json" };
const big = (bytes: number) => JSON.stringify({ pageId: "x", pad: "a".repeat(bytes) });

describe("editor body parsing is per route, after limiter and auth", () => {
  let app: Server;
  beforeEach(async () => {
    resetRateLimiters();
    app = createServer(createApp());
    await new Promise<void>((resolve) => { app.listen(0, resolve); });
  });
  afterEach(async () => {
    await new Promise<void>((resolve) => { app.close(() => { resolve(); }); });
  });

  it("does not parse bodies sent to an unknown path (404, not a parse error)", async () => {
    const res = await request(app).post("/anything").set(BYPASS).set(JSON_TYPE).send("{malformed");
    expect(res.status).toBe(404);
    const api = await request(app).post("/api/v1/nope").set(BYPASS).set(JSON_TYPE).send("{malformed");
    expect(api.status).toBe(404);
  });

  it("does not buffer a large body for an unknown path", async () => {
    const res = await request(app).post("/anything").set(BYPASS).set(JSON_TYPE).send(big(11 * 1024 * 1024));
    expect(res.status).toBe(404);
  });

  it("rejects an unauthenticated caller with 401 before parsing the body", async () => {
    for (const path of ["/api/v1/exports", "/api/v1/upload-url", "/api/v1/upload-svg", "/api/v1/live-scores", "/api/v1/check-repo"]) {
      const res = await request(app).post(path).set(BYPASS).set(JSON_TYPE).send("{malformed");
      expect(res.status, path).toBe(401);
    }
  });

  it("returns 413 after auth for an oversized body on an ordinary authed route", async () => {
    const res = await request(app).post("/api/v1/exports").set(BYPASS).set(BEARER).set(JSON_TYPE).send(big(70 * 1024));
    expect(res.status).toBe(413);
    const small = await request(app).post("/api/v1/exports").set(BYPASS).set(BEARER).set(JSON_TYPE).send(big(1024));
    expect(small.status).toBe(204);
    expect(small.headers["x-body-keys"]).toBe("pageId,pad");
  });

  it("gives svg upload its own larger ceiling and still caps it", async () => {
    const ok = await request(app).post("/api/v1/upload-svg").set(BYPASS).set(BEARER).set(JSON_TYPE).send(big(2 * 1024 * 1024));
    expect(ok.status).toBe(204);
    const tooBig = await request(app).post("/api/v1/upload-svg").set(BYPASS).set(BEARER).set(JSON_TYPE).send(big(3 * 1024 * 1024));
    expect(tooBig.status).toBe(413);
    // The ordinary routes stay small even though svg is large.
    const other = await request(app).post("/api/v1/upload-url").set(BYPASS).set(BEARER).set(JSON_TYPE).send(big(1024 * 1024));
    expect(other.status).toBe(413);
  });

  it("sizes list routes for 200 URLs/keys", async () => {
    const urls = Array.from({ length: 200 }, (_, i) => `https://cdn.example.com/${"a".repeat(1000)}/${i.toString()}.jpg`);
    const res = await request(app).post("/api/v1/generate-image-variants").set(BYPASS).set(BEARER).set(JSON_TYPE).send({ pageId: "x", urls });
    expect(res.status).toBe(204);
  });

  it("caps live scores at 128 KB and the media key lists at 256 KB (the per-route ceilings)", async () => {
    const scores = (bytes: number) => ({ pageId: "x", points: { red: 1 }, pad: "a".repeat(bytes) });
    expect((await request(app).post("/api/v1/live-scores").set(BYPASS).set(BEARER).set(JSON_TYPE).send(scores(100 * 1024))).status).toBe(204);
    expect((await request(app).post("/api/v1/live-scores").set(BYPASS).set(BEARER).set(JSON_TYPE).send(scores(129 * 1024))).status).toBe(413);
    expect((await request(app).post("/api/v1/delete-media").set(BYPASS).set(BEARER).set(JSON_TYPE).send(big(200 * 1024))).status).toBe(204);
    expect((await request(app).post("/api/v1/delete-media").set(BYPASS).set(BEARER).set(JSON_TYPE).send(big(257 * 1024))).status).toBe(413);
    // The ordinary 64 KB ceiling does not apply to either.
    expect((await request(app).post("/api/v1/exports").set(BYPASS).set(BEARER).set(JSON_TYPE).send(big(100 * 1024))).status).toBe(413);
  });

  it("caps the public form submission at the exported server's ceiling", async () => {
    const res = await request(app).post("/api/v1/submit-form").set(BYPASS).set(JSON_TYPE).send(big(70 * 1024));
    expect(res.status).toBe(413);
  });
});
