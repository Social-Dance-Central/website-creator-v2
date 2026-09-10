// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { envMock } = vi.hoisted(() => ({
  envMock: { SUPABASE_SERVICE_ROLE_KEY: "svc" } as Record<string, string | undefined>,
}));

vi.mock("../../config/env.js", () => ({ env: envMock }));

vi.mock("../../middleware/auth.js", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.user = { id: "user-1" };
    next();
  },
  requireAdmin: (_req: any, _res: any, next: any) => next(),
}));
vi.mock("../../middleware/authorize.js", () => ({
  // Page authorization is exercised for real in media-authorization.test.ts and
  // middleware/__tests__/authorize.test.ts; here it is a pass-through so the
  // route bodies can be tested in isolation.
  authorizePage: () => (_q: any, _s: any, n: any) => { n(); },
}));
vi.mock("../../middleware/rate-limit.js", () => ({
  uploadLimiter: (_q: any, _s: any, n: any) => n(),
  formLimiter: (_q: any, _s: any, n: any) => n(),
  exportLimiter: (_q: any, _s: any, n: any) => n(),
  globalLimiter: (_q: any, _s: any, n: any) => n(),
}));

vi.mock("../../../shared/r2-media.js", () => ({
  isR2MediaConfigured: vi.fn(),
  generateMediaUploadUrl: vi.fn(),
  deleteMediaObjects: vi.fn(),
  listKeysByPrefix: vi.fn(),
  migrateUrlsToR2: vi.fn(),
  mediaKeyFromPublicUrl: vi.fn(),
}));

import express from "express";
import request from "supertest";
import { mediaRoutes } from "../media.js";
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
  envMock.SUPABASE_SERVICE_ROLE_KEY = "svc";
});

describe("POST /upload-url", () => {
  it("400s on an invalid contentType", async () => {
    const res = await request(makeApp())
      .post("/api/v1/upload-url")
      .send({ pageId: VALID_UUID, filename: "a.jpg", contentType: "text/plain" });

    expect(res.status).toBe(400);
  });

  it("400s when pageId is missing", async () => {
    const res = await request(makeApp())
      .post("/api/v1/upload-url")
      .send({ filename: "a.jpg", contentType: "image/jpeg" });

    expect(res.status).toBe(400);
  });

  it("ignores a caller-supplied path and derives the key prefix from pageId", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(generateMediaUploadUrl).mockResolvedValue({
      uploadUrl: "u",
      publicUrl: "p",
      key: "k",
    });
    const res = await request(makeApp())
      .post("/api/v1/upload-url")
      // `path` used to let any authenticated caller mint a presigned PUT
      // anywhere in the shared bucket. It is no longer part of the contract.
      .send({
        pageId: VALID_UUID,
        path: "pages/victim-page",
        filename: "a.jpg",
        contentType: "image/jpeg",
      });

    expect(res.status).toBe(200);
    expect(vi.mocked(generateMediaUploadUrl)).toHaveBeenCalledWith(
      `pages/${VALID_UUID}/media/`,
      "a.jpg",
      "image/jpeg",
    );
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
      .send({ keys: ["a", "b", "c"] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ deleted: 3 });
  });

  it("200s with configured:false when not configured", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(false);
    const res = await request(makeApp())
      .post("/api/v1/delete-media")
      .send({ keys: ["a"] });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ configured: false });
  });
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
    // The prefix comes from the shared key layout, never a hand-written literal.
    expect(vi.mocked(listKeysByPrefix)).toHaveBeenCalledWith(`pages/${VALID_UUID}/`);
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
      .send({ keys: ["k1"] });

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
