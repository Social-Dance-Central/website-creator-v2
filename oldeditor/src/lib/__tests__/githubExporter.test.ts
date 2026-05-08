import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ── Hoisted mock variables ──────────────────────────────────────────────────

const { mockGetSession, mockFrom } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockFrom: vi.fn(),
}));

// ── Mocks ───────────────────────────────────────────────────────────────────

vi.mock("@/lib/supabase/externalClient", () => ({
  supabase: {
    auth: { getSession: mockGetSession },
    from: mockFrom,
  },
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_ANON_KEY: "test-anon-key",
}));

// ── Imports (after mocks) ───────────────────────────────────────────────────

import { exportToGitHub } from "@/lib/githubExporter";

// ── Helpers ─────────────────────────────────────────────────────────────────

function mockSupabaseQuery(data: any, error: any = null) {
  return {
    select: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({ data, error }),
        order: vi.fn().mockResolvedValue({ data: data ? [data] : [], error }),
        eq: vi.fn().mockReturnValue({
          order: vi.fn().mockResolvedValue({ data: data ? [data] : [], error }),
        }),
      }),
    }),
  };
}

function mockFetchResponses(...responses: Array<{ ok: boolean; status?: number; body?: any }>) {
  const fetchMock = vi.spyOn(globalThis, "fetch");
  for (const resp of responses) {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(resp.body ?? {}), {
        status: resp.status ?? (resp.ok ? 200 : 500),
        headers: { "Content-Type": "application/json" },
      }),
    );
  }
  return fetchMock;
}

const basePage = {
  id: "page-1",
  title: "Test Page",
  canonical_url: "https://example.com",
  favicon: "",
  og_image: "",
  sections: [],
};

// ── Test Suite ──────────────────────────────────────────────────────────────

describe("exportToGitHub", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns error when not logged in", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });

    const result = await exportToGitHub({
      pageId: "page-1",
      repoName: "my-repo",
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/logged in/i);
  });

  it("returns error when page is not found", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });
    mockFrom.mockReturnValue(
      mockSupabaseQuery(null, { message: "Not found" }),
    );

    const result = await exportToGitHub({
      pageId: "missing-page",
      repoName: "my-repo",
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not found/i);
  });

  it("fetches page and blog data from supabase", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    // First call = pages table, second call = blog_posts table
    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery({ id: "blog-1", title: "Post" }));

    mockFetchResponses(
      {
        ok: true,
        body: {
          success: true,
          exportId: "exp-1",
          fileCount: 2,
          mediaFileCount: 0,
        },
      },
      {
        ok: true,
        body: {
          success: true,
          commitSha: "sha-abc",
          commitUrl: "https://github.com/owner/repo/commit/sha-abc",
        },
      },
    );

    await exportToGitHub({ pageId: "page-1", repoName: "my-repo" });

    expect(mockFrom).toHaveBeenCalledWith("pages");
    expect(mockFrom).toHaveBeenCalledWith("blog_posts");
  });

  it("calls generate-webapp then github-push", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery(null));

    const fetchMock = mockFetchResponses(
      {
        ok: true,
        body: {
          success: true,
          exportId: "exp-1",
          fileCount: 3,
          mediaFileCount: 1,
        },
      },
      {
        ok: true,
        body: {
          success: true,
          commitSha: "sha-xyz",
          commitUrl: "https://github.com/owner/repo/commit/sha-xyz",
        },
      },
    );

    await exportToGitHub({ pageId: "page-1", repoName: "my-repo" });

    // First fetch = generate-webapp
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/generate-webapp",
      expect.objectContaining({ method: "POST" }),
    );
    // Second fetch = github-push
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/github-push",
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("returns commitUrl on success", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery(null));

    mockFetchResponses(
      {
        ok: true,
        body: { success: true, exportId: "exp-1", fileCount: 1, mediaFileCount: 0 },
      },
      {
        ok: true,
        body: {
          success: true,
          commitUrl: "https://github.com/owner/repo/commit/sha-111",
        },
      },
    );

    const result = await exportToGitHub({ pageId: "page-1", repoName: "my-repo" });

    expect(result.success).toBe(true);
    expect(result.commitUrl).toBe("https://github.com/owner/repo/commit/sha-111");
  });

  it("handles generate-webapp failure", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery(null));

    mockFetchResponses({
      ok: false,
      status: 500,
      body: { error: "Generation failed" },
    });

    const result = await exportToGitHub({ pageId: "page-1", repoName: "my-repo" });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Generation failed/);
  });

  it("handles github-push failure", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery(null));

    mockFetchResponses(
      {
        ok: true,
        body: { success: true, exportId: "exp-1", fileCount: 1, mediaFileCount: 0 },
      },
      { ok: false, status: 500, body: { error: "Push denied" } },
    );

    const result = await exportToGitHub({ pageId: "page-1", repoName: "my-repo" });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Push denied/);
  });

  it("calls onProgress throughout the flow", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery(null));

    mockFetchResponses(
      {
        ok: true,
        body: { success: true, exportId: "exp-1", fileCount: 1, mediaFileCount: 0 },
      },
      {
        ok: true,
        body: { success: true, commitUrl: "https://github.com/test/commit" },
      },
    );

    const onProgress = vi.fn();
    await exportToGitHub({
      pageId: "page-1",
      repoName: "my-repo",
      onProgress,
    });

    expect(onProgress).toHaveBeenCalled();
    const msgs = onProgress.mock.calls.map((c: any[]) => c[0]);
    expect(msgs.some((m: string) => m.toLowerCase().includes("fetch"))).toBe(true);
  });

  it("handles thrown errors", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery(null));

    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network down"));

    const result = await exportToGitHub({ pageId: "page-1", repoName: "my-repo" });

    expect(result.success).toBe(false);
    expect(result.error).toBe("Network down");
  });

  // --- Coverage for line 66-67: blog posts fetch error returns [] ---
  it("returns empty blog array when blog fetch fails", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    // pages query succeeds, blog_posts query fails
    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(
        mockSupabaseQuery(null, { message: "Blog fetch error" }),
      );

    mockFetchResponses(
      {
        ok: true,
        body: { success: true, exportId: "exp-1", fileCount: 1, mediaFileCount: 0 },
      },
      {
        ok: true,
        body: { success: true, commitUrl: "https://github.com/o/r/commit/abc" },
      },
    );

    const result = await exportToGitHub({ pageId: "page-1", repoName: "my-repo" });
    // Should succeed even if blog fetch fails (returns [])
    expect(result.success).toBe(true);
  });

  // --- Coverage for line 132: generate-webapp returns non-JSON error text ---
  it("handles generate-webapp failure with non-JSON error text", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery(null));

    // Return non-JSON body on failure
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("Internal Server Error", {
        status: 500,
        headers: { "Content-Type": "text/plain" },
      }),
    );

    const result = await exportToGitHub({ pageId: "page-1", repoName: "my-repo" });

    expect(result.success).toBe(false);
    expect(result.error).toContain("Internal Server Error");
  });

  // --- Coverage for line 139: generated.success is false ---
  it("returns error when generation response has success=false", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery(null));

    mockFetchResponses({
      ok: true,
      body: { success: false, errors: ["File generation timed out", "Missing template"] },
    });

    const result = await exportToGitHub({ pageId: "page-1", repoName: "my-repo" });

    expect(result.success).toBe(false);
    expect(result.error).toBe("File generation timed out, Missing template");
  });

  // --- Coverage for line 144: generated.errors with warnings ---
  it("logs warnings when generation has errors but success=true", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery(null));

    const consoleWarnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    mockFetchResponses(
      {
        ok: true,
        body: {
          success: true,
          exportId: "exp-1",
          fileCount: 1,
          mediaFileCount: 0,
          errors: ["Image download failed"],
        },
      },
      {
        ok: true,
        body: { success: true, commitUrl: "https://github.com/o/r/commit/abc" },
      },
    );

    const result = await exportToGitHub({ pageId: "page-1", repoName: "my-repo" });

    expect(result.success).toBe(true);
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      "Generation warnings:",
      ["Image download failed"],
    );
    consoleWarnSpy.mockRestore();
  });

  // --- Coverage for line 167: push response not ok, json fails ---
  it("handles push response failure with empty error", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery(null));

    const fetchMock = vi.spyOn(globalThis, "fetch");
    // generate-webapp success
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({
        success: true,
        exportId: "exp-1",
        fileCount: 1,
        mediaFileCount: 0,
      }), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
    // github-push returns 500 with non-JSON body → .json().catch(() => ({}))
    fetchMock.mockResolvedValueOnce(
      new Response("Server Failure", {
        status: 500,
        headers: { "Content-Type": "text/plain" },
      }),
    );

    const result = await exportToGitHub({ pageId: "page-1", repoName: "my-repo" });

    expect(result.success).toBe(false);
    expect(result.error).toBe("GitHub push failed");
  });

  // --- Coverage for line 174: push response ok but success=false ---
  it("handles push response success=false", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery(null));

    mockFetchResponses(
      {
        ok: true,
        body: { success: true, exportId: "exp-1", fileCount: 1, mediaFileCount: 0 },
      },
      {
        ok: true,
        body: { success: false, error: "Permission denied to push" },
      },
    );

    const result = await exportToGitHub({ pageId: "page-1", repoName: "my-repo" });

    expect(result.success).toBe(false);
    expect(result.error).toBe("Permission denied to push");
  });

  // --- Coverage for line 130: errorJson has no `error` property → fallback ---
  it("uses fallback message when generate-webapp error JSON has no error property", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery(null));

    mockFetchResponses({
      ok: false,
      status: 500,
      body: { success: false },
    });

    const result = await exportToGitHub({ pageId: "page-1", repoName: "my-repo" });

    expect(result.success).toBe(false);
    expect(result.error).toBe("Failed to generate files");
  });

  // --- Coverage for line 139: generated.success false without errors array → fallback ---
  it("uses fallback message when generation fails without errors array", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery(null));

    mockFetchResponses({
      ok: true,
      body: { success: false },
    });

    const result = await exportToGitHub({ pageId: "page-1", repoName: "my-repo" });

    expect(result.success).toBe(false);
    expect(result.error).toBe("Generation failed");
  });

  // --- Coverage for line 161: explicit commitMessage provided ---
  it("uses provided commitMessage instead of default", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery(null));

    const fetchMock = mockFetchResponses(
      {
        ok: true,
        body: { success: true, exportId: "exp-1", fileCount: 1, mediaFileCount: 0 },
      },
      {
        ok: true,
        body: { success: true, commitUrl: "https://github.com/o/r/commit/abc" },
      },
    );

    const result = await exportToGitHub({
      pageId: "page-1",
      repoName: "my-repo",
      commitMessage: "Deploy v2.0",
    });

    expect(result.success).toBe(true);

    // Verify the custom commit message was sent in the github-push request body
    const pushCall = fetchMock.mock.calls[1];
    const pushBody = JSON.parse(pushCall[1]!.body as string);
    expect(pushBody.commitMessage).toBe("Deploy v2.0");
  });

  // --- Coverage for line 174: push response ok, success=false, no error property → fallback ---
  it("uses fallback message when push fails without error property", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery(null));

    mockFetchResponses(
      {
        ok: true,
        body: { success: true, exportId: "exp-1", fileCount: 1, mediaFileCount: 0 },
      },
      {
        ok: true,
        body: { success: false },
      },
    );

    const result = await exportToGitHub({ pageId: "page-1", repoName: "my-repo" });

    expect(result.success).toBe(false);
    expect(result.error).toBe("Push failed");
  });

  // --- Coverage for line 188: non-Error thrown value → fallback "Export failed" ---
  it("returns fallback error when a non-Error value is thrown", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok" } },
    });

    mockFrom
      .mockReturnValueOnce(mockSupabaseQuery(basePage))
      .mockReturnValueOnce(mockSupabaseQuery(null));

    vi.spyOn(globalThis, "fetch").mockRejectedValue("something went wrong");

    const result = await exportToGitHub({ pageId: "page-1", repoName: "my-repo" });

    expect(result.success).toBe(false);
    expect(result.error).toBe("Export failed");
  });
});
