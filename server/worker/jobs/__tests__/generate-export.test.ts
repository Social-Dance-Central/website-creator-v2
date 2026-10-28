// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeSupabaseClient } from "../../../test/supabase-mock.js";

// ── Hoisted mocks (vi.hoisted runs before imports) ───────────────────────────

const { envMock } = vi.hoisted(() => ({
  envMock: {
    VITE_SUPABASE_URL: "https://test.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "svc-key",
    VITE_SUPABASE_PUBLISHABLE_KEY: "anon-key",
    R2_ENDPOINT: "https://r2.example.com",
    R2_ACCESS_KEY: "access",
    R2_SECRET_KEY: "secret",
    R2_EXPORTS_BUCKET: "exports",
    DATABASE_URL: undefined as string | undefined,
  } as Record<string, string | undefined>,
}));

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));
const { updateJobStatusMock } = vi.hoisted(() => ({ updateJobStatusMock: vi.fn() }));
const { generateWebappMock } = vi.hoisted(() => ({ generateWebappMock: vi.fn() }));
const { selfHealMock } = vi.hoisted(() => ({ selfHealMock: vi.fn() }));
vi.mock("../../services/variant-self-heal.js", () => ({ selfHealImageVariants: selfHealMock }));
// generate-export now pushes in-process (no R2 round-trip), calling
// handlePushToGitHub directly with the materialised ExportFile[] payload.
const { handlePushToGitHubMock } = vi.hoisted(() => ({
  handlePushToGitHubMock: vi.fn().mockResolvedValue("https://github.com/owner/repo/commit/abc"),
}));

// Capture structured logger calls (the job logs via getLogger(), not console).
const { loggerMock } = vi.hoisted(() => {
  const l = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
    child: () => l,
  };
  return { loggerMock: l };
});
vi.mock("../../../shared/logger.js", () => ({
  getLogger: () => loggerMock,
  setRootLogger: () => loggerMock,
  runWithLogger: (_bindings: unknown, fn: () => unknown) => fn(),
}));

vi.mock("../../../worker/config/env.js", () => ({ env: envMock }));
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));
vi.mock("../../services/job-status.js", () => ({ updateJobStatus: updateJobStatusMock }));
// isR2Configured lives beside generateWebapp so the sink decision here and the
// media-embedding decision there can never disagree; keep the stub reading the
// same envMock the tests mutate.
vi.mock("../../services/webapp-generator.js", () => ({
  generateWebapp: generateWebappMock,
  isR2Configured: () => !!(envMock.R2_ENDPOINT && envMock.R2_ACCESS_KEY && envMock.R2_SECRET_KEY),
}));
vi.mock("../push-to-github.js", () => ({
  handlePushToGitHub: handlePushToGitHubMock,
}));
// Mock the page adapter so rpcResponseToAppPage is a no-op passthrough —
// the worker calls it after the RPC to assemble the page object; we don't
// want to exercise that logic here, just the orchestration.
vi.mock("../../../shared/page-adapter.js", () => ({
  rpcResponseToAppPage: (rpc: unknown) => rpc as Record<string, unknown>,
  serializeFullPageExport: (page: unknown, blogPosts: unknown[]) => JSON.stringify({
    version: 1,
    kind: "full-page-v2",
    page,
    blogPosts,
  }, null, 2),
}));
// Node fs — only mkdirSync matters for orchestration; readFileSync reads media
// off disk (as base64) into the in-memory push payload when mediaFiles present.
vi.mock("node:fs", () => ({
  mkdirSync: vi.fn(),
  rmSync: vi.fn(),
  readFileSync: vi.fn(() => Buffer.from("media-bytes")),
}));

import { handleGenerateExport } from "../generate-export.js";
import { userFacingJobError, isNonRetryableJobError } from "../../../shared/job-errors.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

const FULL_PAGE_DATA = {
  page: { github_repo_name: "repo" },
  id: "page-1",
  title: "Test Page",
  sections: [],
  theme: null,
  blog_posts: [],
};

function makeInMemoryFile(
  path = "index.html",
  content = "<h1>Hello</h1>",
  encoding: "utf8" | "base64" = "utf8",
) {
  return { path, content, encoding };
}

function makeDefaultSupabase({
  jobRow = { page_id: "page-1", target_repo: null, user_id: "user-1" },
  jobErr = null,
  authzData = true,
  authzError = null,
  rpcData = FULL_PAGE_DATA,
  rpcError = null,
  blogRows = [] as unknown[],
}: {
  jobRow?: { page_id: string; target_repo: string | null; user_id: string } | null;
  jobErr?: { message: string } | null;
  authzData?: boolean | null;
  authzError?: { message: string } | null;
  rpcData?: unknown;
  rpcError?: { message: string } | null;
  blogRows?: unknown[];
} = {}) {
  const supabase = makeSupabaseClient({
    tableResults: {
      export_jobs: { data: jobRow, error: jobErr },
      blog_posts: { data: blogRows, error: null },
    },
  });
  // Production code always chains `.abortSignal(...)` on the rpc() builder (see
  // DATA_PLANE_TIMEOUT_MS in generate-export.ts); mirror the shape used by
  // server/worker/services/media-job-access.ts's test double. `abortSignal`
  // itself is a spy so tests can assert it was called with a real AbortSignal.
  supabase.rpc.mockImplementation((...args: unknown[]) => ({
    abortSignal: vi.fn(() => Promise.resolve(
      args[0] === "user_can_edit_page"
        ? { data: authzData, error: authzError }
        : { data: rpcData, error: rpcError },
    )),
  }));
  return supabase;
}

function makeWebappResult(
  opts: { success?: boolean; files?: unknown[]; mediaFiles?: unknown[]; errors?: string[] } = {},
) {
  return {
    success: opts.success ?? true,
    files: opts.files ?? [makeInMemoryFile()],
    mediaFiles: opts.mediaFiles ?? [],
    errors: opts.errors ?? [],
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  envMock.R2_ENDPOINT = "https://r2.example.com";
  envMock.R2_ACCESS_KEY = "access";
  envMock.R2_SECRET_KEY = "secret";
  updateJobStatusMock.mockResolvedValue(undefined);
  handlePushToGitHubMock.mockResolvedValue("https://github.com/owner/repo/commit/abc");
});

describe("handleGenerateExport: job row not found", () => {
  it("marks job as failed when export_jobs row is missing", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({ jobRow: null, jobErr: { message: "not found" } }),
    );
    generateWebappMock.mockResolvedValue(makeWebappResult());

    await expect(handleGenerateExport("job-1")).rejects.toThrow("not found");

    // First call → generating; last call → failed
    expect(updateJobStatusMock).toHaveBeenCalledWith("job-1", "generating");
    const calls = updateJobStatusMock.mock.calls;
    const lastCall = calls[calls.length - 1];
    expect(lastCall?.[1]).toBe("failed");
    // Raw "not found" is logged (and rethrown, asserted above); the persisted
    // message is the generic user-safe one.
    expect(lastCall?.[2]).toMatchObject({ error: userFacingJobError(true) });
  });

  // W-R1: `jobErr` is `{message}|null`; if both `jobRow` and `jobErr` come back
  // null (e.g. `.single()` resolving with no row and no PostgREST error), the
  // old `jobErr.message` access threw a bare TypeError instead of
  // NonRetryableJobError. isNonRetryableJobError(err) was then false, so the
  // job burned all 3 pg-boss retries and dead-lettered instead of failing fast
  // as "failed" on the first attempt.
  it("throws NonRetryableJobError (not a TypeError) when both the row and the error are null", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({ jobRow: null, jobErr: null }),
    );
    generateWebappMock.mockResolvedValue(makeWebappResult());

    let caught: unknown;
    try {
      await handleGenerateExport("job-null-both");
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(Error);
    expect(isNonRetryableJobError(caught)).toBe(true);
    expect((caught as Error).message).toContain("no row returned");

    const calls = updateJobStatusMock.mock.calls;
    const lastCall = calls[calls.length - 1];
    expect(lastCall?.[1]).toBe("failed");
  });
});

describe("handleGenerateExport: authorization", () => {
  it.each(["other-repo", null, undefined])(
    "rejects tampered targets and ignores JSONB repository settings (%j)", async (protectedRepo) => {
      createClientMock.mockReturnValue(makeDefaultSupabase({
        jobRow: { page_id: "page-1", user_id: "user-1", target_repo: "repo" },
        rpcData: {
          ...FULL_PAGE_DATA,
          page: { github_repo_name: protectedRepo },
          settings: { settings: { github_repo_name: "repo" } },
        },
      }));
      await expect(handleGenerateExport("job-tampered-target")).rejects.toThrow(
        "Repository is not configured for this page",
      );
      expect(generateWebappMock).not.toHaveBeenCalled();
      expect(handlePushToGitHubMock).not.toHaveBeenCalled();
      expect(updateJobStatusMock).toHaveBeenLastCalledWith(
        "job-tampered-target", "failed", { error: userFacingJobError(true) },
      );
    },
  );

  it.each(["owner/repo", "../repo", "repo?x=1", ""])(
    "rejects an invalid queued repository value %j before generation", async (targetRepo) => {
      createClientMock.mockReturnValue(makeDefaultSupabase({
        jobRow: { page_id: "page-1", user_id: "user-1", target_repo: targetRepo },
      }));
      await expect(handleGenerateExport("job-invalid-target")).rejects.toThrow();
      expect(generateWebappMock).not.toHaveBeenCalled();
      expect(handlePushToGitHubMock).not.toHaveBeenCalled();
      expect(updateJobStatusMock).toHaveBeenLastCalledWith(
        "job-invalid-target", "failed", expect.objectContaining({ error: expect.any(String) }),
      );
    },
  );

  it("fails before reading page data when the queued job page is not editable by its user", async () => {
    const supabase = makeDefaultSupabase({
      jobRow: { page_id: "victim-page", target_repo: "attacker-repo", user_id: "attacker" },
      authzData: false,
    });
    createClientMock.mockReturnValue(supabase);
    generateWebappMock.mockResolvedValue(makeWebappResult());

    await expect(handleGenerateExport("job-mutated")).rejects.toThrow(
      "authorization denied",
    );

    expect(supabase.rpc).toHaveBeenCalledWith("user_can_edit_page", {
      p_page_id: "victim-page",
      p_user_id: "attacker",
    });
    expect(supabase.rpc).not.toHaveBeenCalledWith("get_full_page_service", expect.anything());
    expect(generateWebappMock).not.toHaveBeenCalled();
    expect(updateJobStatusMock).toHaveBeenLastCalledWith(
      "job-mutated",
      "failed",
      expect.objectContaining({
        error: userFacingJobError(true),
      }),
    );
  });

  it("fails closed when the worker authorization RPC errors", async () => {
    const supabase = makeDefaultSupabase({
      authzData: null,
      authzError: { message: "authorization unavailable" },
    });
    createClientMock.mockReturnValue(supabase);
    generateWebappMock.mockResolvedValue(makeWebappResult());

    await expect(handleGenerateExport("job-authz-error")).rejects.toThrow("authorization unavailable");

    expect(supabase.rpc).not.toHaveBeenCalledWith("get_full_page_service", expect.anything());
    expect(generateWebappMock).not.toHaveBeenCalled();
    expect(updateJobStatusMock).toHaveBeenLastCalledWith(
      "job-authz-error",
      "queued",
      expect.objectContaining({
        error: userFacingJobError(false),
      }),
    );
  });
});

describe("handleGenerateExport: RPC failure", () => {
  it("marks job as failed when get_full_page_service returns an error", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({ rpcError: { message: "RPC boom" }, rpcData: null }),
    );
    generateWebappMock.mockResolvedValue(makeWebappResult());

    await expect(handleGenerateExport("job-rpc-fail")).rejects.toThrow("RPC boom");

    expect(updateJobStatusMock).toHaveBeenCalledWith("job-rpc-fail", "generating");
    const calls = updateJobStatusMock.mock.calls;
    const last = calls[calls.length - 1];
    expect(last?.[1]).toBe("queued");
    expect(last?.[2]).toMatchObject({ error: userFacingJobError(false) });
  });

  it("marks job as failed when get_full_page_service returns null data", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({ rpcData: null, rpcError: null }),
    );
    generateWebappMock.mockResolvedValue(makeWebappResult());

    await expect(handleGenerateExport("job-null-page")).rejects.toThrow("Page not found");

    const calls = updateJobStatusMock.mock.calls;
    const last = calls[calls.length - 1];
    expect(last?.[1]).toBe("failed");
    expect(last?.[2]).toMatchObject({ error: userFacingJobError(true) });
  });
});

describe("handleGenerateExport: failure status", () => {
  it("records a retryable failure as queued so the editor keeps polling while pg-boss retries", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({ rpcError: { message: "RPC boom" }, rpcData: null }),
    );

    await expect(handleGenerateExport("job-retry")).rejects.toThrow("RPC boom");

    expect(updateJobStatusMock).toHaveBeenLastCalledWith(
      "job-retry", "queued", expect.objectContaining({ error: userFacingJobError(false) }),
    );
  });

  it("records a permanent failure as failed immediately", async () => {
    createClientMock.mockReturnValue(makeDefaultSupabase({ authzData: false }));

    await expect(handleGenerateExport("job-permanent")).rejects.toThrow("authorization denied");

    expect(updateJobStatusMock).toHaveBeenLastCalledWith(
      "job-permanent", "failed", expect.objectContaining({ error: expect.any(String) as unknown }),
    );
  });

  it("still rethrows the original error when the failure status write itself fails", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({ rpcError: { message: "RPC boom" }, rpcData: null }),
    );
    updateJobStatusMock.mockImplementation((_id: string, status: string) =>
      status === "queued" ? Promise.reject(new Error("db down")) : Promise.resolve(undefined),
    );

    await expect(handleGenerateExport("job-db-down")).rejects.toThrow("RPC boom");
  });
});

describe("handleGenerateExport: webapp generation failure", () => {
  it("marks job as failed when generateWebapp returns success=false", async () => {
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(
      makeWebappResult({ success: false, errors: ["template error"] }),
    );

    await expect(handleGenerateExport("job-gen-fail")).rejects.toThrow("template error");

    const calls = updateJobStatusMock.mock.calls;
    const last = calls[calls.length - 1];
    expect(last?.[1]).toBe("failed");
    expect(last?.[2]).toMatchObject({ error: userFacingJobError(true) });
  });
});

describe("handleGenerateExport: image variant self-heal", () => {
  it("queues missing variants for the page as the publishing user", async () => {
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(makeWebappResult());
    selfHealMock.mockResolvedValue(1);
    const enqueueImageVariants = vi.fn();

    await handleGenerateExport("job-heal", { enqueueImageVariants });

    expect(selfHealMock).toHaveBeenCalledWith(expect.objectContaining({
      pageId: "page-1",
      userId: "user-1",
      enqueue: enqueueImageVariants,
      data: expect.objectContaining({ pageData: expect.objectContaining({ id: "page-1" }) }) as unknown,
    }));
  });

  it("never fails the publish when the self-heal fails, and is skipped without an enqueue", async () => {
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(makeWebappResult());
    selfHealMock.mockRejectedValue(new Error("R2 down"));
    await expect(handleGenerateExport("job-heal-fail", { enqueueImageVariants: vi.fn() })).resolves.toBeUndefined();
    expect(updateJobStatusMock).toHaveBeenCalledWith("job-heal-fail", "generated", expect.anything());

    selfHealMock.mockClear();
    await handleGenerateExport("job-no-deps");
    expect(selfHealMock).not.toHaveBeenCalled();
  });
});

describe("handleGenerateExport: success without target_repo", () => {
  it("marks job as generated (with a manifest and no uploadedKeys) and does not push", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({
        jobRow: { page_id: "page-1", target_repo: null, user_id: "user-1" },
      }),
    );
    generateWebappMock.mockResolvedValue(makeWebappResult({ files: [makeInMemoryFile()] }));

    await handleGenerateExport("job-ok-no-repo");

    // Should reach "generated" with fileCount/mediaFileCount and NO uploadedKeys
    // (nothing is staged to R2 anymore).
    expect(updateJobStatusMock).toHaveBeenCalledWith(
      "job-ok-no-repo",
      "generated",
      expect.objectContaining({
        result: expect.objectContaining({ fileCount: 1, mediaFileCount: 0 }) as unknown,
      }),
    );
    const generatedCall = updateJobStatusMock.mock.calls.find((c) => c[1] === "generated");
    const manifest = (generatedCall?.[2] as { result?: Record<string, unknown> })?.result;
    expect(manifest).not.toHaveProperty("uploadedKeys");
    // No target repo → the inline push is never invoked.
    expect(handlePushToGitHubMock).not.toHaveBeenCalled();
  });

  it("never emits a downloadUrl in the manifest", async () => {
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(makeWebappResult({ files: [makeInMemoryFile()] }));

    await handleGenerateExport("job-no-zip");

    const calls = updateJobStatusMock.mock.calls;
    const generatedCall = calls.find((c) => c[1] === "generated");
    expect(generatedCall).toBeDefined();
    const manifest = (generatedCall?.[2] as { result?: { downloadUrl?: string } })?.result;
    expect(manifest?.downloadUrl).toBeUndefined();
  });
});

describe("handleGenerateExport: success with target_repo", () => {
  it("pushes in-process with (jobId, targetRepo, ExportFile[]) when target_repo is set", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({
        jobRow: { page_id: "page-1", target_repo: "repo", user_id: "user-1" },
      }),
    );
    generateWebappMock.mockResolvedValue(makeWebappResult({ files: [makeInMemoryFile()] }));

    await handleGenerateExport("job-push");

    expect(handlePushToGitHubMock).toHaveBeenCalledWith(
      "job-push",
      "repo",
      expect.any(Array),
    );
    // The push payload carries ExportFile records with the "utf-8" encoding tag
    // (InMemoryFile's "utf8" is mapped to ExportFile's "utf-8").
    const files = handlePushToGitHubMock.mock.calls[0]?.[2] as Array<{
      path: string;
      content: string;
      encoding: string;
    }>;
    expect(files.some((f) => f.path === "index.html" && f.encoding === "utf-8")).toBe(true);
  });

  it("does not write a `generated` status for repo-targeted jobs (the push owns status)", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({
        jobRow: { page_id: "page-1", target_repo: "repo", user_id: "user-1" },
      }),
    );
    generateWebappMock.mockResolvedValue(makeWebappResult({ files: [makeInMemoryFile()] }));

    await handleGenerateExport("job-push-status");

    // The job itself only writes `generating`; handlePushToGitHub owns
    // pushing→done. It must never write `generated` for a repo-targeted job.
    const statuses = updateJobStatusMock.mock.calls.map((c) => c[1]);
    expect(statuses).toContain("generating");
    expect(statuses).not.toContain("generated");
    expect(handlePushToGitHubMock).toHaveBeenCalledWith("job-push-status", "repo", expect.any(Array));
  });
});

describe("handleGenerateExport: blog posts fetched and passed to webapp", () => {
  it("passes only published posts, newest first by published_at", async () => {
    const older = { id: "a", slug: "older", published: true, published_at: "2026-05-25T00:00:00Z", created_at: "2026-05-25T00:00:00Z" };
    const newest = { id: "b", slug: "newest", published: true, published_at: "2026-09-26T00:00:00Z", created_at: "2023-01-01T00:00:00Z" };
    const undated = { id: "c", slug: "undated", published: true, published_at: null, created_at: "2026-10-01T00:00:00Z" };
    const draft = { id: "d", slug: "draft", published: false, published_at: null, created_at: "2026-10-02T00:00:00Z" };
    createClientMock.mockReturnValue(makeDefaultSupabase({ blogRows: [older, undated, draft, newest] }));
    generateWebappMock.mockResolvedValue(makeWebappResult());

    await handleGenerateExport("job-blog-order");

    const blogData = (generateWebappMock.mock.calls[0]?.[0] as { blogData: Array<{ slug: string }> }).blogData;
    expect(blogData.map((p) => p.slug)).toEqual(["newest", "older", "undated"]);
  });

  it("publishes only public posts to the site while preserving every post in full-page.json", async () => {
    const published = { id: "bp-1", slug: "post-1", published: true, page_id: "page-1" };
    const draft = { id: "bp-2", slug: "draft-1", published: false, page_id: "page-1" };
    const blogPosts = [published, draft];
    createClientMock.mockReturnValue(makeDefaultSupabase({
      blogRows: blogPosts,
      jobRow: { page_id: "page-1", target_repo: "repo", user_id: "user-1" },
    }));
    generateWebappMock.mockResolvedValue(makeWebappResult());

    await handleGenerateExport("job-blog");

    expect(generateWebappMock).toHaveBeenCalledWith(
      expect.objectContaining({ blogData: [published] }),
      expect.any(String),
    );
    // The full-page.json recovery file (with EVERY post, drafts included) is part
    // of the in-memory push payload handed straight to handlePushToGitHub.
    const pushFiles = handlePushToGitHubMock.mock.calls[0]?.[2] as Array<{
      path: string;
      content: string;
      encoding: string;
    }>;
    const fullPageFile = pushFiles.find((file) => file.path === "full-page.json");
    expect(fullPageFile).toBeDefined();
    // Text files carry the ExportFile "utf-8" tag (not InMemoryFile's "utf8").
    expect(fullPageFile!.encoding).toBe("utf-8");
    const payload = JSON.parse(fullPageFile!.content) as {
      kind: string;
      blogPosts: unknown[];
    };
    expect(payload.kind).toBe("full-page-v2");
    expect(payload.blogPosts).toEqual(blogPosts);
  });
});

describe("handleGenerateExport: media files handled", () => {
  it("counts disk media files in the manifest for a no-repo job", async () => {
    const mediaFile = { path: "media/img.jpg", diskPath: "/tmp/export-job-media/media/img.jpg" };
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(
      makeWebappResult({ files: [makeInMemoryFile()], mediaFiles: [mediaFile] }),
    );

    await handleGenerateExport("job-media");

    const calls = updateJobStatusMock.mock.calls;
    const generatedCall = calls.find((c) => c[1] === "generated");
    const manifest = (generatedCall?.[2] as { result?: { mediaFileCount?: number } })?.result;
    expect(manifest?.mediaFileCount).toBe(1);
  });

  it("reads disk media into the push payload as base64 for a repo-targeted job", async () => {
    const mediaFile = { path: "media/img.jpg", diskPath: "/tmp/export-job-media/media/img.jpg" };
    createClientMock.mockReturnValue(
      makeDefaultSupabase({
        jobRow: { page_id: "page-1", target_repo: "repo", user_id: "user-1" },
      }),
    );
    generateWebappMock.mockResolvedValue(
      makeWebappResult({ files: [makeInMemoryFile()], mediaFiles: [mediaFile] }),
    );

    await handleGenerateExport("job-media-repo");

    const pushFiles = handlePushToGitHubMock.mock.calls[0]?.[2] as Array<{
      path: string;
      content: string;
      encoding: string;
    }>;
    const media = pushFiles.find((f) => f.path === "media/img.jpg");
    expect(media).toBeDefined();
    expect(media!.encoding).toBe("base64");
    // The node:fs mock returns Buffer.from("media-bytes"); read as base64.
    expect(media!.content).toBe(Buffer.from("media-bytes").toString("base64"));
  });
});

// M4: every Supabase query/RPC in this job must be bounded by a real
// AbortSignal (DATA_PLANE_TIMEOUT_MS) so a stalled Postgres/PostgREST call
// fails fast instead of holding the job open until pg-boss's 3600s
// expireInSeconds dispatches a second concurrent run of the same jobId.
describe("handleGenerateExport: data-plane timeout wiring", () => {
  it("chains a real AbortSignal onto the job-row fetch, both RPCs, and the blog_posts select", async () => {
    const supabase = makeDefaultSupabase();
    createClientMock.mockReturnValue(supabase);
    generateWebappMock.mockResolvedValue(makeWebappResult());

    await handleGenerateExport("job-abort-wiring");

    const fromCalls = supabase.from.mock.calls as unknown[][];
    const fromResults = supabase.from.mock.results as { value: { abortSignal: ReturnType<typeof vi.fn> } }[];
    const builderFor = (table: string) =>
      fromResults[fromCalls.findIndex((args) => args[0] === table)]?.value;

    expect(builderFor("export_jobs")!.abortSignal).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(builderFor("blog_posts")!.abortSignal).toHaveBeenCalledWith(expect.any(AbortSignal));

    const rpcResults = supabase.rpc.mock.results as { value: { abortSignal: ReturnType<typeof vi.fn> } }[];
    for (const { value } of rpcResults) {
      expect(value.abortSignal).toHaveBeenCalledWith(expect.any(AbortSignal));
    }
  });

  // The full-page assembly RPC gets a larger budget (PAGE_ASSEMBLY_TIMEOUT_MS,
  // 90s) than the cheap calls (DATA_PLANE_TIMEOUT_MS, 30s), so a genuinely large
  // site no longer aborts at 30s → burns 3 retries → dead-letters (Sentry
  // 150140134). AbortSignal is opaque, so assert the durations passed to
  // AbortSignal.timeout rather than inspecting the signals.
  it("gives the get_full_page_service assembly call a larger timeout than the other data-plane calls", async () => {
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout");
    try {
      const supabase = makeDefaultSupabase();
      createClientMock.mockReturnValue(supabase);
      generateWebappMock.mockResolvedValue(makeWebappResult());

      await handleGenerateExport("job-assembly-timeout");

      const durations = timeoutSpy.mock.calls.map((c) => c[0]);
      // The heavy assembly call → 90s; the cheap calls → 30s.
      expect(durations).toContain(90_000);
      expect(durations).toContain(30_000);
      expect(durations.filter((d) => d === 90_000)).toHaveLength(1);
    } finally {
      timeoutSpy.mockRestore();
    }
  });

  it("treats a stalled get_full_page_service call as retryable (queued), not permanent", async () => {
    const supabase = makeDefaultSupabase();
    // Simulate a stalled RPC: it never resolves on its own, only once its
    // AbortSignal deadline (DATA_PLANE_TIMEOUT_MS in production) fires — the
    // same shape a real hung Postgres/PostgREST call rejects with.
    supabase.rpc.mockImplementation((...args: unknown[]) => ({
      abortSignal: vi.fn((signal: AbortSignal) => {
        expect(signal).toBeInstanceOf(AbortSignal);
        if (args[0] === "user_can_edit_page") {
          return Promise.resolve({ data: true, error: null });
        }
        return new Promise((_resolve, reject) => {
          setTimeout(() => { reject(new Error("The operation was aborted")); }, 10);
        });
      }),
    }));
    createClientMock.mockReturnValue(supabase);
    generateWebappMock.mockResolvedValue(makeWebappResult());

    await expect(handleGenerateExport("job-stalled-rpc")).rejects.toThrow(/aborted/);

    const caught = await handleGenerateExport("job-stalled-rpc-2").catch((err: unknown) => err);
    expect(isNonRetryableJobError(caught)).toBe(false);

    const calls = updateJobStatusMock.mock.calls;
    const last = calls[calls.length - 1];
    expect(last?.[1]).toBe("queued");
    expect(last?.[2]).toMatchObject({ error: userFacingJobError(false) });
  });
});

