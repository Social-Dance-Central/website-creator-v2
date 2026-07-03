// @vitest-environment node
/**
 * Extension tests for server/web/routes/media.ts covering the /transcode-video
 * endpoint and the shortHash / deriveMigrationFilename helpers (exercised
 * indirectly through /migrate-media-to-r2), which were added by the
 * external-media migration and are not covered by media.test.ts.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const { envMock } = vi.hoisted(() => ({
  envMock: {
    SUPABASE_SERVICE_ROLE_KEY: "svc",
    DATABASE_URL: "postgres://localhost/test",
  } as Record<string, string | undefined>,
}));

vi.mock("../../config/env.js", () => ({ env: envMock }));

vi.mock("../../middleware/auth.js", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.user = { id: "user-1" };
    next();
  },
  requireAdmin: (_req: any, _res: any, next: any) => next(),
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

// pg-boss mock — must be a class because the route does `new PgBoss()`
const { pgBossSendMock, pgBossStartMock, pgBossStopMock, pgBossCreateQueueMock } =
  vi.hoisted(() => ({
    pgBossSendMock: vi.fn().mockResolvedValue(undefined),
    pgBossStartMock: vi.fn().mockResolvedValue(undefined),
    pgBossStopMock: vi.fn().mockResolvedValue(undefined),
    pgBossCreateQueueMock: vi.fn().mockResolvedValue(undefined),
  }));

vi.mock("pg-boss", () => {
  class PgBossMock {
    start = pgBossStartMock;
    stop = pgBossStopMock;
    createQueue = pgBossCreateQueueMock;
    send = pgBossSendMock;
  }
  return { default: PgBossMock };
});

import express from "express";
import request from "supertest";
import { mediaRoutes } from "../media.js";
import {
  isR2MediaConfigured,
  migrateUrlsToR2,
  mediaKeyFromPublicUrl,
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
  envMock.DATABASE_URL = "postgres://localhost/test";
});

// ── POST /transcode-video ─────────────────────────────────────────────────────

describe("POST /transcode-video: R2 not configured", () => {
  it("200s with enqueued:false and reason r2-not-configured", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(false);

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ url: "https://cdn.example.com/pages/pg-1/vid.mp4" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enqueued: false, reason: "r2-not-configured" });
  });
});

describe("POST /transcode-video: non-R2 URL (Supabase fallback)", () => {
  it("200s with enqueued:false and reason not-an-r2-object when key is null", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockReturnValue(null);

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ url: "https://proj.supabase.co/storage/v1/object/public/media/v.mp4" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enqueued: false, reason: "not-an-r2-object" });
  });
});

describe("POST /transcode-video: DATABASE_URL missing", () => {
  it("200s with enqueued:false and reason queue-unavailable", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockReturnValue("pages/pg-1/vid.mp4");
    envMock.DATABASE_URL = undefined;
    // Override process.env so the route picks it up (the route reads process.env.DATABASE_URL)
    const saved = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ url: "https://cdn.example.com/pages/pg-1/vid.mp4" });

    process.env.DATABASE_URL = saved;

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enqueued: false, reason: "queue-unavailable" });
  });
});

describe("POST /transcode-video: successful enqueue", () => {
  it("200s with enqueued:true when pg-boss sends successfully", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockReturnValue("pages/pg-1/vid.mp4");
    process.env.DATABASE_URL = "postgres://localhost/test";

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ url: "https://cdn.example.com/pages/pg-1/vid.mp4" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enqueued: true });

    expect(pgBossStartMock).toHaveBeenCalledOnce();
    expect(pgBossCreateQueueMock).toHaveBeenCalledWith("transcode-video");
    expect(pgBossSendMock).toHaveBeenCalledWith(
      "transcode-video",
      { key: "pages/pg-1/vid.mp4" },
      expect.objectContaining({ retryLimit: 3, retryDelay: 60 }),
    );
    expect(pgBossStopMock).toHaveBeenCalledOnce();
  });
});

describe("POST /transcode-video: pg-boss throws", () => {
  it("500s when pg-boss start throws", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockReturnValue("pages/pg-1/vid.mp4");
    process.env.DATABASE_URL = "postgres://localhost/test";
    pgBossStartMock.mockRejectedValueOnce(new Error("DB connection refused"));

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ url: "https://cdn.example.com/pages/pg-1/vid.mp4" });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to enqueue transcode" });
  });
});

describe("POST /transcode-video: validation", () => {
  it("400s when url field is missing", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({});

    expect(res.status).toBe(400);
  });

  it("400s when url is not a valid URL", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ url: "not-a-url" });

    expect(res.status).toBe(400);
  });
});

// ── deriveMigrationFilename (via /migrate-media-to-r2) ───────────────────────
// The route builds filenames internally from the incoming URLs before calling
// migrateUrlsToR2. We verify the hash-prefix logic by checking what gets
// passed to the mock.

describe("POST /migrate-media-to-r2: filename derivation", () => {
  it("passes hash-prefixed basename to migrateUrlsToR2", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(migrateUrlsToR2).mockResolvedValue({ urlMapping: {}, errors: [] });

    await request(makeApp())
      .post("/api/v1/migrate-media-to-r2")
      .send({
        pageId: VALID_UUID,
        urls: ["https://old.example.com/photos/dance.jpg"],
      });

    expect(vi.mocked(migrateUrlsToR2)).toHaveBeenCalledOnce();
    const [, items] = vi.mocked(migrateUrlsToR2).mock.calls[0] as [
      string,
      { originalUrl: string; filename: string }[],
    ];
    const item = items[0];
    expect(item?.originalUrl).toBe("https://old.example.com/photos/dance.jpg");
    // filename must end with the basename ("dance.jpg") and start with an 8-char hex hash
    expect(item?.filename).toMatch(/^[0-9a-f]{8}-dance\.jpg$/);
  });

  it("uses a generic 'file' basename when the URL has no path segment", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(migrateUrlsToR2).mockResolvedValue({ urlMapping: {}, errors: [] });

    await request(makeApp())
      .post("/api/v1/migrate-media-to-r2")
      .send({
        pageId: VALID_UUID,
        urls: ["https://old.example.com/"],
      });

    const [, items] = vi.mocked(migrateUrlsToR2).mock.calls[0] as [
      string,
      { originalUrl: string; filename: string }[],
    ];
    expect(items[0]?.filename).toMatch(/^[0-9a-f]{8}-file$/);
  });

  it("400s when the urls array contains a non-URL string", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);

    const res = await request(makeApp())
      .post("/api/v1/migrate-media-to-r2")
      .send({ pageId: VALID_UUID, urls: ["not-a-url"] });

    expect(res.status).toBe(400);
  });

  it("400s when the urls array exceeds 200 items", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);

    const urls = Array.from(
      { length: 201 },
      (_, i) => `https://example.com/img${String(i)}.jpg`,
    );
    const res = await request(makeApp())
      .post("/api/v1/migrate-media-to-r2")
      .send({ pageId: VALID_UUID, urls });

    expect(res.status).toBe(400);
  });
});
