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
  deleteMediaLimiter: (_q: any, _s: any, n: any) => n(),
  cleanupPageMediaLimiter: (_q: any, _s: any, n: any) => n(),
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
const { enqueueMock, enqueueManyMock } = vi.hoisted(() => ({
  enqueueMock: vi.fn().mockResolvedValue(undefined),
  enqueueManyMock: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../services/job-queue.js", () => ({
  enqueue: enqueueMock,
  enqueueMany: enqueueManyMock,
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
  canEditMock.mockResolvedValue({ data: true, error: null });
  envMock.VITE_SUPABASE_URL = "https://example.test";
  envMock.VITE_SUPABASE_PUBLISHABLE_KEY = "test";
  envMock.SUPABASE_SERVICE_ROLE_KEY = "svc";
  envMock.DATABASE_URL = "postgres://localhost/test";
});

// ── POST /transcode-video ─────────────────────────────────────────────────────

describe("POST /transcode-video: R2 not configured", () => {
  it("200s with enqueued:false and reason r2-not-configured", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(false);

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ pageId: VALID_UUID, url: "https://cdn.example.com/pages/123e4567-e89b-12d3-a456-426614174000/vid.mp4" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enqueued: false, reason: "r2-not-configured" });
  });
});

describe("POST /transcode-video: non-R2 URL (Supabase fallback)", () => {
  it("404s without enqueueing when the URL is outside page storage", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockReturnValue(null);

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ pageId: VALID_UUID, url: "https://proj.supabase.co/storage/v1/object/public/media/v.mp4" });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Media not found" });
  });
});

describe("POST /transcode-video: DATABASE_URL missing", () => {
  it("200s with enqueued:false and reason queue-unavailable", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockReturnValue("pages/123e4567-e89b-12d3-a456-426614174000/vid.mp4");
    envMock.DATABASE_URL = undefined;
    // Override process.env so the route picks it up (the route reads process.env.DATABASE_URL)
    const saved = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ pageId: VALID_UUID, url: "https://cdn.example.com/pages/123e4567-e89b-12d3-a456-426614174000/vid.mp4" });

    process.env.DATABASE_URL = saved;

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enqueued: false, reason: "queue-unavailable" });
  });
});

describe("POST /transcode-video: successful enqueue", () => {
  it("200s with enqueued:true when the job enqueues successfully", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockReturnValue("pages/123e4567-e89b-12d3-a456-426614174000/vid.mp4");
    process.env.DATABASE_URL = "postgres://localhost/test";

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ pageId: VALID_UUID, url: "https://cdn.example.com/pages/123e4567-e89b-12d3-a456-426614174000/vid.mp4" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enqueued: true });

    expect(enqueueMock).toHaveBeenCalledWith(
      "transcode-video",
      { key: "pages/123e4567-e89b-12d3-a456-426614174000/vid.mp4", pageId: VALID_UUID, userId: "user-1" },
    );
  });
});

describe("POST /transcode-video: enqueue throws", () => {
  it("500s when the enqueue fails", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockReturnValue("pages/123e4567-e89b-12d3-a456-426614174000/vid.mp4");
    process.env.DATABASE_URL = "postgres://localhost/test";
    enqueueMock.mockRejectedValueOnce(new Error("DB connection refused"));

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ pageId: VALID_UUID, url: "https://cdn.example.com/pages/123e4567-e89b-12d3-a456-426614174000/vid.mp4" });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to enqueue transcode" });
  });
});

describe("POST /transcode-video: object-kind guard", () => {
  // The job re-encodes the object IN PLACE, so a key the caller owns but that
  // is not a video (an image, a PDF, an exported bundle) must never reach it.
  it.each(["logo.png", "brochure.pdf", "site.json", "clip.mp4.txt"])(
    "400s without enqueueing for a non-video key (%s)",
    async (name) => {
      vi.mocked(isR2MediaConfigured).mockReturnValue(true);
      vi.mocked(mediaKeyFromPublicUrl).mockReturnValue(`pages/${VALID_UUID}/media/${name}`);
      process.env.DATABASE_URL = "postgres://localhost/test";

      const res = await request(makeApp())
        .post("/api/v1/transcode-video")
        .send({ pageId: VALID_UUID, url: `https://cdn.example.com/pages/${VALID_UUID}/media/${name}` });

      expect(res.status).toBe(400);
      expect(res.body).toEqual({ error: "Not a video object" });
      expect(enqueueMock).not.toHaveBeenCalled();
    },
  );

  it.each(["clip.mp4", "clip.MOV", "clip.webm", "clip.m4v", "clip.mkv", "clip.avi"])(
    "enqueues for a video key (%s)",
    async (name) => {
      vi.mocked(isR2MediaConfigured).mockReturnValue(true);
      vi.mocked(mediaKeyFromPublicUrl).mockReturnValue(`pages/${VALID_UUID}/media/${name}`);
      process.env.DATABASE_URL = "postgres://localhost/test";

      const res = await request(makeApp())
        .post("/api/v1/transcode-video")
        .send({ pageId: VALID_UUID, url: `https://cdn.example.com/pages/${VALID_UUID}/media/${name}` });

      expect(res.status).toBe(200);
      expect(res.body).toEqual({ enqueued: true });
    },
  );

  it("resolves a cache-busted URL to the stored key before checking it", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockReturnValue(`pages/${VALID_UUID}/media/clip.mp4?v=2`);
    process.env.DATABASE_URL = "postgres://localhost/test";

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ pageId: VALID_UUID, url: `https://cdn.example.com/pages/${VALID_UUID}/media/clip.mp4?v=2` });

    expect(res.status).toBe(200);
    expect(enqueueMock).toHaveBeenCalledWith(
      "transcode-video",
      { key: `pages/${VALID_UUID}/media/clip.mp4`, pageId: VALID_UUID, userId: "user-1" },
    );
  });

  it("404s without enqueueing for a video owned by another page", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockReturnValue("pages/00000000-0000-4000-8000-000000000000/media/clip.mp4");
    process.env.DATABASE_URL = "postgres://localhost/test";

    const res = await request(makeApp())
      .post("/api/v1/transcode-video")
      .send({ pageId: VALID_UUID, url: "https://cdn.example.com/pages/00000000-0000-4000-8000-000000000000/media/clip.mp4" });

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Media not found" });
    expect(enqueueMock).not.toHaveBeenCalled();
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
      .send({ pageId: VALID_UUID, url: "not-a-url" });

    expect(res.status).toBe(400);
  });
});

// ── POST /generate-image-variants ────────────────────────────────────────────
// M1 perf fix: all resolved keys must be enqueued via a single enqueueMany()
// call (one pg-boss round-trip), not one enqueue() call per key.

describe("POST /generate-image-variants: batched enqueue", () => {
  it("enqueues all resolved keys in a single enqueueMany() call, not one enqueue() per key", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockImplementation(
      (url: string) => new URL(url).pathname.slice(1),
    );
    process.env.DATABASE_URL = "postgres://localhost/test";

    const urls = [
      `https://cdn.example.com/pages/${VALID_UUID}/media/a.jpg`,
      `https://cdn.example.com/pages/${VALID_UUID}/media/b.png`,
    ];

    const res = await request(makeApp())
      .post("/api/v1/generate-image-variants")
      .send({ pageId: VALID_UUID, urls });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enqueued: 2 });

    expect(enqueueMock).not.toHaveBeenCalled();
    expect(enqueueManyMock).toHaveBeenCalledTimes(1);
    expect(enqueueManyMock).toHaveBeenCalledWith(
      "generate-image-variants",
      [
        { key: `pages/${VALID_UUID}/media/a.jpg`, pageId: VALID_UUID, userId: "user-1" },
        { key: `pages/${VALID_UUID}/media/b.png`, pageId: VALID_UUID, userId: "user-1" },
      ],
    );
  });

  it("500s when the batched enqueue fails", async () => {
    vi.mocked(isR2MediaConfigured).mockReturnValue(true);
    vi.mocked(mediaKeyFromPublicUrl).mockImplementation(
      (url: string) => new URL(url).pathname.slice(1),
    );
    process.env.DATABASE_URL = "postgres://localhost/test";
    enqueueManyMock.mockRejectedValueOnce(new Error("DB connection refused"));

    const res = await request(makeApp())
      .post("/api/v1/generate-image-variants")
      .send({ pageId: VALID_UUID, urls: [`https://cdn.example.com/pages/${VALID_UUID}/media/a.jpg`] });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to enqueue image variants" });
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
