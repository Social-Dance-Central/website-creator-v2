// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { makeSupabaseClient, makeQueryBuilder } from "../../../test/supabase-mock.js";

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
// Real (unmocked) helper — used to build a logo URL fixture that round-trips
// through `mediaKeyFromPublicUrl` under whatever R2_MEDIA_BUCKET_PUBLIC_URL is
// active in this test process, rather than hardcoding a guessed base URL.
import { mediaPublicUrlForKey } from "../../../shared/r2-media.js";

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/v1", exportRoutes);
  return app;
}

const VALID_UUID = "123e4567-e89b-12d3-a456-426614174000";
const JOB_UUID = "9f8e7d6c-5b4a-4392-8180-0f1e2d3c4b5a";
// The real `authorizeOwnership` middleware runs in these tests: it reads the
// caller's bearer token to build a user-scoped client, so every POST needs one.
const BEARER = "Bearer caller-token";

/**
 * `makeSupabaseClient().rpc` resolves directly, but `authorizeOwnership` calls
 * `.rpc(...).abortSignal(...)`. Wrap it so both shapes work from one client.
 */
function makeClient(opts: Parameters<typeof makeSupabaseClient>[0] = {}) {
  const client = makeSupabaseClient(opts);
  client.rpc.mockReturnValue({
    abortSignal: vi.fn().mockResolvedValue(opts.rpcResult ?? { data: null, error: null }),
  });
  return client;
}
let savedDatabaseUrl: string | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  // The service-role client is memoized for the process; drop it so each case's
  // `createClientMock` return value is the one actually used.
  resetSupabaseClients();
  envMock.VITE_SUPABASE_URL = "https://x.supabase.co";
  envMock.VITE_SUPABASE_PUBLISHABLE_KEY = "anon";
  envMock.SUPABASE_SERVICE_ROLE_KEY = "svc";
  savedDatabaseUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://localhost/test";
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
    createClientMock.mockReturnValue(makeClient());
    const res = await request(makeApp())
      .post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: "not-a-uuid" });

    expect(res.status).toBe(400);
  });

  it("404s when the caller cannot edit the page (IDOR guard)", async () => {
    createClientMock.mockReturnValue(
      makeClient({
        rpcResult: { data: false, error: null },
        tableResults: { export_jobs: { data: null, error: null } },
      }),
    );
    const res = await request(makeApp())
      .post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: VALID_UUID });

    // The shared `authorizeOwnership` middleware hides page existence.
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Page not found" });
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("503s when the page authorization RPC errors", async () => {
    createClientMock.mockReturnValue(
      makeClient({
        rpcResult: { data: null, error: { message: "boom" } },
        tableResults: { export_jobs: { data: null, error: null } },
      }),
    );
    const res = await request(makeApp())
      .post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: "Page authorization unavailable" });
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("500s when the supabase insert returns an error", async () => {
    createClientMock.mockReturnValue(
      makeClient({
        rpcResult: { data: true, error: null },
        tableResults: {
          pages_v2: { data: { github_repo_name: null }, error: null },
          export_jobs: { data: null, error: { message: "x" } },
        },
      }),
    );
    const res = await request(makeApp())
      .post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to create export job" });
  });

  it("503s without inserting a stranded job when the queue is unavailable", async () => {
    delete process.env.DATABASE_URL;
    createClientMock.mockReturnValue(
      makeClient({
        rpcResult: { data: true, error: null },
        tableResults: {
          pages_v2: { data: { github_repo_name: null }, error: null },
          export_jobs: { data: null, error: null },
        },
      }),
    );
    const res = await request(makeApp())
      .post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(503);
    expect(res.body.jobId).toBeUndefined();
    // Authorization runs first (one user-scoped client), but no job row is
    // written and nothing is enqueued.
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("202s and enqueues a pg-boss job when DATABASE_URL is set", async () => {
    process.env.DATABASE_URL = "postgres://localhost/test";
    createClientMock.mockReturnValue(
      makeClient({
        rpcResult: { data: true, error: null },
        tableResults: {
          pages_v2: { data: { github_repo_name: null }, error: null },
          export_jobs: { data: null, error: null },
        },
      }),
    );
    const res = await request(makeApp())
      .post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(202);
    expect(typeof res.body.jobId).toBe("string");
    expect(res.body.hasTargetRepo).toBe(false);
    expect(sendSpy).toHaveBeenCalledWith("generate-export", { jobId: res.body.jobId });
  });
});

describe("POST /exports: logo near-lossless enqueue", () => {
  beforeEach(() => { process.env.DATABASE_URL = "postgres://localhost/test"; });

  it("enqueues a near-lossless variants job for a raster logo after publishing", async () => {
    // Page-scoped key so the enqueued job is one that would actually pass
    // authorizeMediaJob's isPageMediaKey(key, pageId) check in the worker.
    const logoKey = `pages/${VALID_UUID}/logo.png`;
    const logoUrl = mediaPublicUrlForKey(logoKey);
    createClientMock.mockReturnValue(
      makeClient({
        rpcResult: { data: true, error: null },
        tableResults: {
          pages_v2: { data: { github_repo_name: null, hero_content: { logo: logoUrl } }, error: null },
          export_jobs: { data: null, error: null },
        },
      }),
    );

    const res = await request(makeApp())
      .post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(202);
    expect(sendSpy).toHaveBeenNthCalledWith(1, "generate-export", { jobId: res.body.jobId });
    expect(sendSpy).toHaveBeenNthCalledWith(2, "generate-image-variants", {
      key: logoKey,
      pageId: VALID_UUID,
      userId: "user-1",
      nearLossless: true,
    });
  });

  it("also enqueues the Highlight and Teams logos under the scoreboard, once per distinct key", async () => {
    const logoKey = `pages/${VALID_UUID}/logo.png`;
    const compKey = `pages/${VALID_UUID}/neon-reign.png`;
    const highlightKey = `pages/${VALID_UUID}/highlight.png`;
    const client = makeClient({
        rpcResult: { data: true, error: null },
        tableResults: {
          pages_v2: { data: { github_repo_name: null, hero_content: { logo: mediaPublicUrlForKey(logoKey) } }, error: null },
          sections: {
            data: [
              { competition_logo: mediaPublicUrlForKey(compKey), highlight_logo: null },
              { competition_logo: null, highlight_logo: mediaPublicUrlForKey(compKey) },
              { competition_logo: null, highlight_logo: mediaPublicUrlForKey(highlightKey) },
            ],
            error: null,
          },
          export_jobs: { data: null, error: null },
        },
      });
    createClientMock.mockReturnValue(client);

    const res = await request(makeApp())
      .post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(202);
    // Only the two JSON keys are read, never the whole schedule `content`.
    const sectionsIdx = client.from.mock.calls.findIndex(([table]) => table === "sections");
    const sectionsBuilder = client.from.mock.results[sectionsIdx]?.value as { select: { mock: { calls: unknown[][] } } };
    expect(sectionsBuilder.select.mock.calls).toEqual([["competition_logo:content->competition_logo, highlight_logo:content->logo"]]);
    const nlKeys = sendSpy.mock.calls
      .filter(([queue]) => queue === "generate-image-variants")
      .map(([, data]) => (data as { key: string }).key);
    expect(nlKeys).toEqual([logoKey, compKey, highlightKey]);
  });

  it("enqueues only this page's own media, like /generate-image-variants", async () => {
    const ownKey = `pages/${VALID_UUID}/logo.png`;
    const foreignKey = "pages/99999999-9999-4999-8999-999999999999/logo.png";
    createClientMock.mockReturnValue(
      makeClient({
        rpcResult: { data: true, error: null },
        tableResults: {
          pages_v2: {
            data: {
              github_repo_name: null,
              hero_content: { logo: mediaPublicUrlForKey(foreignKey), hero_logo: mediaPublicUrlForKey(ownKey) },
            },
            error: null,
          },
          sections: { data: [{ competition_logo: mediaPublicUrlForKey("uploads/legacy.png") }], error: null },
          export_jobs: { data: null, error: null },
        },
      }),
    );

    const res = await request(makeApp())
      .post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(202);
    const nlKeys = sendSpy.mock.calls
      .filter(([queue]) => queue === "generate-image-variants")
      .map(([, data]) => (data as { key: string }).key);
    expect(nlKeys).toEqual([ownKey]);
  });

  it("still publishes when the competition logo lookup fails", async () => {
    createClientMock.mockReturnValue(
      makeClient({
        rpcResult: { data: true, error: null },
        tableResults: {
          pages_v2: { data: { github_repo_name: null, hero_content: {} }, error: null },
          sections: { data: null, error: { message: "boom" } },
          export_jobs: { data: null, error: null },
        },
      }),
    );

    const res = await request(makeApp())
      .post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(202);
    expect(sendSpy).toHaveBeenCalledTimes(1);
  });

  it("enqueues no nl job when the page has no logo", async () => {
    createClientMock.mockReturnValue(
      makeClient({
        rpcResult: { data: true, error: null },
        tableResults: {
          pages_v2: { data: { github_repo_name: null, hero_content: {} }, error: null },
          export_jobs: { data: null, error: null },
        },
      }),
    );

    const res = await request(makeApp())
      .post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(202);
    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(sendSpy).not.toHaveBeenCalledWith("generate-image-variants", expect.anything());
  });

  it("enqueues no nl job for an SVG logo", async () => {
    const logoUrl = mediaPublicUrlForKey(`pages/${VALID_UUID}/logo.svg`);
    createClientMock.mockReturnValue(
      makeClient({
        rpcResult: { data: true, error: null },
        tableResults: {
          pages_v2: { data: { github_repo_name: null, hero_content: { logo: logoUrl } }, error: null },
          export_jobs: { data: null, error: null },
        },
      }),
    );

    const res = await request(makeApp())
      .post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(202);
    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(sendSpy).not.toHaveBeenCalledWith("generate-image-variants", expect.anything());
  });

  it("enqueues no nl job for a logo hosted outside the media bucket", async () => {
    createClientMock.mockReturnValue(
      makeClient({
        rpcResult: { data: true, error: null },
        tableResults: {
          pages_v2: { data: { github_repo_name: null, hero_content: { logo: "https://example.com/logo.png" } }, error: null },
          export_jobs: { data: null, error: null },
        },
      }),
    );

    const res = await request(makeApp())
      .post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(202);
    expect(sendSpy).toHaveBeenCalledTimes(1);
    expect(sendSpy).not.toHaveBeenCalledWith("generate-image-variants", expect.anything());
  });
});

describe("GET /exports/:id", () => {
  it("200s and maps metadata->result, error_message->error", async () => {
    createClientMock.mockReturnValue(
      makeClient({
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
    const res = await request(makeApp()).get(`/api/v1/exports/${JOB_UUID}`);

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
      makeClient({
        tableResults: { export_jobs: { data: null, error: { code: "PGRST116", message: "missing" } } },
      }),
    );
    const res = await request(makeApp()).get(`/api/v1/exports/${JOB_UUID}`);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Export job not found" });
  });

  it("404s for an id that is not a uuid, without querying PostgREST", async () => {
    const client = makeClient();
    createClientMock.mockReturnValue(client);

    const res = await request(makeApp()).get("/api/v1/exports/not-a-uuid");

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Export job not found" });
    expect(client.from).not.toHaveBeenCalled();
  });

  it("500s when supabase throws an unexpected exception", async () => {
    // Make the supabase client throw synchronously inside the handler
    createClientMock.mockReturnValue({
      from: () => { throw new Error("supabase internal crash"); },
    });

    const res = await request(makeApp()).get(`/api/v1/exports/${JOB_UUID}`);

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: "Failed to fetch export job" });
  });
});

describe("GET /exports/:id: stuck-`queued` age-out (L1)", () => {
  const OLD_TIMESTAMP = new Date(Date.now() - 6 * 60 * 1000).toISOString(); // 6 min ago (> 5 min threshold)
  const FRESH_TIMESTAMP = new Date(Date.now() - 60 * 1000).toISOString(); // 1 min ago

  it("flips a queued row stuck for >5min to failed and persists the transition", async () => {
    const staleRow = {
      id: JOB_UUID,
      status: "queued",
      metadata: {},
      error_message: null,
      updated_at: OLD_TIMESTAMP,
      created_at: OLD_TIMESTAMP,
    };
    const selectBuilder = makeQueryBuilder({ data: staleRow, error: null });
    const updateBuilder = makeQueryBuilder({ data: { id: JOB_UUID }, error: null });
    const client = makeSupabaseClient();
    client.from.mockImplementationOnce(() => selectBuilder).mockImplementationOnce(() => updateBuilder);
    createClientMock.mockReturnValue(client);

    const res = await request(makeApp()).get(`/api/v1/exports/${JOB_UUID}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("failed");
    expect(res.body.error).toBe("Publish did not start — please try again.");
    expect(updateBuilder.update).toHaveBeenCalledWith(
      expect.objectContaining({ status: "failed" }),
    );
    expect(updateBuilder.eq).toHaveBeenCalledWith("status", "queued");
  });

  it("leaves a fresh queued row untouched", async () => {
    const freshRow = {
      id: JOB_UUID,
      status: "queued",
      metadata: {},
      error_message: null,
      updated_at: FRESH_TIMESTAMP,
      created_at: FRESH_TIMESTAMP,
    };
    const selectBuilder = makeQueryBuilder({ data: freshRow, error: null });
    const client = makeSupabaseClient();
    client.from.mockImplementationOnce(() => selectBuilder);
    createClientMock.mockReturnValue(client);

    const res = await request(makeApp()).get(`/api/v1/exports/${JOB_UUID}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("queued");
    expect(client.from).toHaveBeenCalledTimes(1);
  });

  it("leaves an in-progress row untouched even if old", async () => {
    const generatingRow = {
      id: JOB_UUID,
      status: "generating",
      metadata: {},
      error_message: null,
      updated_at: OLD_TIMESTAMP,
      created_at: OLD_TIMESTAMP,
    };
    const selectBuilder = makeQueryBuilder({ data: generatingRow, error: null });
    const client = makeSupabaseClient();
    client.from.mockImplementationOnce(() => selectBuilder);
    createClientMock.mockReturnValue(client);

    const res = await request(makeApp()).get(`/api/v1/exports/${JOB_UUID}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("generating");
    expect(client.from).toHaveBeenCalledTimes(1);
  });

  it("leaves a terminal row untouched even if old", async () => {
    const doneRow = {
      id: JOB_UUID,
      status: "done",
      metadata: { url: "https://example.com" },
      error_message: null,
      updated_at: OLD_TIMESTAMP,
      created_at: OLD_TIMESTAMP,
    };
    const selectBuilder = makeQueryBuilder({ data: doneRow, error: null });
    const client = makeSupabaseClient();
    client.from.mockImplementationOnce(() => selectBuilder);
    createClientMock.mockReturnValue(client);

    const res = await request(makeApp()).get(`/api/v1/exports/${JOB_UUID}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("done");
    expect(client.from).toHaveBeenCalledTimes(1);
  });

  it("reports the freshly-read status when the conditional update races and matches 0 rows", async () => {
    const staleRow = {
      id: JOB_UUID,
      status: "queued",
      metadata: {},
      error_message: null,
      updated_at: OLD_TIMESTAMP,
      created_at: OLD_TIMESTAMP,
    };
    const selectBuilder = makeQueryBuilder({ data: staleRow, error: null });
    // 0 rows matched: the job legitimately transitioned between the SELECT
    // and this UPDATE (e.g. the worker picked it up just in time).
    const updateBuilder = makeQueryBuilder({ data: null, error: null });
    const client = makeSupabaseClient();
    client.from.mockImplementationOnce(() => selectBuilder).mockImplementationOnce(() => updateBuilder);
    createClientMock.mockReturnValue(client);

    const res = await request(makeApp()).get(`/api/v1/exports/${JOB_UUID}`);

    expect(res.status).toBe(200);
    expect(res.body.status).toBe("queued");
  });
});

describe("POST /exports: with targetRepo field", () => {
  beforeEach(() => { process.env.DATABASE_URL = "postgres://localhost/test"; });
  it.each(["owner/repo", "../repo", ".", "..", "repo?x=1", "repo#fragment", " "])(
    "rejects invalid repository destination %j before any database or queue work", async (targetRepo) => {
      // Page authorization passes; the repository name is what must be rejected.
      const client = makeClient({ rpcResult: { data: true, error: null } });
      createClientMock.mockReturnValue(client);
      const response = await request(makeApp()).post("/api/v1/exports")
        .set("Authorization", BEARER).send({ pageId: VALID_UUID, targetRepo });
      expect(response.status).toBe(400);
      expect(client.from).not.toHaveBeenCalled();
      expect(sendSpy).not.toHaveBeenCalled();
    },
  );

  it.each(["other-repo", null, undefined])(
    "rejects a target that does not match the protected column (%j)", async (githubRepoName) => {
      const client = makeClient({
        rpcResult: { data: true, error: null },
        tableResults: { pages_v2: { data: { github_repo_name: githubRepoName }, error: null } },
      });
      createClientMock.mockReturnValue(client);
      const response = await request(makeApp()).post("/api/v1/exports")
        .set("Authorization", BEARER).send({ pageId: VALID_UUID, targetRepo: "repo" });
      expect(response.status).toBe(403);
      expect(client.from).not.toHaveBeenCalledWith("export_jobs");
      expect(sendSpy).not.toHaveBeenCalled();
    },
  );

  it("fails closed when repository lookup fails", async () => {
    const client = makeClient({
      rpcResult: { data: true, error: null },
      tableResults: { pages_v2: { data: null, error: { message: "lookup failed" } } },
    });
    createClientMock.mockReturnValue(client);
    const response = await request(makeApp()).post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: VALID_UUID, targetRepo: "repo" });
    expect(response.status).toBe(500);
    expect(client.from).not.toHaveBeenCalledWith("export_jobs");
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("503s when a target repository is provided but the queue is unavailable", async () => {
    delete process.env.DATABASE_URL;
    createClientMock.mockReturnValue(
      makeClient({
        rpcResult: { data: true, error: null },
        tableResults: {
          export_jobs: { data: null, error: null },
          pages_v2: { data: { github_repo_name: "repo" }, error: null },
        },
      }),
    );

    const res = await request(makeApp())
      .post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: VALID_UUID, targetRepo: "repo" });

    expect(res.status).toBe(503);
    expect(res.body.jobId).toBeUndefined();
    expect(sendSpy).not.toHaveBeenCalled();
  });

  it("202s and enqueues job with pg-boss when targetRepo is set and DATABASE_URL is present", async () => {
    process.env.DATABASE_URL = "postgres://localhost/test";
    createClientMock.mockReturnValue(
      makeClient({
        rpcResult: { data: true, error: null },
        tableResults: {
          export_jobs: { data: null, error: null },
          pages_v2: { data: { github_repo_name: "repo" }, error: null },
        },
      }),
    );

    const res = await request(makeApp())
      .post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: VALID_UUID, targetRepo: "repo" });

    expect(res.status).toBe(202);
    expect(res.body.hasTargetRepo).toBe(true);
    expect(sendSpy).toHaveBeenCalledWith("generate-export", { jobId: res.body.jobId });
  });

  it("uses the protected configured repository when a collaborator omits targetRepo", async () => {
    const client = makeClient({
      rpcResult: { data: true, error: null },
      tableResults: {
        export_jobs: { data: null, error: null },
        pages_v2: { data: { github_repo_name: "admin-repo" }, error: null },
      },
    });
    createClientMock.mockReturnValue(client);

    const res = await request(makeApp())
      .post("/api/v1/exports")
      .set("Authorization", BEARER)
      .send({ pageId: VALID_UUID });

    expect(res.status).toBe(202);
    expect(res.body.hasTargetRepo).toBe(true);
    const exportCall = client.from.mock.calls.findIndex(([table]) => table === "export_jobs");
    const builder = client.from.mock.results[exportCall]!.value as {
      insert: ReturnType<typeof vi.fn>;
    };
    expect(builder.insert).toHaveBeenCalledWith(expect.objectContaining({
      target_repo: "admin-repo",
    }));
  });
});
