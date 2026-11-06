// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeSupabaseClient } from "../../../test/supabase-mock.js";

const { envMock } = vi.hoisted(() => ({
  envMock: {
    VITE_SUPABASE_URL: "https://x.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "anon",
    SUPABASE_SERVICE_ROLE_KEY: "svc",
  } as Record<string, string | undefined>,
}));
const { createClientMock, putSpy, r2Configured } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  putSpy: vi.fn(),
  r2Configured: { value: true },
}));

vi.mock("../../config/env.js", () => ({ env: envMock }));
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));
vi.mock("../../middleware/auth.js", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.user = { id: "user-1" };
    next();
  },
}));
vi.mock("../../middleware/rate-limit.js", () => ({
  liveScoresLimiter: (_req: any, _res: any, next: any) => next(),
}));
vi.mock("../../../shared/r2-media.js", () => ({
  isR2MediaConfigured: () => r2Configured.value,
  putMediaObject: putSpy,
}));

import express from "express";
import request from "supertest";
import { liveScoresRoutes } from "../live-scores.js";
import { resetSupabaseClients } from "../../services/supabase.js";

/** No app-level parser: the route mounts its own `jsonBody(LIVE_SCORES_BODY_LIMIT)`, as createApp() does. */
function makeApp() {
  const app = express();
  app.use("/api/v1", liveScoresRoutes);
  return app;
}

const PAGE = "123e4567-e89b-12d3-a456-426614174000";
const BEARER = "Bearer caller-token";

/** `authorizeOwnership` calls `.rpc(...).abortSignal(...)`. */
function canEdit(allowed: boolean) {
  const client = makeSupabaseClient();
  client.rpc.mockReturnValue({ abortSignal: vi.fn().mockResolvedValue({ data: allowed, error: null }) });
  createClientMock.mockReturnValue(client);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetSupabaseClients();
  r2Configured.value = true;
  putSpy.mockResolvedValue(undefined);
});

describe("POST /live-scores", () => {
  it("writes the points to the page's live scores object with a short cache", async () => {
    canEdit(true);
    const res = await request(makeApp())
      .post("/api/v1/live-scores")
      .set("Authorization", BEARER)
      .send({ pageId: PAGE, points: { red: 12, blue: 7.5 } });

    expect(res.status).toBe(200);
    expect(putSpy).toHaveBeenCalledTimes(1);
    const [key, body, type, cacheControl] = putSpy.mock.calls[0] as [string, Buffer, string, string];
    expect(key).toBe(`pages/${PAGE}/live/scores.json`);
    expect(type).toBe("application/json");
    expect(cacheControl).toBe("public, max-age=10");
    const json = JSON.parse(body.toString()) as { v: number; updatedAt: string; points: Record<string, number> };
    expect(json).toEqual({ v: 1, updatedAt: res.body.updatedAt, points: { red: 12, blue: 7.5 } });
  });

  it("404s when the caller cannot edit the page (IDOR guard)", async () => {
    canEdit(false);
    const res = await request(makeApp())
      .post("/api/v1/live-scores")
      .set("Authorization", BEARER)
      .send({ pageId: PAGE, points: { red: 1 } });
    expect(res.status).toBe(404);
    expect(putSpy).not.toHaveBeenCalled();
  });

  it("400s on non-numeric points", async () => {
    canEdit(true);
    const res = await request(makeApp())
      .post("/api/v1/live-scores")
      .set("Authorization", BEARER)
      .send({ pageId: PAGE, points: { red: "12" } });
    expect(res.status).toBe(400);
    expect(putSpy).not.toHaveBeenCalled();
  });

  describe("bounded validation (SEC-PUB-2)", () => {
    const post = (points: unknown) =>
      request(makeApp()).post("/api/v1/live-scores").set("Authorization", BEARER).send({ pageId: PAGE, points });

    it("accepts exactly 200 valid teams", async () => {
      canEdit(true);
      const points = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`t${String(i)}`, i]));
      const res = await post(points);
      expect(res.status).toBe(200);
      expect(putSpy).toHaveBeenCalledTimes(1);
    });

    it("400s with a small body on 201 teams", async () => {
      canEdit(true);
      const points = Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`t${String(i)}`, i]));
      const res = await post(points);
      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body).length).toBeLessThan(1000);
      expect(putSpy).not.toHaveBeenCalled();
    });

    it("answers 413 to a ~8 MB body at the route's own 128 KB ceiling, before anything is parsed or validated", async () => {
      canEdit(true);
      const points: Record<string, string> = {};
      for (let i = 0; i < 600_000; i++) points[`k${String(i)}`] = "x";
      const res = await post(points);
      expect(res.status).toBe(413);
      expect(res.text.length).toBeLessThan(2000);
      expect(putSpy).not.toHaveBeenCalled();
    }, 30_000);

    it("keeps the error small for the biggest body the ceiling lets through, full of invalid values", async () => {
      canEdit(true);
      // ~120 KB of `"kN":"x"` entries: under 128 KB, so it is parsed, and every value is invalid.
      const points: Record<string, string> = {};
      for (let i = 0; i < 9_000; i++) points[`k${String(i)}`] = "x";
      const res = await post(points);
      expect(res.status).toBe(400);
      // Before the fix: one issue per entry and a multi-MB error response.
      expect(res.text.length).toBeLessThan(1000);
      expect(putSpy).not.toHaveBeenCalled();
    });

    it("keeps the error bounded for an in-range map of invalid entries", async () => {
      canEdit(true);
      const points = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`t${String(i)}`, "bad"]));
      const res = await post(points);
      expect(res.status).toBe(400);
      expect(res.text.length).toBeLessThan(50_000);
    });
  });

  it("503s without media storage and 502s when the write fails", async () => {
    canEdit(true);
    r2Configured.value = false;
    const off = await request(makeApp())
      .post("/api/v1/live-scores")
      .set("Authorization", BEARER)
      .send({ pageId: PAGE, points: { red: 1 } });
    expect(off.status).toBe(503);

    r2Configured.value = true;
    putSpy.mockRejectedValueOnce(new Error("R2 down"));
    const failed = await request(makeApp())
      .post("/api/v1/live-scores")
      .set("Authorization", BEARER)
      .send({ pageId: PAGE, points: { red: 1 } });
    expect(failed.status).toBe(502);
  });
});
