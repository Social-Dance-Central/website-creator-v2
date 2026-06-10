// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { makeSupabaseClient } from "../../../test/supabase-mock.js";

const { envMock } = vi.hoisted(() => ({
  envMock: {
    VITE_SUPABASE_URL: "https://x.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "anon",
    SUPABASE_SERVICE_ROLE_KEY: "svc",
  } as Record<string, string | undefined>,
}));
const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));
const { sendSpy } = vi.hoisted(() => ({ sendSpy: vi.fn() }));

vi.mock("../../config/env.js", () => ({ env: envMock }));
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));

vi.mock("../../middleware/auth.js", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.user = { id: "user-1" };
    next();
  },
  requireAdmin: (_req: any, _res: any, next: any) => {
    next();
  },
}));
vi.mock("../../middleware/rate-limit.js", () => ({
  exportLimiter: (_req: any, _res: any, next: any) => next(),
  uploadLimiter: (_req: any, _res: any, next: any) => next(),
  formLimiter: (_req: any, _res: any, next: any) => next(),
  globalLimiter: (_req: any, _res: any, next: any) => next(),
}));
// Ownership middleware behavior is covered by middleware/__tests__/authorize.test.ts;
// here it defaults to pass-through, and one test overrides it to prove the route
// actually wires it in (regression guard for the IDOR fix).
const { authorizeOwnershipMock } = vi.hoisted(() => ({
  authorizeOwnershipMock: vi.fn((_req: any, _res: any, next: any) => next()),
}));
vi.mock("../../middleware/authorize.js", () => ({
  authorizeOwnership: authorizeOwnershipMock,
}));

vi.mock("pg-boss", () => ({
  default: class {
    start = vi.fn();
    createQueue = vi.fn();
    send = sendSpy;
    stop = vi.fn();
  },
}));

import express from "express";
import request from "supertest";
import { exportRoutes } from "../exports.js";

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/v1", exportRoutes);
  return app;
}

const VALID_UUID = "123e4567-e89b-12d3-a456-426614174000";
let savedDatabaseUrl: string | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  envMock.VITE_SUPABASE_URL = "https://x.supabase.co";
  envMock.VITE_SUPABASE_PUBLISHABLE_KEY = "anon";
  envMock.SUPABASE_SERVICE_ROLE_KEY = "svc";
  savedDatabaseUrl = process.env.DATABASE_URL;
});

afterEach(() => {
  if (savedDatabaseUrl === undefined) {
    delete process.env.DATABASE_URL;
  } else {
    process.env.DATABASE_URL = savedDatabaseUrl;
  }
});

describe("POST /exports", () => {
  it("400s when pageId is not a uuid", async () => {
    createClientMock.mockReturnValue(makeSupabaseClient());
    const res = await request(makeApp())
      .post("/api/v1/exports")
      .send({ pageId: "not-a-uuid" });

    expect(res.status).toBe(400);
  });

  it("500s when the supabase insert returns an error", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        tableResults: { export_jobs: { data: null, error: { message: "x" } } },
      }),
    );
    const res = await request(makeApp())
      .post("/api/v1/exports")
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to create export job" });
  });

  it("202s with a jobId when insert succeeds and DATABASE_URL is unset", async () => {
    delete process.env.DATABASE_URL;
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        tableResults: { export_jobs: { data: null, error: null } },
      }),
    );
    const res = await request(makeApp())
      .post("/api/v1/exports")
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(202);
    expect(typeof res.body.jobId).toBe("string");
    expect(res.body.jobId.length).toBeGreaterThan(0);
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("202s and enqueues a pg-boss job when DATABASE_URL is set", async () => {
    process.env.DATABASE_URL = "postgres://localhost/test";
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        tableResults: { export_jobs: { data: null, error: null } },
      }),
    );
    const res = await request(makeApp())
      .post("/api/v1/exports")
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(202);
    expect(typeof res.body.jobId).toBe("string");
    expect(sendSpy).toHaveBeenCalledWith("generate-export", { jobId: res.body.jobId });
  });
});

describe("GET /exports/:id", () => {
  it("200s and maps metadata->result, error_message->error", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        tableResults: {
          export_jobs: {
            data: {
              id: "abc",
              status: "done",
              metadata: { x: 1 },
              error_message: null,
              updated_at: "t",
            },
            error: null,
          },
        },
      }),
    );
    const res = await request(makeApp()).get("/api/v1/exports/abc");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: "abc",
      status: "done",
      result: { x: 1 },
      error: null,
      updated_at: "t",
    });
  });

  it("404s when the export job is not found", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        tableResults: { export_jobs: { data: null, error: { message: "missing" } } },
      }),
    );
    const res = await request(makeApp()).get("/api/v1/exports/abc");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Export job not found" });
  });

  it("500s when supabase throws an unexpected exception", async () => {
    // Make the supabase client throw synchronously inside the handler
    createClientMock.mockReturnValue({
      from: () => { throw new Error("supabase internal crash"); },
    });

    const res = await request(makeApp()).get("/api/v1/exports/abc");

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to fetch export job" });
  });
});

describe("POST /exports: with targetRepo field", () => {
  it("202s and includes jobId when targetRepo is provided and DATABASE_URL is unset", async () => {
    delete process.env.DATABASE_URL;
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        tableResults: { export_jobs: { data: null, error: null } },
      }),
    );

    const res = await request(makeApp())
      .post("/api/v1/exports")
      .send({ pageId: VALID_UUID, targetRepo: "repo-name" });

    expect(res.status).toBe(202);
    expect(typeof res.body.jobId).toBe("string");
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("202s and enqueues job with pg-boss when targetRepo is set and DATABASE_URL is present", async () => {
    process.env.DATABASE_URL = "postgres://localhost/test";
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        tableResults: { export_jobs: { data: null, error: null } },
      }),
    );

    const res = await request(makeApp())
      .post("/api/v1/exports")
      .send({ pageId: VALID_UUID, targetRepo: "repo-name" });

    expect(res.status).toBe(202);
    expect(sendSpy).toHaveBeenCalledWith("generate-export", { jobId: res.body.jobId });
  });

  it("400s when targetRepo contains a slash (repo-name traversal guard)", async () => {
    createClientMock.mockReturnValue(makeSupabaseClient());

    const res = await request(makeApp())
      .post("/api/v1/exports")
      .send({ pageId: VALID_UUID, targetRepo: "owner/repo" });

    expect(res.status).toBe(400);
  });
});

describe("POST /exports: ownership authorization", () => {
  it("403s (and never inserts) when the ownership middleware rejects the caller", async () => {
    authorizeOwnershipMock.mockImplementationOnce((_req: any, res: any) => {
      res.status(403).json({ error: "Access denied" });
    });
    createClientMock.mockReturnValue(makeSupabaseClient());

    const res = await request(makeApp())
      .post("/api/v1/exports")
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(403);
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("wires authorizeOwnership into the POST /exports chain", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        tableResults: { export_jobs: { data: null, error: null } },
      }),
    );

    await request(makeApp()).post("/api/v1/exports").send({ pageId: VALID_UUID });

    expect(authorizeOwnershipMock).toHaveBeenCalledTimes(1);
  });
});
