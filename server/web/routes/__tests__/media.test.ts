// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { envMock } = vi.hoisted(() => ({
  envMock: { SUPABASE_SERVICE_ROLE_KEY: "svc" } as Record<string, string | undefined>,
}));

const { canEditMock } = vi.hoisted(() => ({ canEditMock: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc: () => ({ abortSignal: canEditMock }) }) }));
vi.mock("../../config/env.js", () => ({ env: envMock }));

vi.mock("../../middleware/auth.js", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.headers.authorization = "Bearer test";
    req.user = { id: "user-1" };
    next();
  },
  requireAdmin: (_req: any, _res: any, next: any) => next(),
}));
vi.mock("../../middleware/rate-limit.js", () => ({
  uploadLimiter: (_q: any, _s: any, n: any) => n(),
  deleteMediaLimiter: vi.fn((_q: any, _s: any, n: any) => n()),
  cleanupPageMediaLimiter: vi.fn((_q: any, _s: any, n: any) => n()),
  formLimiter: (_q: any, _s: any, n: any) => n(),
  exportLimiter: (_q: any, _s: any, n: any) => n(),
  globalLimiter: (_q: any, _s: any, n: any) => n(),
}));

// NOTE: this factory must stub EVERY r2-media export that media.ts imports —
// vitest throws "No <name> export is defined on the mock" the moment the route
// touches an un-stubbed one. `mediaKeyFromPublicUrl` / `mediaPublicUrlForKey` /
// `putMediaObject` are reached by the migrate route's variant-enqueue path
// (keyFromUrl → mediaKeyFromPublicUrl) and the /upload-svg handler; leaving them
// out made the migrate happy-path tests 500 instead of 200. Default vi.fn()
// returns undefined, so keyFromUrl() yields null and the variant enqueue is
// simply skipped — exactly what these response-shape tests want.
vi.mock("../../../shared/r2-media.js", () => ({
  isR2MediaConfigured: vi.fn(),
  generateMediaUploadUrl: vi.fn(),
  deleteMediaObjects: vi.fn(),
  listKeysByPrefix: vi.fn(),
  migrateUrlsToR2: vi.fn(),
  mediaKeyFromPublicUrl: vi.fn(),
  mediaPublicUrlForKey: vi.fn(),
  putMediaObject: vi.fn(),
}));

import express from "express";
import request from "supertest";
import { mediaRoutes } from "../media.js";
import { cleanupPageMediaLimiter, deleteMediaLimiter } from "../../middleware/rate-limit.js";
import {
  isR2MediaConfigured,
  generateMediaUploadUrl,
  deleteMediaObjects,
  listKeysByPrefix,
  migrateUrlsToR2,
} from "../../../shared/r2-media.js";

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/v1", mediaRoutes);
  return app;
}

const VALID_UUID = "123e4567-e89b-12d3-a456-426614174000";

beforeEach(() => {
  vi.clearAllMocks();
  canEditMock.mockResolvedValue({ data: true, error: null });
  envMock.VITE_SUPABASE_URL = "https://example.test";
  envMock.VITE_SUPABASE_PUBLISHABLE_KEY = "test";
  envMock.SUPABASE_SERVICE_ROLE_KEY = "svc";
});

describe("POST /upload-url", () => {
  it("400s on an invalid contentType", async () => {
    const res = await request(makeApp())
      .post("/api/v1/upload-url")
      .send({ pageId: VALID_UUID, filename: "a.jpg", contentType: "application/javascript" });

    expect(res.status).toBe(400);
  });

  it("400s on image/svg+xml (SVG must go through the sanitized /upload-svg path, not presign)", async () => {
    const res = await request(makeApp())
      .post("/api/v1/upload-url")
      .send({ pageId: VALID_UUID, filename: "a.svg", contentType: "image/svg+xml" });

    expect(res.status).toBe(400);
  });

  it("200s with configured:false when R2 is not configured", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(false);
    const res = await request(makeApp())
      .post("/api/v1/upload-url")
      .send({ pageId: VALID_UUID, filename: "a.jpg", contentType: "image/jpeg" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ configured: false });
  });

  it("200s with the upload url payload when configured", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(generateMediaUploadUrl).mockResolvedValue({
      uploadUrl: "u",
      publicUrl: "p",
      key: "k",
    });
    const res = await request(makeApp())
      .post("/api/v1/upload-url")
      .send({ pageId: VALID_UUID, filename: "a.jpg", contentType: "image/jpeg" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ configured: true, uploadUrl: "u", publicUrl: "p", key: "k" });
  });

  it("500s when generateMediaUploadUrl rejects", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(generateMediaUploadUrl).mockRejectedValue(new Error("boom"));
    const res = await request(makeApp())
      .post("/api/v1/upload-url")
      .send({ pageId: VALID_UUID, filename: "a.jpg", contentType: "image/jpeg" });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to create upload URL" });
  });
});

describe("POST /delete-media", () => {
  it("200s with deleted count when configured", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(deleteMediaObjects).mockResolvedValue(3 as never);
    const res = await request(makeApp())
      .post("/api/v1/delete-media")
      .send({ pageId: VALID_UUID, keys: ["a", "b", "c"].map(k => `pages/${VALID_UUID}/${k}`) });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: 3 });
    expect(deleteMediaLimiter).toHaveBeenCalledTimes(1);
  });

  it("200s with configured:false when not configured", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(false);
    const res = await request(makeApp())
      .post("/api/v1/delete-media")
      .send({ pageId: VALID_UUID, keys: [`pages/${VALID_UUID}/a`] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ configured: false });
  });

  it("400s when more than 200 keys are submitted in one request", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    const keys = Array.from({ length: 201 }, (_, i) => `pages/p/media/${String(i)}.jpg`);
    const res = await request(makeApp())
      .post("/api/v1/delete-media")
      .send({ keys });

    expect(res.status).toBe(400);
    expect(deleteMediaObjects).not.toHaveBeenCalled();
  });

  it.each([[[]], [["/etc/passwd"]], [["../x.jpg"]], [["a b.jpg"]], [[""]]])(
    "400s on malformed keys %j",
    async (keys) => {
      vi.mocked(isR2MediaConfigured).mockReturnValue(true);
      const res = await request(makeApp())
        .post("/api/v1/delete-media")
        .send({ keys });

      expect(res.status).toBe(400);
      expect(deleteMediaObjects).not.toHaveBeenCalled();
    },
  );
});

describe("POST /cleanup-page-media", () => {
  it("400s when pageId is not a uuid", async () => {
    const res = await request(makeApp())
      .post("/api/v1/cleanup-page-media")
      .send({ pageId: "not-a-uuid" });

    expect(res.status).toBe(400);
  });

  it("200s with success message when not configured", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(false);
    const res = await request(makeApp())
      .post("/api/v1/cleanup-page-media")
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, message: "R2 not configured" });
  });

  it("200s with deleted count when configured", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(listKeysByPrefix).mockResolvedValue(["k1"]);
    vi.mocked(deleteMediaObjects).mockResolvedValue(1 as never);
    const res = await request(makeApp())
      .post("/api/v1/cleanup-page-media")
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, deleted: 1 });
    expect(cleanupPageMediaLimiter).toHaveBeenCalledTimes(1);
    expect(deleteMediaLimiter).not.toHaveBeenCalled();
  });

  // SEC-PUB-9: the bulk delete has its own per-route budget, checked before the body is parsed.
  it("429s without deleting when the cleanup limiter refuses", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(cleanupPageMediaLimiter).mockImplementationOnce((_q: any, res: any) => {
      res.status(429).json({ error: "Media cleanup rate limit exceeded" });
    });
    const res = await request(makeApp())
      .post("/api/v1/cleanup-page-media")
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(429);
    expect(listKeysByPrefix).not.toHaveBeenCalled();
    expect(deleteMediaObjects).not.toHaveBeenCalled();
  });
});

describe("POST /migrate-media-to-r2", () => {
  it("200s with configured:false when not configured", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(false);
    const res = await request(makeApp())
      .post("/api/v1/migrate-media-to-r2")
      .send({ pageId: VALID_UUID, urls: ["https://x.com/a.jpg"] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ configured: false });
  });

  it("200s with the migration result when configured", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(migrateUrlsToR2).mockResolvedValue({ urlMapping: { a: "b" }, errors: [] });
    const res = await request(makeApp())
      .post("/api/v1/migrate-media-to-r2")
      .send({ pageId: VALID_UUID, urls: ["https://x.com/a.jpg"] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      configured: true,
      urlMapping: { a: "b" },
      errors: [],
      migrated: 1,
    });
  });

  it("400s when pageId is not a uuid", async () => {
    const res = await request(makeApp())
      .post("/api/v1/migrate-media-to-r2")
      .send({ pageId: "not-a-uuid", urls: ["https://x.com/a.jpg"] });

    expect(res.status).toBe(400);
  });

  it("400s when urls array is missing", async () => {
    const res = await request(makeApp())
      .post("/api/v1/migrate-media-to-r2")
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(400);
  });

  it("500s when migrateUrlsToR2 throws", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(migrateUrlsToR2).mockRejectedValue(new Error("R2 exploded"));
    const res = await request(makeApp())
      .post("/api/v1/migrate-media-to-r2")
      .send({ pageId: VALID_UUID, urls: ["https://x.com/a.jpg"] });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Migration failed" });
  });

  it("200s and reports partial errors in the response body", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(migrateUrlsToR2).mockResolvedValue({
      urlMapping: { "https://x.com/a.jpg": "r2://a.jpg" },
      errors: ["https://x.com/b.jpg: AccessDenied"],
    });
    const res = await request(makeApp())
      .post("/api/v1/migrate-media-to-r2")
      .send({ pageId: VALID_UUID, urls: ["https://x.com/a.jpg", "https://x.com/b.jpg"] });

    expect(res.status).toBe(200);
    expect(res.body.errors).toHaveLength(1);
    expect(res.body.migrated).toBe(1);
  });
});

describe("POST /delete-media: error paths", () => {
  it("500s when deleteMediaObjects throws", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(deleteMediaObjects).mockRejectedValue(new Error("S3 error"));
    const res = await request(makeApp())
      .post("/api/v1/delete-media")
      .send({ pageId: VALID_UUID, keys: [`pages/${VALID_UUID}/k1`] });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to delete media" });
  });
});

describe("POST /cleanup-page-media: error paths", () => {
  it("500s when deleteMediaObjects throws", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(listKeysByPrefix).mockResolvedValue(["k1"]);
    vi.mocked(deleteMediaObjects).mockRejectedValue(new Error("boom"));
    const res = await request(makeApp())
      .post("/api/v1/cleanup-page-media")
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to clean up page media" });
  });
});
