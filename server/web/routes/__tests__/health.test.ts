// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeSupabaseClient } from "../../../test/supabase-mock.js";

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));

// auth.ts imports the validated env at module load; stub it so importing the
// real requireAuth/requireAdmin middleware doesn't require a full env.
vi.mock("../../config/env.js", () => ({
  env: {
    VITE_SUPABASE_URL: "https://x.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "anon",
    SUPABASE_SERVICE_ROLE_KEY: "svc",
  },
}));

import express from "express";
import request from "supertest";
import { clearAuthenticationCache } from "../../middleware/auth.js";
import { healthRoutes } from "../health.js";
import { diagnosticsRoutes } from "../diagnostics.js";
import { r2MediaStatus } from "../../../shared/r2-media.js";

beforeEach(() => {
  createClientMock.mockReset();
  clearAuthenticationCache();
});

function makeApp() {
  const app = express();
  app.use(express.json());
  // Production wiring: liveness in front of the global limiter, the
  // not-constant-cost endpoints (readiness, diagnostics) behind it.
  app.use("/api/v1", healthRoutes);
  app.use("/api/v1", diagnosticsRoutes);
  return app;
}

// Allow for event-loop contention when the whole server suite runs in parallel.
const TIMEOUT_MS = 20_000;

describe("GET /api/v1/health (public liveness)", () => {
  it(
    "returns a minimal liveness payload and discloses no infra detail",
    async () => {
      const res = await request(makeApp()).get("/api/v1/health");

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        status: "ok",
        service: "web",
        timestamp: expect.any(String),
      });
      // The sensitive fields must be gone from the unauthenticated response.
      expect(res.body).not.toHaveProperty("memory");
      expect(res.body).not.toHaveProperty("uptime");
      expect(res.body).not.toHaveProperty("r2Media");
      // Belt-and-suspenders: no R2 bucket name / public URL anywhere in the body.
      const serialized = JSON.stringify(res.body);
      expect(serialized).not.toContain("bucket");
      expect(serialized).not.toContain("sdc-media");
    },
    TIMEOUT_MS,
  );
});

describe("GET /api/v1/health/diagnostics (admin-gated)", () => {
  it("403s for an authenticated user without the admin role", async () => {
    createClientMock.mockReturnValue(makeSupabaseClient({
      getUserResult: { data: { user: { id: "user-1" } }, error: null },
      tableResults: { user_roles: { data: null, error: null } },
    }));

    const res = await request(makeApp())
      .get("/api/v1/health/diagnostics")
      .set("Authorization", "Bearer user-token");

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Admin access required" });
  }, TIMEOUT_MS);

  it("returns process and R2 diagnostics to an authenticated admin", async () => {
    createClientMock.mockReturnValue(makeSupabaseClient({
      getUserResult: { data: { user: { id: "admin-1" } }, error: null },
      tableResults: { user_roles: { data: { role: "admin" }, error: null } },
    }));

    const res = await request(makeApp())
      .get("/api/v1/health/diagnostics")
      .set("Authorization", "Bearer admin-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: "ok",
      service: "web",
      timestamp: expect.any(String),
      memory: {
        rss: expect.any(Number),
        heapUsed: expect.any(Number),
        heapTotal: expect.any(Number),
      },
      uptime: expect.any(Number),
      r2Media: r2MediaStatus(),
    });
  }, TIMEOUT_MS);

  it(
    "401s without a bearer token — diagnostics are not public",
    async () => {
      const res = await request(makeApp()).get("/api/v1/health/diagnostics");

      expect(res.status).toBe(401);
    },
    TIMEOUT_MS,
  );
});
