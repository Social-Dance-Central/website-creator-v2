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

vi.mock("../../middleware/authorize.js", () => ({
  // Page authorization is exercised for real in media-authorization.test.ts;
  // here it is a pass-through so the route body can be tested in isolation.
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

// The route enqueues via the shared web job-queue service; mock it so we can
// assert the enqueue call. isQueueConfigured mirrors the real DATABASE_URL gate.
const { enqueueMock } = vi.hoisted(() => ({
  enqueueMock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../services/job-queue.js", () => ({
  enqueue: enqueueMock,
  isQueueConfigured: () => !!process.env.DATABASE_URL,
}));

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
      .send({ pageId: VALID_UUID, url: `https://cdn.example.com/pages/${VALID_UUID}/vid.mp4` });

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
      .send({ pageId: VALID_UUID, url: "https://proj.supabase.co/storage/v1/object/public/media/v.mp4" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enqueued: false, reason: "not-an-r2-object" });
  });
});

describe("POST /transcode-video: DATABASE_URL missing", () => {
  it("200s with enqueued:false and reason queue-unavailable", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockReturnValue(`pages/${VALID_UUID}/vid.mp4`);
    envMock.DATABASE_URL = undefined;
    // Override process.env so the route picks it up (the route reads process.env.DATABASE_URL)
    const saved = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ pageId: VALID_UUID, url: `https://cdn.example.com/pages/${VALID_UUID}/vid.mp4` });

    process.env.DATABASE_URL = saved;

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enqueued: false, reason: "queue-unavailable" });
  });
});

describe("POST /transcode-video: successful enqueue", () => {
  it("200s with enqueued:true when the job enqueues successfully", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockReturnValue(`pages/${VALID_UUID}/vid.mp4`);
    process.env.DATABASE_URL = "postgres://localhost/test";

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ pageId: VALID_UUID, url: `https://cdn.example.com/pages/${VALID_UUID}/vid.mp4` });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enqueued: true });

    expect(enqueueMock).toHaveBeenCalledWith(
      "transcode-video",
      { key: `pages/${VALID_UUID}/vid.mp4` },
      expect.objectContaining({ retryLimit: 3, retryDelay: 60 }),
    );
  });
});

describe("POST /transcode-video: enqueue throws", () => {
  it("500s when the enqueue fails", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockReturnValue(`pages/${VALID_UUID}/vid.mp4`);
    process.env.DATABASE_URL = "postgres://localhost/test";
    enqueueMock.mockRejectedValueOnce(new Error("DB connection refused"));

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ pageId: VALID_UUID, url: `https://cdn.example.com/pages/${VALID_UUID}/vid.mp4` });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to enqueue transcode" });
  });
});

describe("POST /transcode-video: validation", () => {
  it("400s when url field is missing", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(400);
  });

  it("400s when url is not a valid URL", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ pageId: VALID_UUID, url: "not-a-url" });

    expect(res.status).toBe(400);
  });

  it("400s when pageId is missing", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ url: "https://cdn.example.com/pages/x/vid.mp4" });

    expect(res.status).toBe(400);
  });
});

// The transcode job re-encodes the object IN PLACE, so a key outside the
// authorized page (or one that is not a video at all) would be a destructive
// cross-tenant overwrite.
describe("POST /transcode-video: key ownership and shape", () => {
  const OTHER_PAGE = "99999999-9999-4999-8999-999999999999";

  it("403s when the resolved key belongs to another page", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockReturnValue(`pages/${OTHER_PAGE}/victim.mp4`);
    process.env.DATABASE_URL = "postgres://localhost/test";

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ pageId: VALID_UUID, url: `https://cdn.example.com/pages/${OTHER_PAGE}/victim.mp4` });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Access denied" });
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it("403s on a traversal key that merely starts with the page prefix", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockReturnValue(`pages/${VALID_UUID}/../${OTHER_PAGE}/victim.mp4`);

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ pageId: VALID_UUID, url: "https://cdn.example.com/x.mp4" });

    expect(res.status).toBe(403);
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it("400s when the key is owned but is not a video", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockReturnValue(`pages/${VALID_UUID}/media/logo.png`);
    process.env.DATABASE_URL = "postgres://localhost/test";

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ pageId: VALID_UUID, url: `https://cdn.example.com/pages/${VALID_UUID}/media/logo.png` });

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: "Not a video object" });
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it("accepts every video extension the worker can handle, ignoring a cache-buster", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    process.env.DATABASE_URL = "postgres://localhost/test";

    for (const ext of ["mp4", "mov", "m4v", "webm", "avi", "mkv"]) {
      enqueueMock.mockClear();
      vi.mocked(mediaKeyFromPublicUrl).mockReturnValue(`pages/${VALID_UUID}/media/clip.${ext}?v=2`);

      const res = await request(makeApp())
        .post("/api/v1/transcode-video")
        .send({ pageId: VALID_UUID, url: `https://cdn.example.com/clip.${ext}?v=2` });

      expect(res.status).toBe(200);
      expect(enqueueMock).toHaveBeenCalledWith(
        "transcode-video",
        { key: `pages/${VALID_UUID}/media/clip.${ext}` },
        expect.objectContaining({ retryLimit: 3, retryDelay: 60 }),
      );
    }
  });
});

// ── POST /generate-image-variants ────────────────────────────────────────────

describe("POST /generate-image-variants: key ownership", () => {
  const OTHER_PAGE = "99999999-9999-4999-8999-999999999999";

  it("drops keys outside the authorized page's prefix", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    process.env.DATABASE_URL = "postgres://localhost/test";
    vi.mocked(mediaKeyFromPublicUrl).mockImplementation((url: string) =>
      url.includes("mine") ? `pages/${VALID_UUID}/media/mine.jpg` : `pages/${OTHER_PAGE}/media/theirs.jpg`,
    );

    const res = await request(makeApp())
      .post("/api/v1/generate-image-variants")
      .send({
        pageId: VALID_UUID,
        urls: ["https://cdn.example.com/mine.jpg", "https://cdn.example.com/theirs.jpg"],
      });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enqueued: 1 });
    expect(enqueueMock).toHaveBeenCalledOnce();
    expect(enqueueMock).toHaveBeenCalledWith(
      "generate-image-variants",
      { key: `pages/${VALID_UUID}/media/mine.jpg` },
      expect.objectContaining({ retryLimit: 3 }),
    );
  });

  it("400s without a pageId", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);

    const res = await request(makeApp())
      .post("/api/v1/generate-image-variants")
      .send({ urls: ["https://cdn.example.com/mine.jpg"] });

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
