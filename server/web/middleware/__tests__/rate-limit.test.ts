// @vitest-environment node
/**
 * Tests for server/web/middleware/rate-limit.ts
 *
 * express-rate-limit stores rate-limit state in module-level memory stores.
 * We create a fresh express app per test to avoid state leakage between tests.
 * For the "exceed limit" tests we re-import via vi.resetModules + dynamic import
 * so each test gets a fresh rate-limit store.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import request from "supertest";

const { envMock } = vi.hoisted(() => ({
  envMock: {
    CLOUDFLARE_ORIGIN_SECRET: undefined as string | undefined,
    RAILWAY_ENVIRONMENT_ID: undefined as string | undefined,
    GLOBAL_RATE_LIMIT_MAX: undefined as number | undefined,
  },
}));

vi.mock("../../config/env.js", () => ({ env: envMock }));

// ── Helpers ───────────────────────────────────────────────────────────────────

type RateLimitMiddleware = (req: express.Request, res: express.Response, next: express.NextFunction) => void;

interface RateLimitModule {
  globalLimiter: RateLimitMiddleware;
  formLimiter: RateLimitMiddleware;
  exportLimiter: RateLimitMiddleware;
  uploadLimiter: RateLimitMiddleware;
  deleteMediaLimiter: RateLimitMiddleware;
  cleanupPageMediaLimiter: RateLimitMiddleware;
  liveScoresLimiter: RateLimitMiddleware;
}

async function freshModule(): Promise<RateLimitModule> {
  vi.resetModules();
  return import("../rate-limit.js") as Promise<RateLimitModule>;
}

function makeApp(limiter: RateLimitMiddleware, injectUser?: { id: string }) {
  const app = express();
  if (injectUser) {
    app.use((req, _res, next) => {
      (req as express.Request & { user?: { id: string } }).user = injectUser;
      next();
    });
  }
  app.use(limiter);
  app.get("/test", (_req, res) => {
    res.status(200).json({ ok: true });
  });
  return app;
}

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("rate-limit middleware", () => {
  let savedNodeEnv: string | undefined;

  beforeEach(() => {
    savedNodeEnv = process.env.NODE_ENV;
    envMock.RAILWAY_ENVIRONMENT_ID = undefined;
    envMock.CLOUDFLARE_ORIGIN_SECRET = undefined;
  });

  afterEach(() => {
    if (savedNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = savedNodeEnv;
    envMock.RAILWAY_ENVIRONMENT_ID = undefined;
    envMock.CLOUDFLARE_ORIGIN_SECRET = undefined;
  });

  describe("globalLimiter", () => {
    it("passes requests through under the limit and sets RateLimit headers", async () => {
      const { globalLimiter } = await freshModule();
      const app = makeApp(globalLimiter);
      const res = await request(app).get("/test");
      expect(res.status).toBe(200);
      // express-rate-limit standardHeaders:true sets RateLimit-* headers
      expect(res.headers).toHaveProperty("ratelimit-limit");
      expect(res.headers).toHaveProperty("ratelimit-remaining");
    });

    it("keys IPv6 clients by their /64: rotating the low 64 bits gets no fresh budget (SEC-PUB-4)", async () => {
      envMock.RAILWAY_ENVIRONMENT_ID = "environment-id";
      envMock.GLOBAL_RATE_LIMIT_MAX = 3;
      try {
        const { globalLimiter } = await freshModule();
        const app = makeApp(globalLimiter);
        for (let i = 1; i <= 3; i++) {
          const res = await request(app).get("/test").set("x-real-ip", `2001:db8:abcd:12::${String(i)}`);
          expect(res.status).toBe(200);
        }
        expect((await request(app).get("/test").set("x-real-ip", "2001:db8:abcd:12:ffff:1:2:3")).status).toBe(429);
        // Another /64 has its own budget.
        expect((await request(app).get("/test").set("x-real-ip", "2001:db8:abcd:13::1")).status).toBe(200);
      } finally {
        envMock.GLOBAL_RATE_LIMIT_MAX = undefined;
      }
    });
  });

  describe("deleteMediaLimiter", () => {
    it("allows 30 deletions per user then 429s the 31st", async () => {
      const { deleteMediaLimiter } = await freshModule();
      const app = makeApp(deleteMediaLimiter, { id: "admin-1" });
      for (let i = 0; i < 30; i++) {
        const res = await request(app).get("/test");
        expect(res.status).toBe(200);
      }
      const blocked = await request(app).get("/test");
      expect(blocked.status).toBe(429);
      expect(blocked.body).toEqual({ error: "Media deletion rate limit exceeded" });
    });
  });

  describe("cleanupPageMediaLimiter (SEC-PUB-9)", () => {
    it("allows 30 page cleanups per user then 429s the 31st, on its own counter", async () => {
      const { cleanupPageMediaLimiter, deleteMediaLimiter } = await freshModule();
      const app = makeApp(cleanupPageMediaLimiter, { id: "admin-1" });
      for (let i = 0; i < 30; i++) {
        const res = await request(app).get("/test");
        expect(res.status).toBe(200);
      }
      const blocked = await request(app).get("/test");
      expect(blocked.status).toBe(429);
      expect(blocked.body).toEqual({ error: "Media cleanup rate limit exceeded" });
      // The selective-delete budget is untouched by page cleanups.
      expect((await request(makeApp(deleteMediaLimiter, { id: "admin-1" })).get("/test")).status).toBe(200);
    });
  });

  describe("formLimiter", () => {
    it("allows requests under the limit (max=5)", async () => {
      const { formLimiter } = await freshModule();
      const app = makeApp(formLimiter);
      for (let i = 0; i < 5; i++) {
        const res = await request(app).get("/test").set("x-forwarded-for", "10.0.0.1");
        expect(res.status).toBe(200);
      }
    });

    it("returns 429 with JSON error message after exceeding max=5", async () => {
      // Fresh module = fresh in-memory store
      const { formLimiter } = await freshModule();
      const app = makeApp(formLimiter);
      const IP = "10.0.0.99";
      // Exhaust the 5-request window
      for (let i = 0; i < 5; i++) {
        await request(app).get("/test").set("x-forwarded-for", IP);
      }
      const res = await request(app).get("/test").set("x-forwarded-for", IP);
      expect(res.status).toBe(429);
      expect(res.body).toMatchObject({ error: "Too many form submissions" });
    });

    it("keeps Railway clients separate when X-Forwarded-For contains multiple proxy hops", async () => {
      envMock.RAILWAY_ENVIRONMENT_ID = "environment-id";
      const { formLimiter } = await freshModule();
      const app = makeApp(formLimiter);
      const forwardedFor = "198.51.100.10, 157.52.116.77, 100.64.0.2";

      for (let i = 0; i < 5; i++) {
        const res = await request(app)
          .get("/test")
          .set("x-forwarded-for", forwardedFor)
          .set("x-real-ip", "198.51.100.10");
        expect(res.status).toBe(200);
      }

      const otherClient = await request(app)
        .get("/test")
        .set("x-forwarded-for", "203.0.113.20, 157.52.116.77, 100.64.0.2")
        .set("x-real-ip", "203.0.113.20");
      expect(otherClient.status).toBe(200);

      const limitedClient = await request(app)
        .get("/test")
        .set("x-forwarded-for", forwardedFor)
        .set("x-real-ip", "198.51.100.10");
      expect(limitedClient.status).toBe(429);
    });

    it("keys Cloudflare-proxied Railway requests by CF-Connecting-IP", async () => {
      envMock.RAILWAY_ENVIRONMENT_ID = "environment-id";
      envMock.CLOUDFLARE_ORIGIN_SECRET = "test-cloudflare-origin-secret-123456789";
      const { formLimiter } = await freshModule();
      const app = makeApp(formLimiter);

      for (let i = 0; i < 5; i++) {
        const res = await request(app)
          .get("/test")
          .set("x-sdc-origin-verify", "test-cloudflare-origin-secret-123456789")
          .set("cf-connecting-ip", "198.51.100.10")
          .set("x-real-ip", "172.64.32.10");
        expect(res.status).toBe(200);
      }

      const otherClient = await request(app)
        .get("/test")
        .set("x-sdc-origin-verify", "test-cloudflare-origin-secret-123456789")
        .set("cf-connecting-ip", "203.0.113.20")
        .set("x-real-ip", "172.64.32.10");
      expect(otherClient.status).toBe(200);

      const limitedClient = await request(app)
        .get("/test")
        .set("x-sdc-origin-verify", "test-cloudflare-origin-secret-123456789")
        .set("cf-connecting-ip", "198.51.100.10")
        .set("x-real-ip", "172.64.32.10");
      expect(limitedClient.status).toBe(429);
    });

    it("ignores client-supplied X-Real-IP outside Railway", async () => {
      const { formLimiter } = await freshModule();
      const app = makeApp(formLimiter);

      for (let i = 0; i < 5; i++) {
        const res = await request(app)
          .get("/test")
          .set("x-real-ip", `198.51.100.${String(i + 1)}`);
        expect(res.status).toBe(200);
      }

      const res = await request(app).get("/test").set("x-real-ip", "203.0.113.20");
      expect(res.status).toBe(429);
    });

    it("keys IPv6 submitters by their /64 and IPv4-mapped addresses as IPv4 (SEC-PUB-4)", async () => {
      envMock.RAILWAY_ENVIRONMENT_ID = "environment-id";
      const { formLimiter } = await freshModule();
      const app = makeApp(formLimiter);
      for (let i = 1; i <= 5; i++) {
        const res = await request(app).get("/test").set("x-real-ip", `2001:db8:1:2:${String(i)}::${String(i)}`);
        expect(res.status).toBe(200);
      }
      const rotated = await request(app).get("/test").set("x-real-ip", "2001:db8:1:2:aaaa:bbbb:cccc:dddd");
      expect(rotated.status).toBe(429);
      expect((await request(app).get("/test").set("x-real-ip", "2001:db8:1:3::1")).status).toBe(200);

      for (let i = 0; i < 5; i++) expect((await request(app).get("/test").set("x-real-ip", "198.51.100.7")).status).toBe(200);
      expect((await request(app).get("/test").set("x-real-ip", "::ffff:198.51.100.7")).status).toBe(429);
    });

    it("sets legacyHeaders false (no X-RateLimit-* headers)", async () => {
      const { formLimiter } = await freshModule();
      const app = makeApp(formLimiter);
      const res = await request(app).get("/test");
      expect(res.headers).not.toHaveProperty("x-ratelimit-limit");
    });
  });

  describe("exportLimiter", () => {
    it("uses req.user.id as key when user is present", async () => {
      const { exportLimiter } = await freshModule();
      const app = makeApp(exportLimiter, { id: "user-abc" });
      const res = await request(app).get("/test");
      expect(res.status).toBe(200);
      expect(res.headers).toHaveProperty("ratelimit-limit");
    });

    it("falls back to req.ip when no user is present", async () => {
      const { exportLimiter } = await freshModule();
      const app = makeApp(exportLimiter);
      const res = await request(app).get("/test").set("x-forwarded-for", "1.2.3.4");
      expect(res.status).toBe(200);
    });
  });

  describe("liveScoresLimiter", () => {
    it("allows 600 publishes per user per hour then 429s the 601st, per user", async () => {
      const { liveScoresLimiter } = await freshModule();
      const app = makeApp(liveScoresLimiter, { id: "scorer-1" });
      const server = app.listen(0);
      try {
        for (let batch = 0; batch < 6; batch++) {
          const responses = await Promise.all(Array.from({ length: 100 }, () => request(server).get("/test")));
          expect(responses.every((res) => res.status === 200)).toBe(true);
        }
        const blocked = await request(server).get("/test");
        expect(blocked.status).toBe(429);
        expect(blocked.body).toEqual({ error: "Score publish rate limit exceeded" });
      } finally {
        await new Promise<void>((resolve) => { server.close(() => { resolve(); }); });
      }

      // Another account has its own budget (keyed by req.user.id).
      const other = makeApp(liveScoresLimiter, { id: "scorer-2" });
      expect((await request(other).get("/test")).status).toBe(200);
    }, 15_000);

    it("falls back to the client IP when no user is present", async () => {
      const { liveScoresLimiter } = await freshModule();
      const res = await request(makeApp(liveScoresLimiter)).get("/test").set("x-forwarded-for", "1.2.3.4");
      expect(res.status).toBe(200);
      expect(res.headers["ratelimit-limit"]).toBe("600");
    });
  });

  describe("uploadLimiter", () => {
    it("uses req.user.id as key and passes through", async () => {
      const { uploadLimiter } = await freshModule();
      const app = makeApp(uploadLimiter, { id: "user-xyz" });
      const res = await request(app).get("/test");
      expect(res.status).toBe(200);
    });
  });
});


it("allows a 1,000-image selection plus variant requests and retry headroom per user", async () => {
  const { uploadLimiter } = await freshModule();
  const app = makeApp(uploadLimiter, { id: "bulk-uploader" });
  const server = app.listen(0);
  try {
    for (let batch = 0; batch < 11; batch++) {
      const responses = await Promise.all(Array.from({ length: 100 }, () => request(server).get("/test")));
      expect(responses.every((res) => res.status === 200)).toBe(true);
    }
    const response = await request(server).get("/test");
    expect(Number(response.headers["ratelimit-remaining"])).toBeGreaterThan(1000);
  } finally {
    await new Promise<void>((resolve) => { server.close(() => { resolve(); }); });
  }
}, 15_000);
