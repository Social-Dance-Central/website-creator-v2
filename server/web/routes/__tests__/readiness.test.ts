// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Controllable probe mocks. The route + orchestrator run for real; only the
// per-dependency probes (and the env they read) are stubbed.
const { queueMock, r2Mock, envMock, supabaseMock } = vi.hoisted(() => ({
  queueMock: {
    checkQueueConnection: vi.fn(),
    isQueueConfigured: vi.fn(() => true),
    // stopWebBoss/enqueue are unused here but keep the module shape complete.
    stopWebBoss: vi.fn(),
    enqueue: vi.fn(),
  },
  r2Mock: {
    checkR2Connection: vi.fn(),
    isR2MediaConfigured: vi.fn(() => true),
    r2MediaStatus: vi.fn(() => ({
      configured: true,
      bucket: "sdc-media",
      publicUrl: "https://media.example.com",
      vars: { endpoint: true, accessKey: true, secretKey: true },
    })),
  },
  envMock: {
    VITE_SUPABASE_URL: "https://proj.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "svc",
  } as Record<string, string | undefined>,
  supabaseMock: { abortSignal: vi.fn() },
}));

vi.mock("../../services/job-queue.js", () => queueMock);
vi.mock("../../../shared/r2-media.js", () => r2Mock);
vi.mock("../../config/env.js", () => ({ env: envMock }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({ select: () => ({ limit: () => ({ abortSignal: supabaseMock.abortSignal }) }) }),
  }),
}));

import express from "express";
import request from "supertest";
import { healthRoutes } from "../health.js";
import { diagnosticsRoutes } from "../diagnostics.js";
import { resetRateLimiters } from "../../middleware/rate-limit.js";
import { runReadinessChecks } from "../../services/health-checks.js";
import { getLogger } from "../../../shared/logger.js";

function makeApp() {
  const app = express();
  app.use(express.json());
  // Production wiring: liveness ahead of the global quota, readiness behind it.
  app.use("/api/v1", healthRoutes);
  app.use("/api/v1", diagnosticsRoutes);
  return app;
}

beforeEach(() => {
  vi.spyOn(getLogger(), "warn").mockImplementation(() => {});
  vi.clearAllMocks();
  // Limiter stores are module-scoped singletons; without this the readiness
  // quota leaks from one case into the next.
  resetRateLimiters();
  queueMock.isQueueConfigured.mockReturnValue(true);
  queueMock.checkQueueConnection.mockResolvedValue(undefined);
  r2Mock.isR2MediaConfigured.mockReturnValue(true);
  r2Mock.checkR2Connection.mockResolvedValue(undefined);
  r2Mock.r2MediaStatus.mockReturnValue({
    configured: true,
    bucket: "sdc-media",
    publicUrl: "https://media.example.com",
    vars: { endpoint: true, accessKey: true, secretKey: true },
  });
  envMock.VITE_SUPABASE_URL = "https://proj.supabase.co";
  envMock.SUPABASE_SERVICE_ROLE_KEY = "svc";
  supabaseMock.abortSignal.mockResolvedValue({ error: null });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("GET /readiness", () => {
  it("returns 200 ready when every dependency is up", async () => {
    const res = await request(makeApp()).get("/api/v1/readiness");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ready");
    expect(res.body.service).toBe("web");
    const byName = Object.fromEntries(
      (res.body.checks as { name: string; status: string }[]).map((c) => [c.name, c.status]),
    );
    expect(byName).toEqual({ postgres: "up", supabase: "up", r2: "up" });
  });

  it("returns 503 not_ready when Postgres is unreachable", async () => {
    queueMock.checkQueueConnection.mockRejectedValue(new Error("ECONNREFUSED"));

    const res = await request(makeApp()).get("/api/v1/readiness");

    expect(res.status).toBe(503);
    expect(res.body.status).toBe("not_ready");
    const pg = (res.body.checks as { name: string; status: string; error?: string }[]).find(
      (c) => c.name === "postgres",
    );
    expect(pg?.status).toBe("down");
    expect(pg).not.toHaveProperty("error");
  });

  it("returns 503 when R2 is unreachable (R2 gates readiness — no fallback store)", async () => {
    r2Mock.checkR2Connection.mockRejectedValue(new Error("NoSuchBucket"));

    const res = await request(makeApp()).get("/api/v1/readiness");

    expect(res.status).toBe(503);
    expect(res.body.status).toBe("not_ready");
    const r2 = (res.body.checks as { name: string; status: string }[]).find((c) => c.name === "r2");
    expect(r2?.status).toBe("down");
  });

  it("returns 503 when Supabase returns a query error", async () => {
    supabaseMock.abortSignal.mockResolvedValue({ error: { message: "relation missing" } });

    const res = await request(makeApp()).get("/api/v1/readiness");

    expect(res.status).toBe(503);
    const supa = (res.body.checks as { name: string; status: string; error?: string }[]).find(
      (c) => c.name === "supabase",
    );
    expect(supa?.status).toBe("down");
    expect(supa).not.toHaveProperty("error");
  });

  it("keeps dependency error details in logs and out of the public response", async () => {
    const errors = [
      "getaddrinfo ENOTFOUND private-db.example.invalid",
      'password authentication failed for user "private_admin"',
      "connect ECONNREFUSED 10.20.30.40:443",
    ];
    queueMock.checkQueueConnection.mockRejectedValue(new Error(errors[0]));
    supabaseMock.abortSignal.mockResolvedValue({ error: { message: errors[1] } });
    r2Mock.checkR2Connection.mockRejectedValue(new Error(errors[2]));

    const res = await request(makeApp()).get("/api/v1/readiness");

    expect(res.status).toBe(503);
    expect(res.body.checks).toEqual(["postgres", "supabase", "r2"].map((name) => ({
      name, status: "down", gating: true, latencyMs: expect.any(Number),
    })));
    for (const error of errors) expect(res.text).not.toContain(error);
    expect(getLogger().warn).toHaveBeenCalledWith({
      checks: expect.arrayContaining(errors.map((error) => expect.objectContaining({ error }))),
    }, "readiness check failed");
  });

  it("reports a gating dependency as not_configured (and 503) when its config is absent", async () => {
    queueMock.isQueueConfigured.mockReturnValue(false);

    const res = await request(makeApp()).get("/api/v1/readiness");

    expect(res.status).toBe(503);
    const pg = (res.body.checks as { name: string; status: string }[]).find(
      (c) => c.name === "postgres",
    );
    expect(pg?.status).toBe("not_configured");
    // A not_configured probe must not attempt a live round-trip.
    expect(queueMock.checkQueueConnection).not.toHaveBeenCalled();
  });
});

describe("runReadinessChecks timeout", () => {
  it("marks a probe that never settles as down once the timeout elapses", async () => {
    vi.useFakeTimers();
    let finish!: () => void;
    queueMock.checkQueueConnection.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));

    const pending = runReadinessChecks();
    const concurrent = runReadinessChecks();
    await vi.advanceTimersByTimeAsync(3_000);
    const { ready, checks } = await pending;

    expect(ready).toBe(false);
    const pg = checks.find((c) => c.name === "postgres");
    expect(pg?.status).toBe("down");
    expect(pg?.error).toMatch(/timed out/);
    expect((await concurrent).ready).toBe(false);
    expect(queueMock.checkQueueConnection).toHaveBeenCalledTimes(1);
    expect((queueMock.checkQueueConnection.mock.calls[0]?.[0] as AbortSignal).aborted).toBe(true);

    // A timeout must not allow later polls to pile more work onto the pool.
    expect((await runReadinessChecks()).ready).toBe(false);
    expect(queueMock.checkQueueConnection).toHaveBeenCalledTimes(1);

    finish();
    await vi.advanceTimersByTimeAsync(0);
    queueMock.checkQueueConnection.mockResolvedValue(undefined);
    expect((await runReadinessChecks()).ready).toBe(true);
    expect(queueMock.checkQueueConnection).toHaveBeenCalledTimes(2);
  });
});

describe("GET /health (liveness)", () => {
  it("returns 200 with a minimal liveness payload and never runs dependency probes", async () => {
    const res = await request(makeApp()).get("/api/v1/health");

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.service).toBe("web");
    // Infra detail (memory/uptime/r2Media) lives behind the admin-only
    // /health/diagnostics endpoint — it must not leak from public liveness.
    expect(res.body).not.toHaveProperty("memory");
    expect(res.body).not.toHaveProperty("uptime");
    expect(res.body).not.toHaveProperty("r2Media");
    expect(queueMock.checkQueueConnection).not.toHaveBeenCalled();
    expect(r2Mock.checkR2Connection).not.toHaveBeenCalled();
  });
});

describe("readiness rate limiting", () => {
  it("429s past its own small quota while liveness stays unrestricted", async () => {
    const app = makeApp();

    for (let i = 0; i < 10; i++) {
      const res = await request(app).get("/api/v1/readiness");
      // Only the quota matters here; a probe can legitimately report 503 when
      // the event loop is congested by the rest of the suite.
      expect(res.status).not.toBe(429);
    }

    // Each readiness hit costs a live round-trip to Postgres, Supabase and R2,
    // so an unauthenticated caller must not be able to keep asking.
    const limited = await request(app).get("/api/v1/readiness");
    expect(limited.status).toBe(429);

    // Liveness is the platform healthcheck: it is never rate limited.
    for (let i = 0; i < 15; i++) {
      const health = await request(app).get("/api/v1/health");
      expect(health.status).toBe(200);
      expect(health.headers).not.toHaveProperty("ratelimit-limit");
    }
  });
});
