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
const { recordJobRetryMock } = vi.hoisted(() => ({ recordJobRetryMock: vi.fn() }));
const { generateWebappMock } = vi.hoisted(() => ({ generateWebappMock: vi.fn() }));
const { createZipFromFilesMock } = vi.hoisted(() => ({ createZipFromFilesMock: vi.fn() }));
const { S3SendMock } = vi.hoisted(() => ({ S3SendMock: vi.fn() }));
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
vi.mock("../../services/job-status.js", () => ({
  updateJobStatus: updateJobStatusMock,
  recordJobRetry: recordJobRetryMock,
  // Keep the REAL predicate — the point of the retry tests is its boundary.
  isFinalAttempt: (a?: { retryCount: number; retryLimit: number }) =>
    !a || a.retryCount >= a.retryLimit,
}));
vi.mock("../../services/webapp-generator.js", () => ({
  generateWebapp: generateWebappMock,
  // Mirrors the real implementation (which reads the validated worker env), so
  // toggling envMock.R2_ENDPOINT still switches the sink in these tests.
  isR2Configured: () => !!(envMock.R2_ENDPOINT && envMock.R2_ACCESS_KEY && envMock.R2_SECRET_KEY),
}));
vi.mock("../../services/zip-generator.js", () => ({
  createZipFromFiles: createZipFromFilesMock,
}));
// Mock the page adapter so rpcResponseToAppPage is a no-op passthrough —
// the worker calls it after the RPC to assemble the page object; we don't
// want to exercise that logic here, just the orchestration.
vi.mock("../../../shared/page-adapter.js", () => ({
  rpcResponseToAppPage: (rpc: unknown) => rpc as Record<string, unknown>,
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
const { rmSyncMock } = vi.hoisted(() => ({ rmSyncMock: vi.fn() }));
vi.mock("node:fs", () => ({
  mkdirSync: vi.fn(),
  rmSync: rmSyncMock,
  readFileSync: vi.fn(() => Buffer.from("media-bytes")),
}));

import { handleGenerateExport, contentTypeForPath } from "../generate-export.js";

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
  updateJobStatusMock.mockResolvedValue(undefined);
  recordJobRetryMock.mockResolvedValue(undefined);
  S3SendMock.mockResolvedValue({});
  createZipFromFilesMock.mockResolvedValue("exports/job-1/site.zip");
});

/** Every failing path now rethrows (C6) — assert the status, swallow the throw. */
async function runExpectingFailure(
  ...args: Parameters<typeof handleGenerateExport>
): Promise<unknown> {
  return await handleGenerateExport(...args).then(
    () => { throw new Error("expected handleGenerateExport to reject"); },
    (err: unknown) => err,
  );
}

describe("handleGenerateExport: job row not found", () => {
  it("marks job as failed when export_jobs row is missing", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({ jobRow: null, jobErr: { message: "not found" } }),
    );
    generateWebappMock.mockResolvedValue(makeWebappResult());

    await runExpectingFailure("job-1");

    // First call → generating; last call → failed
    expect(updateJobStatusMock).toHaveBeenCalledWith("job-1", "generating");
    const calls = updateJobStatusMock.mock.calls;
    const lastCall = calls[calls.length - 1];
    expect(lastCall?.[1]).toBe("failed");
    expect(lastCall?.[2]).toMatchObject({ error: expect.stringContaining("not found") as unknown });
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
      await runExpectingFailure("job-tampered-target", enqueuePushMock);
      expect(generateWebappMock).not.toHaveBeenCalled();
      expect(S3SendMock).not.toHaveBeenCalled();
      expect(enqueuePushMock).not.toHaveBeenCalled();
      expect(updateJobStatusMock).toHaveBeenLastCalledWith(
        "job-tampered-target", "failed", { error: "Repository is not configured for this page" },
      );
    },
  );

  it.each(["owner/repo", "../repo", "repo?x=1", ""])(
    "rejects an invalid queued repository value %j before generation", async (targetRepo) => {
      createClientMock.mockReturnValue(makeDefaultSupabase({
        jobRow: { page_id: "page-1", user_id: "user-1", target_repo: targetRepo },
      }));
      await runExpectingFailure("job-invalid-target", enqueuePushMock);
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

    await runExpectingFailure("job-mutated", enqueuePushMock);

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
        error: expect.stringContaining("authorization denied") as unknown,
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

    await runExpectingFailure("job-authz-error");

    expect(supabase.rpc).not.toHaveBeenCalledWith("get_full_page_service", expect.anything());
    expect(generateWebappMock).not.toHaveBeenCalled();
    expect(updateJobStatusMock).toHaveBeenLastCalledWith(
      "job-authz-error",
      "failed",
      expect.objectContaining({
        error: expect.stringContaining("authorization unavailable") as unknown,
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

    await runExpectingFailure("job-rpc-fail");

    expect(updateJobStatusMock).toHaveBeenCalledWith("job-rpc-fail", "generating");
    const calls = updateJobStatusMock.mock.calls;
    const last = calls[calls.length - 1];
    expect(last?.[1]).toBe("failed");
    expect(last?.[2]).toMatchObject({ error: expect.stringContaining("RPC boom") as unknown });
  });

  it("marks job as failed when get_full_page_service returns null data", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({ rpcData: null, rpcError: null }),
    );
    generateWebappMock.mockResolvedValue(makeWebappResult());

    await runExpectingFailure("job-null-page");

    const calls = updateJobStatusMock.mock.calls;
    const last = calls[calls.length - 1];
    expect(last?.[1]).toBe("failed");
    expect(last?.[2]).toMatchObject({ error: expect.stringContaining("Page not found") as unknown });
  });
});

describe("handleGenerateExport: webapp generation failure", () => {
  it("marks job as failed when generateWebapp returns success=false", async () => {
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(
      makeWebappResult({ success: false, errors: ["template error"] }),
    );

    await runExpectingFailure("job-gen-fail");

    const calls = updateJobStatusMock.mock.calls;
    const last = calls[calls.length - 1];
    expect(last?.[1]).toBe("failed");
    expect(last?.[2]).toMatchObject({ error: expect.stringContaining("template error") as unknown });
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
    await handleGenerateExport("job-push-no-cb");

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
  it("skips R2 upload and uses file paths as uploadedKeys fallback", async () => {
    // Remove R2 creds
    const savedEndpoint = envMock.R2_ENDPOINT;
    envMock.R2_ENDPOINT = undefined;

    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(
      makeWebappResult({ files: [makeInMemoryFile("out.html")] }),
    );

    await handleGenerateExport("job-no-r2");

    // S3 should never be called
    expect(S3SendMock).not.toHaveBeenCalled();

    // Job should still succeed ("generated")
    const calls = updateJobStatusMock.mock.calls;
    const generatedCall = calls.find((c) => c[1] === "generated");
    expect(generatedCall).toBeDefined();

    // Restore
    envMock.R2_ENDPOINT = savedEndpoint;
  });
});

// C4: a dropped upload used to leave the job "generated" with a manifest that
// silently omitted the files that never made it to R2 — a half-published site
// reported as a success.
describe("handleGenerateExport: a failed R2 upload fails the job", () => {
  it("never records 'generated' when any file upload fails", async () => {
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(
      makeWebappResult({ files: [makeInMemoryFile("a.html"), makeInMemoryFile("b.html")] }),
    );
    // First upload fails, second succeeds
    S3SendMock.mockRejectedValueOnce(new Error("S3 error")).mockResolvedValue({});

    const err = await runExpectingFailure("job-partial-r2");

    expect(String(err)).toMatch(/R2 upload failed for 1 of 2 files/);
    expect(updateJobStatusMock.mock.calls.some((c) => c[1] === "generated")).toBe(false);
    expect(updateJobStatusMock).toHaveBeenLastCalledWith(
      "job-partial-r2",
      "failed",
      expect.objectContaining({ error: expect.stringContaining("a.html: S3 error") as unknown }),
    );
  });

  it("fails the job when a media upload fails, naming the file", async () => {
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(
      makeWebappResult({
        files: [makeInMemoryFile("index.html")],
        mediaFiles: [{ path: "media/img.jpg", diskPath: "/tmp/x/media/img.jpg" }],
      }),
    );
    // The single text file succeeds; the media upload is the 2nd send.
    S3SendMock.mockResolvedValueOnce({}).mockRejectedValue(new Error("media boom"));

    const err = await runExpectingFailure("job-media-fail");

    expect(String(err)).toMatch(/media\/img\.jpg: media boom/);
    expect(updateJobStatusMock.mock.calls.some((c) => c[1] === "generated")).toBe(false);
  });

  it("builds ONE S3 client per job, not one per file", async () => {
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(
      makeWebappResult({
        files: [makeInMemoryFile("a.html"), makeInMemoryFile("b.html"), makeInMemoryFile("c.html")],
        mediaFiles: [{ path: "media/img.jpg", diskPath: "/tmp/x/media/img.jpg" }],
      }),
    );

    await handleGenerateExport("job-one-client");

    // Every PutObjectCommand goes through the same client instance.
    const receivers = new Set(S3SendMock.mock.instances);
    expect(S3SendMock.mock.calls.length).toBe(4);
    expect(receivers.size).toBe(1);
  });

  it("sends a valid image/jpeg content type for .jpg (never image/jpg)", async () => {
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(
      makeWebappResult({ files: [makeInMemoryFile("media/photo.jpg", "x", "base64")] }),
    );

    await handleGenerateExport("job-jpeg");

    const put = S3SendMock.mock.calls[0]?.[0] as { ContentType?: string };
    expect(put.ContentType).toBe("image/jpeg");
  });
});

describe("contentTypeForPath", () => {
  it.each([
    ["index.html", "text/html"],
    ["assets/app.css", "text/css"],
    ["assets/app.js", "application/javascript"],
    ["prerender.mjs", "application/javascript"],
    ["src/App.tsx", "text/plain"],
    ["package.json", "application/json"],
    ["public/sitemap.xml", "application/xml"],
    ["public/robots.txt", "text/plain"],
    // The old text-file ladder emitted the INVALID "image/jpg" here.
    ["media/photo.jpg", "image/jpeg"],
    ["media/photo.JPEG", "image/jpeg"],
    ["media/logo.png", "image/png"],
    ["media/logo.webp", "image/webp"],
    ["media/anim.gif", "image/gif"],
    ["public/favicon.ico", "image/x-icon"],
    ["media/clip.mp4", "video/mp4"],
    ["site.zip", "application/octet-stream"],
    ["LICENSE", "application/octet-stream"],
  ])("maps %s → %s", (path, expected) => {
    expect(contentTypeForPath(path)).toBe(expected);
  });
});

// A-25: the per-job scratch dir under tmpdir() leaked on every run.
describe("handleGenerateExport: temp directory cleanup", () => {
  it("removes the temp export dir after a successful run", async () => {
    createClientMock.mockReturnValue(makeDefaultSupabase());
    generateWebappMock.mockResolvedValue(makeWebappResult());

    await handleGenerateExport("job-cleanup-ok");

    expect(rmSyncMock).toHaveBeenCalledWith(
      expect.stringContaining("export-job-cleanup-ok"),
      { recursive: true, force: true },
    );
  });

  it("removes the temp export dir after a failure too", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({ rpcData: null, rpcError: { message: "boom" } }),
    );

    await runExpectingFailure("job-cleanup-fail");

    expect(rmSyncMock).toHaveBeenCalledWith(
      expect.stringContaining("export-job-cleanup-fail"),
      { recursive: true, force: true },
    );
  });
});

// C6: a retried job must not flash `failed` and then back to `generating`.
describe("handleGenerateExport: retry-aware status writes", () => {
  it("records a retry note instead of `failed` on a non-final attempt", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({ rpcData: null, rpcError: { message: "transient" } }),
    );

    await runExpectingFailure("job-retrying", undefined, { retryCount: 0, retryLimit: 3 });

    expect(updateJobStatusMock.mock.calls.some((c) => c[1] === "failed")).toBe(false);
    expect(recordJobRetryMock).toHaveBeenCalledWith(
      "job-retrying",
      expect.objectContaining({ retryCount: 0, retryLimit: 3 }),
    );
  });

  it("writes a terminal `failed` on the final attempt", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({ rpcData: null, rpcError: { message: "transient" } }),
    );

    await runExpectingFailure("job-last-try", undefined, { retryCount: 3, retryLimit: 3 });

    expect(recordJobRetryMock).not.toHaveBeenCalled();
    expect(updateJobStatusMock).toHaveBeenLastCalledWith(
      "job-last-try",
      "failed",
      expect.objectContaining({ error: expect.stringContaining("transient") as unknown }),
    );
  });

  it("still rethrows the ORIGINAL error when the status write also fails", async () => {
    createClientMock.mockReturnValue(
      makeDefaultSupabase({ rpcData: null, rpcError: { message: "original boom" } }),
    );
    updateJobStatusMock
      .mockResolvedValueOnce(undefined) // "generating"
      .mockRejectedValueOnce(new Error("status write down")); // "failed"

    const err = await runExpectingFailure("job-status-down");

    expect(String(err)).toMatch(/original boom/);
  });
});

describe("handleGenerateExport: blog posts fetched and passed to webapp", () => {
  it("passes blog rows to generateWebapp when blog_posts exist", async () => {
    const blogPosts = [{ id: "bp-1", slug: "post-1", published: true, page_id: "page-1" }];
    createClientMock.mockReturnValue(makeDefaultSupabase({ blogRows: blogPosts }));
    generateWebappMock.mockResolvedValue(makeWebappResult());

    await handleGenerateExport("job-blog");

    expect(generateWebappMock).toHaveBeenCalledWith(
      expect.objectContaining({ blogData: blogPosts }),
      expect.any(String),
    );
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
  });
});
