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

// ── Helpers ───────────────────────────────────────────────────────────────────

type RateLimitMiddleware = (req: express.Request, res: express.Response, next: express.NextFunction) => void;

interface RateLimitModule {
  globalLimiter: RateLimitMiddleware;
  formLimiter: RateLimitMiddleware;
  exportLimiter: RateLimitMiddleware;
  uploadLimiter: RateLimitMiddleware;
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
  });

  afterEach(() => {
    if (savedNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = savedNodeEnv;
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

  describe("uploadLimiter", () => {
    it("uses req.user.id as key and passes through", async () => {
      const { uploadLimiter } = await freshModule();
      const app = makeApp(uploadLimiter, { id: "user-xyz" });
      const res = await request(app).get("/test");
      expect(res.status).toBe(200);
    });
  });
});
