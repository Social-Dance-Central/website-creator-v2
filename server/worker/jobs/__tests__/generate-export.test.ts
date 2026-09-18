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
const { createZipFromFilesMock } = vi.hoisted(() => ({ createZipFromFilesMock: vi.fn() }));
const { createExportArtifactMock } = vi.hoisted(() => ({
  createExportArtifactMock: vi.fn().mockResolvedValue("exports/job-1/manifest.json"),
}));
const { S3SendMock } = vi.hoisted(() => ({ S3SendMock: vi.fn() }));
const { insertPageSnapshotMock } = vi.hoisted(() => ({
  insertPageSnapshotMock: vi.fn().mockResolvedValue(undefined),
}));
// The worker injects an enqueue callback (reusing its shared pg-boss pool)
// rather than the job opening its own pg-boss connection.
const { enqueuePushMock } = vi.hoisted(() => ({
  enqueuePushMock: vi.fn().mockResolvedValue(undefined),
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
vi.mock("../../services/zip-generator.js", () => ({
  createZipFromFiles: createZipFromFilesMock,
}));
vi.mock("../../services/export-artifact.js", () => ({
  createExportArtifact: createExportArtifactMock,
}));
vi.mock("../../../shared/page-snapshot.js", () => ({
  insertPageSnapshot: insertPageSnapshotMock,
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
vi.mock("@aws-sdk/client-s3", () => {
  // Must use function/class syntax so `new S3Client()` works as a constructor
  function S3ClientMock() {
    return { send: S3SendMock };
  }
  function PutObjectCommandMock(args: unknown) {
    return args;
  }
  return {
    S3Client: S3ClientMock,
    PutObjectCommand: PutObjectCommandMock,
  };
});
// Node fs — only mkdirSync matters for orchestration; readFileSync used by
// toExportFiles when mediaFiles are present.
vi.mock("node:fs", () => ({
  mkdirSync: vi.fn(),
  rmSync: vi.fn(),
  readFileSync: vi.fn(() => Buffer.from("media-bytes")),
}));

import { handleGenerateExport, contentTypeForPath } from "../generate-export.js";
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
  supabase.rpc.mockImplementation((...args: unknown[]) =>
    Promise.resolve(
      args[0] === "user_can_edit_page"
        ? { data: authzData, error: authzError }
        : { data: rpcData, error: rpcError },
    ),
  );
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
  S3SendMock.mockResolvedValue({});
  createZipFromFilesMock.mockResolvedValue("exports/job-1/site.zip");
  createExportArtifactMock.mockResolvedValue("exports/job-1/manifest.json");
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
      await expect(handleGenerateExport("job-tampered-target", enqueuePushMock)).rejects.toThrow(
        "Repository is not configured for this page",
      );
      expect(generateWebappMock).not.toHaveBeenCalled();
      expect(S3SendMock).not.toHaveBeenCalled();
      expect(enqueuePushMock).not.toHaveBeenCalled();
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
      await expect(handleGenerateExport("job-invalid-target", enqueuePushMock)).rejects.toThrow();
      expect(generateWebappMock).not.toHaveBeenCalled();
      expect(enqueuePushMock).not.toHaveBeenCalled();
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

    await expect(handleGenerateExport("job-mutated", enqueuePushMock)).rejects.toThrow(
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

describe("handleGenerateExport: success without target_repo", () => {
  it("marks job as generated and does not enqueue a push-to-github job", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({
        jobRow: { page_id: "page-1", target_repo: null, user_id: "user-1" },
      }),
    );
    generateWebappMock.mockResolvedValue(makeWebappResult({ files: [makeInMemoryFile()] }));

    await handleGenerateExport("job-ok-no-repo", enqueuePushMock);

    // Should reach "generated"
    expect(updateJobStatusMock).toHaveBeenCalledWith(
      "job-ok-no-repo",
      "generated",
      expect.objectContaining({ result: expect.objectContaining({ fileCount: 1 }) as unknown }),
    );
    // No target repo → the injected enqueue callback is never used.
    expect(enqueuePushMock).not.toHaveBeenCalled();
  });

  it("records a published-version snapshot of the assembled page (Phase 3)", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({
        jobRow: { page_id: "page-1", target_repo: null, user_id: "user-1" },
        rpcData: { ...FULL_PAGE_DATA, version: 42 },
      }),
    );
    generateWebappMock.mockResolvedValue(makeWebappResult({ files: [makeInMemoryFile()] }));

    await handleGenerateExport("job-snap-no-repo");

    expect(insertPageSnapshotMock).toHaveBeenCalledTimes(1);
    const [, params] = insertPageSnapshotMock.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(params).toMatchObject({ pageId: "page-1", createdBy: "user-1", version: 42 });
    // The snapshot content IS the assembled page fed to the generator.
    expect(params.content).toMatchObject({ id: "page-1", version: 42 });
  });

  it("does NOT snapshot when generation fails", async () => {
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(makeWebappResult({ success: false, errors: ["nope"] }));

    await expect(handleGenerateExport("job-gen-fail")).rejects.toThrow();

    expect(insertPageSnapshotMock).not.toHaveBeenCalled();
  });

  it("does NOT snapshot a successful export that still has to push to a repo (deferred to push)", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({
        jobRow: { page_id: "page-1", target_repo: "repo", user_id: "user-1" },
      }),
    );
    generateWebappMock.mockResolvedValue(makeWebappResult({ files: [makeInMemoryFile()] }));

    await handleGenerateExport("job-defer-snap", enqueuePushMock);

    expect(insertPageSnapshotMock).not.toHaveBeenCalled();
  });

  it("includes downloadUrl in the manifest when createZipFromFiles returns a key", async () => {
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(makeWebappResult({ files: [makeInMemoryFile()] }));
    createZipFromFilesMock.mockResolvedValue("exports/job-zip/site.zip");

    await handleGenerateExport("job-zip");

    const calls = updateJobStatusMock.mock.calls;
    const generatedCall = calls.find((c) => c[1] === "generated");
    expect(generatedCall).toBeDefined();
    const manifest = (generatedCall?.[2] as { result?: { downloadUrl?: string } })?.result;
    expect(manifest?.downloadUrl).toMatch(/exports\/job-zip\/site\.zip/);
  });

  it("omits downloadUrl from manifest when createZipFromFiles returns null", async () => {
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(makeWebappResult({ files: [makeInMemoryFile()] }));
    createZipFromFilesMock.mockResolvedValue(null);

    await handleGenerateExport("job-no-zip");

    const calls = updateJobStatusMock.mock.calls;
    const generatedCall = calls.find((c) => c[1] === "generated");
    const manifest = (generatedCall?.[2] as { result?: { downloadUrl?: string } })?.result;
    expect(manifest?.downloadUrl).toBeUndefined();
  });

  // R4 (nice-to-have): createZipFromFiles throwing used to be swallowed —
  // the job still succeeded (correctly, since the site itself already
  // uploaded), but the missing download link went unexplained. It must now
  // surface in the manifest's errors instead of vanishing silently.
  it("records a zip failure in manifest errors instead of swallowing it, without failing the job", async () => {
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(makeWebappResult({ files: [makeInMemoryFile()] }));
    createZipFromFilesMock.mockRejectedValue(new Error("R2 upload failed"));

    await expect(handleGenerateExport("job-zip-fail")).resolves.toBeUndefined();

    const calls = updateJobStatusMock.mock.calls;
    const generatedCall = calls.find((c) => c[1] === "generated");
    expect(generatedCall).toBeDefined();
    const manifest = (generatedCall?.[2] as { result?: { downloadUrl?: string; errors?: string[] } })?.result;
    expect(manifest?.downloadUrl).toBeUndefined();
    expect(manifest?.errors).toEqual(
      expect.arrayContaining([expect.stringContaining("Failed to create downloadable site.zip: R2 upload failed")]),
    );
  });
});

describe("handleGenerateExport: success with target_repo", () => {
  it("invokes the injected enqueue callback when target_repo is set", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({
        jobRow: { page_id: "page-1", target_repo: "repo", user_id: "user-1" },
      }),
    );
    generateWebappMock.mockResolvedValue(makeWebappResult({ files: [makeInMemoryFile()] }));

    await handleGenerateExport("job-push", enqueuePushMock);

    expect(enqueuePushMock).toHaveBeenCalledWith(
      expect.objectContaining({ jobId: "job-push", targetRepo: "repo" }),
    );
  });

  it("logs an error and skips the hand-off when no enqueue callback is injected", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({
        jobRow: { page_id: "page-1", target_repo: "repo", user_id: "user-1" },
      }),
    );
    generateWebappMock.mockResolvedValue(makeWebappResult({ files: [makeInMemoryFile()] }));
    loggerMock.error.mockClear();

    // Called without the second arg — the job should still reach "generated"
    // (never throw) but must not silently pretend it enqueued the push.
    await expect(handleGenerateExport("job-push-no-cb")).rejects.toThrow();

    const calls = updateJobStatusMock.mock.calls;
    const generatedCall = calls.find((c) => c[1] === "generated");
    expect(generatedCall).toBeDefined();
    expect(loggerMock.error).toHaveBeenCalledWith(
      expect.objectContaining({ targetRepo: "repo" }),
      expect.stringContaining("no enqueue function was provided"),
    );
  });
});

describe("handleGenerateExport: R2 not configured", () => {
  it("rejects when neither R2 nor a local durable sink is configured", async () => {
    envMock.R2_ENDPOINT = undefined;
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(makeWebappResult());
    await expect(handleGenerateExport("no-storage")).rejects.toThrow("Export storage is not configured");
    expect(S3SendMock).not.toHaveBeenCalled();
    expect(enqueuePushMock).not.toHaveBeenCalled();
  });
});

describe("handleGenerateExport: required upload failures", () => {
  it("rejects and does not publish a partial site", async () => {
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(makeWebappResult());
    S3SendMock.mockRejectedValue(new Error("R2 unavailable"));
    await expect(handleGenerateExport("job-upload-fail", enqueuePushMock)).rejects.toThrow("R2 unavailable");
    expect(updateJobStatusMock).not.toHaveBeenCalledWith("job-upload-fail", "generated", expect.anything());
    expect(enqueuePushMock).not.toHaveBeenCalled();
  });
});

describe("handleGenerateExport: blog posts fetched and passed to webapp", () => {
  it("publishes only public posts to the site while preserving every post in full-page.json", async () => {
    const published = { id: "bp-1", slug: "post-1", published: true, page_id: "page-1" };
    const draft = { id: "bp-2", slug: "draft-1", published: false, page_id: "page-1" };
    const blogPosts = [published, draft];
    createClientMock.mockReturnValue(makeDefaultSupabase({
      blogRows: blogPosts,
      jobRow: { page_id: "page-1", target_repo: "repo", user_id: "user-1" },
    }));
    generateWebappMock.mockResolvedValue(makeWebappResult());

    await handleGenerateExport("job-blog", enqueuePushMock);

    expect(generateWebappMock).toHaveBeenCalledWith(
      expect.objectContaining({ blogData: [published] }),
      expect.any(String),
    );
    const artifactFiles = createExportArtifactMock.mock.calls[0]?.[1] as Array<{
      path: string;
      content: string;
    }>;
    const fullPageFile = artifactFiles.find((file) => file.path === "full-page.json");
    expect(fullPageFile).toBeDefined();
    const payload = JSON.parse(fullPageFile!.content) as {
      kind: string;
      blogPosts: unknown[];
    };
    expect(payload.kind).toBe("full-page-v2");
    expect(payload.blogPosts).toEqual(blogPosts);
    const generated = updateJobStatusMock.mock.calls.find((call) => call[1] === "generated");
    expect((generated?.[2] as { result?: { uploadedKeys?: string[] } }).result?.uploadedKeys)
      .toContain("exports/job-blog/full-page.json");
  });
});

describe("handleGenerateExport: media files handled", () => {
  it("uploads disk media files to R2 and includes their keys in the manifest", async () => {
    const mediaFile = { path: "media/img.jpg", diskPath: "/tmp/export-job-media/media/img.jpg" };
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(
      makeWebappResult({ files: [makeInMemoryFile()], mediaFiles: [mediaFile] }),
    );
    S3SendMock.mockResolvedValue({});

    await handleGenerateExport("job-media");

    const calls = updateJobStatusMock.mock.calls;
    const generatedCall = calls.find((c) => c[1] === "generated");
    const manifest = (generatedCall?.[2] as { result?: { mediaFileCount?: number } })?.result;
    expect(manifest?.mediaFileCount).toBe(1);
    // Both upload paths run through the one contentTypeForPath table, so a .jpg
    // is uploaded as the valid image/jpeg (never the old inline `image/jpg`).
    const contentTypes = S3SendMock.mock.calls.map((c) => (c[0] as { ContentType?: string }).ContentType);
    expect(contentTypes).toContain("image/jpeg");
    expect(contentTypes).not.toContain("image/jpg");
  });
});

// C4: the in-memory files and the on-disk media files used to carry two separate
// inline Content-Type ladders. The text one derived image types from the raw
// extension, so every uploaded `.jpg` went to R2 as the INVALID `image/jpg`
// while the media ladder (correctly) said `image/jpeg` for the same file.
describe("contentTypeForPath", () => {
  it.each([
    ["index.html", "text/html"],
    ["assets/app.css", "text/css"],
    ["assets/app.js", "application/javascript"],
    ["prerender.mjs", "application/javascript"],
    ["src/App.tsx", "text/plain"],
    ["data/page.json", "application/json"],
    ["sitemap.xml", "application/xml"],
    ["robots.txt", "text/plain"],
    ["media/photo.jpg", "image/jpeg"],
    ["media/photo.JPEG", "image/jpeg"],
    ["media/logo.png", "image/png"],
    ["media/hero.webp", "image/webp"],
    ["media/anim.gif", "image/gif"],
    ["media/icon.svg", "image/svg+xml"],
    ["favicon.ico", "image/x-icon"],
    ["media/clip.mp4", "video/mp4"],
    ["media/clip.webm", "video/webm"],
  ])("maps %s to %s", (path, expected) => {
    expect(contentTypeForPath(path)).toBe(expected);
  });

  it("never emits the invalid image/jpg type", () => {
    expect(contentTypeForPath("media/photo.jpg")).not.toBe("image/jpg");
  });

  it("falls back to application/octet-stream for unknown extensions", () => {
    expect(contentTypeForPath("archive.tar.zst")).toBe("application/octet-stream");
    expect(contentTypeForPath("LICENSE")).toBe("application/octet-stream");
  });

});
