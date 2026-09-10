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

// The route enqueues via the shared web job-queue service; mock it so `sendSpy`
// captures the enqueue call. isQueueConfigured mirrors the real DATABASE_URL gate.
vi.mock("../../services/job-queue.js", () => ({
  enqueue: sendSpy,
  isQueueConfigured: () => !!process.env.DATABASE_URL,
}));

import express from "express";
import request from "supertest";
import { exportRoutes } from "../exports.js";
import { resetSupabaseClients } from "../../services/supabase.js";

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
  resetSupabaseClients();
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

  it("403s when the caller cannot edit the page (IDOR guard)", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        rpcResult: { data: false, error: null },
        tableResults: { export_jobs: { data: null, error: null } },
      }),
    );
    const res = await request(makeApp())
      .post("/api/v1/exports")
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(403);
    expect(res.body).toEqual({ error: "Access denied" });
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("500s when the page authorization RPC errors", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        rpcResult: { data: null, error: { message: "boom" } },
        tableResults: { export_jobs: { data: null, error: null } },
      }),
    );
    const res = await request(makeApp())
      .post("/api/v1/exports")
      .send({ pageId: VALID_UUID });

    // The check now lives in the shared authorizePage middleware, which owns
    // this message; the route never runs.
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Authorization check failed" });
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("500s when the supabase insert returns an error", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        rpcResult: { data: true, error: null },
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
        rpcResult: { data: true, error: null },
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
        rpcResult: { data: true, error: null },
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
    const res = await request(makeApp()).get(`/api/v1/exports/${VALID_UUID}`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: "abc",
      status: "done",
      result: { x: 1 },
      error: null,
      updated_at: "t",
    });
  });

  it("400s when the export job id is not a uuid", async () => {
    createClientMock.mockReturnValue(makeSupabaseClient());
    const res = await request(makeApp()).get("/api/v1/exports/not-a-uuid");

    expect(res.status).toBe(400);
  });

  it("404s when the export job is not found", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        tableResults: { export_jobs: { data: null, error: { message: "missing" } } },
      }),
    );
    const res = await request(makeApp()).get(`/api/v1/exports/${VALID_UUID}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Export job not found" });
  });

  it("500s when supabase throws an unexpected exception", async () => {
    // Make the supabase client throw synchronously inside the handler
    createClientMock.mockReturnValue({
      from: () => { throw new Error("supabase internal crash"); },
    });

    const res = await request(makeApp()).get(`/api/v1/exports/${VALID_UUID}`);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to fetch export job" });
  });
});

describe("POST /exports: with targetRepo field", () => {
  it.each(["owner/repo", "../repo", ".", "..", "repo?x=1", "repo#fragment", " "])(
    "rejects invalid repository destination %j before any database or queue work", async (targetRepo) => {
      // Authorization runs first now (authorizePage), so let it pass and assert
      // the schema still rejects the destination before any table read/enqueue.
      const client = makeSupabaseClient({ rpcResult: { data: true, error: null } });
      createClientMock.mockReturnValue(client);
      const response = await request(makeApp()).post("/api/v1/exports")
        .send({ pageId: VALID_UUID, targetRepo });
      expect(response.status).toBe(400);
      expect(client.from).not.toHaveBeenCalled();
      expect(sendSpy).not.toHaveBeenCalled();
    },
  );

  it.each(["other-repo", null, undefined])(
    "rejects a target that does not match the protected column (%j)", async (githubRepoName) => {
      const client = makeSupabaseClient({
        rpcResult: { data: true, error: null },
        tableResults: { pages_v2: { data: { github_repo_name: githubRepoName }, error: null } },
      });
      createClientMock.mockReturnValue(client);
      const response = await request(makeApp()).post("/api/v1/exports")
        .send({ pageId: VALID_UUID, targetRepo: "repo" });
      expect(response.status).toBe(403);
      expect(client.from).not.toHaveBeenCalledWith("export_jobs");
      expect(sendSpy).not.toHaveBeenCalled();
    },
  );

  it("fails closed when repository lookup fails", async () => {
    const client = makeSupabaseClient({
      rpcResult: { data: true, error: null },
      tableResults: { pages_v2: { data: null, error: { message: "lookup failed" } } },
    });
    createClientMock.mockReturnValue(client);
    const response = await request(makeApp()).post("/api/v1/exports")
      .send({ pageId: VALID_UUID, targetRepo: "repo" });
    expect(response.status).toBe(500);
    expect(client.from).not.toHaveBeenCalledWith("export_jobs");
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("202s and includes jobId when targetRepo is provided and DATABASE_URL is unset", async () => {
    delete process.env.DATABASE_URL;
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        rpcResult: { data: true, error: null },
        tableResults: {
          export_jobs: { data: null, error: null },
          pages_v2: { data: { github_repo_name: "repo" }, error: null },
        },
      }),
    );

    const res = await request(makeApp())
      .post("/api/v1/exports")
      .send({ pageId: VALID_UUID, targetRepo: "repo" });

    expect(res.status).toBe(202);
    expect(typeof res.body.jobId).toBe("string");
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("202s and enqueues job with pg-boss when targetRepo is set and DATABASE_URL is present", async () => {
    process.env.DATABASE_URL = "postgres://localhost/test";
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        rpcResult: { data: true, error: null },
        tableResults: {
          export_jobs: { data: null, error: null },
          pages_v2: { data: { github_repo_name: "repo" }, error: null },
        },
      }),
    );

    const res = await request(makeApp())
      .post("/api/v1/exports")
      .send({ pageId: VALID_UUID, targetRepo: "repo" });

    expect(res.status).toBe(202);
    expect(sendSpy).toHaveBeenCalledWith("generate-export", { jobId: res.body.jobId });
  });
});
