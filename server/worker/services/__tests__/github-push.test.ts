// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createHash } from "crypto";

// Mock fetch globally
const mockFetch = vi.fn();
vi.stubGlobal("fetch", async (...args: unknown[]) => {
  const response = await mockFetch(...args) as Omit<Partial<Response>, "headers"> & { headers?: Headers | { get: (name: string) => string | null } };
  if (response instanceof Response) return response;
  const body = response.json ? await response.json().catch(() => ({})) : {};
  const status = response.status ?? (response.ok === false ? 400 : 200);
  return new Response(status === 204 ? null : JSON.stringify(body), { status, statusText: response.statusText, headers: response.headers instanceof Headers ? response.headers : { ...(response.headers?.get("retry-after") ? { "retry-after": response.headers.get("retry-after")! } : {}) } });
});

import { pushToGitHub, type ExportFile } from "../github-push.js";

// Replicates github-push.ts computeGitBlobSha so we can populate the "existing
// tree" with SHAs that match the input files (i.e. simulate an unchanged repo).
function gitBlobSha(content: string, encoding: "utf-8" | "base64"): string {
  const raw =
    encoding === "base64" ? Buffer.from(content, "base64") : Buffer.from(content, "utf-8");
  const store = Buffer.concat([Buffer.from(`blob ${String(raw.length)}\0`), raw]);
  return createHash("sha1").update(store).digest("hex");
}

const makeFiles = (count = 3): ExportFile[] =>
  Array.from({ length: count }, (_, i) => ({
    path: `file${String(i)}.html`,
    content: `<h1>Page ${String(i)}</h1>`,
    encoding: "utf-8" as const,
  }));

const PARENT_SHA = "parent-sha-123";
const BASE_TREE_SHA = "base-tree-456";

/** Was a POST issued to the create-tree endpoint? */
function createTreeWasCalled(): boolean {
  return mockFetch.mock.calls.some(([url, opts]) => {
    const u = String(url);
    const method = (opts as RequestInit | undefined)?.method;
    // getExistingTree GETs /git/trees/<sha>; createTree POSTs to /git/trees.
    return u.includes("/git/trees") && method === "POST";
  });
}

describe("github-push: no-op push (all files unchanged)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  /**
   * Routes GitHub API calls so that the existing tree exactly matches the input
   * files. The unchanged-delta path should short-circuit BEFORE createTree.
   */
  function mockUnchangedRepo(files: ExportFile[]): void {
    const existingEntries = files.map((f) => ({
      path: f.path,
      sha: gitBlobSha(f.content, f.encoding),
      type: "blob",
    }));

    mockFetch.mockImplementation((url: string, opts?: RequestInit) => {
      const u = url;
      // checkRepoExists
      if (/\/repos\/[^/]+\/[^/]+$/.test(u)) {
        return Promise.resolve({ status: 200 } as Response);
      }
      // getBranchParentSha
      if (u.includes("/branches/")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ commit: { sha: PARENT_SHA } }),
        } as unknown as Response);
      }
      // getExistingTree → commit detail
      if (u.includes(`/git/commits/${PARENT_SHA}`)) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ tree: { sha: BASE_TREE_SHA } }),
        } as unknown as Response);
      }
      // getExistingTree → recursive tree
      if (u.includes(`/git/trees/${BASE_TREE_SHA}`) && opts?.method !== "POST") {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ tree: existingEntries }),
        } as unknown as Response);
      }
      throw new Error(`Unexpected fetch in no-op path: ${opts?.method ?? "GET"} ${u}`);
    });
  }

  it("returns success without creating a tree or commit", async () => {
    const files = makeFiles(3);
    mockUnchangedRepo(files);

    const result = await pushToGitHub({
      files,
      repoName: "test-repo",
      token: "mock-token",
      owner: "test-owner",
    });

    expect(result.success).toBe(true);
    expect(result.error).toBeUndefined();
    // No new commit was created — HEAD stays at the existing parent commit.
    expect(result.commitSha).toBe(PARENT_SHA);
    expect(result.fileCount).toBe(files.length);
    expect(result.commitUrl).toContain(PARENT_SHA);
    expect(result.repoUrl).toContain("test-owner/test-repo");
  });

  it("does NOT call createTree when nothing changed (no 422 path)", async () => {
    const files = makeFiles(3);
    mockUnchangedRepo(files);

    await pushToGitHub({
      files,
      repoName: "test-repo",
      token: "mock-token",
      owner: "test-owner",
    });

    expect(createTreeWasCalled()).toBe(false);
  });
});

describe("github-push: changed files still commit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uploads, creates a tree and commit when a file changed", async () => {
    const files = makeFiles(2);
    // index 0 unchanged, index 1 differs from the existing tree.
    const existingEntries = files.map((f, i) => ({
      path: f.path,
      sha: i === 1 ? "stale-sha-for-file1" : gitBlobSha(f.content, f.encoding),
      type: "blob",
    }));

    mockFetch.mockImplementation((url: string, opts?: RequestInit) => {
      const u = url;
      const method = opts?.method ?? "GET";
      if (/\/repos\/[^/]+\/[^/]+$/.test(u)) {
        return Promise.resolve({ status: 200 } as Response);
      }
      if (u.includes("/branches/")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ commit: { sha: PARENT_SHA } }),
        } as unknown as Response);
      }
      if (u.includes(`/git/commits/${PARENT_SHA}`)) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ tree: { sha: BASE_TREE_SHA } }),
        } as unknown as Response);
      }
      if (u.includes(`/git/trees/${BASE_TREE_SHA}`) && method !== "POST") {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ tree: existingEntries }),
        } as unknown as Response);
      }
      // Blob/tree/commit go through fetchWithRetry, which reads response.headers.
      const headers = { get: () => null };
      if (u.includes("/git/blobs") && method === "POST") {
        return Promise.resolve({
          ok: true,
          headers,
          json: () => Promise.resolve({ sha: "new-blob-sha" }),
        } as unknown as Response);
      }
      if (u.includes("/git/trees") && method === "POST") {
        return Promise.resolve({
          ok: true,
          headers,
          json: () => Promise.resolve({ sha: "new-tree-sha" }),
        } as unknown as Response);
      }
      if (u.includes("/git/commits") && method === "POST") {
        return Promise.resolve({
          ok: true,
          headers,
          json: () => Promise.resolve({ sha: "new-commit-sha" }),
        } as unknown as Response);
      }
      if (u.includes("/git/refs/heads/") && method === "PATCH") {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as unknown as Response);
      }
      throw new Error(`Unexpected fetch: ${method} ${u}`);
    });

    const result = await pushToGitHub({
      files,
      repoName: "test-repo",
      token: "mock-token",
      owner: "test-owner",
    });

    expect(result.success).toBe(true);
    expect(result.commitSha).toBe("new-commit-sha");
    expect(createTreeWasCalled()).toBe(true);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Guard-clause branches (no network calls)
// ─────────────────────────────────────────────────────────────────────────────

describe("github-push: input guard clauses", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("returns failure when files array is empty", async () => {
    const result = await pushToGitHub({
      files: [],
      repoName: "test-repo",
      token: "tok",
      owner: "owner",
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/No files provided/);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("returns failure when repoName is blank", async () => {
    const result = await pushToGitHub({
      files: makeFiles(1),
      repoName: "   ",
      token: "tok",
      owner: "owner",
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/No repoName provided/);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("returns failure when file count exceeds the 5000-entry limit", async () => {
    // Build a stub array with 5001 items without allocating real content
    const tooMany = Array.from({ length: 5001 }, (_, i) => ({
      path: `f${String(i)}.html`,
      content: "",
      encoding: "utf-8" as const,
    }));

    const result = await pushToGitHub({
      files: tooMany,
      repoName: "test-repo",
      token: "tok",
      owner: "owner",
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Too many files/);
    expect(result.fileCount).toBe(5001);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Repo-not-found path
// ─────────────────────────────────────────────────────────────────────────────

describe("github-push: repo does not exist", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("returns failure when checkRepoExists returns 404", async () => {
    mockFetch.mockResolvedValueOnce({ status: 404 } as Response);

    const result = await pushToGitHub({
      files: makeFiles(1),
      repoName: "missing-repo",
      token: "tok",
      owner: "owner",
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not found/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// getBranchParentSha failure
// ─────────────────────────────────────────────────────────────────────────────

describe("github-push: branch fetch failure", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("returns failure when the branch endpoint returns a non-ok response", async () => {
    mockFetch.mockImplementation((url: string) => {
      // checkRepoExists → 200
      if (/\/repos\/[^/]+\/[^/]+$/.test(url)) {
        return Promise.resolve({ status: 200 } as Response);
      }
      // getBranchParentSha → non-ok
      if (url.includes("/branches/")) {
        return Promise.resolve({
          ok: false,
          statusText: "Not Found",
          json: () => Promise.resolve({ message: "Branch not found" }),
        } as unknown as Response);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const result = await pushToGitHub({
      files: makeFiles(1),
      repoName: "test-repo",
      token: "tok",
      owner: "owner",
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Branch not found/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// blob creation failure
// ─────────────────────────────────────────────────────────────────────────────

describe("github-push: blob creation failure", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("returns failure when blob creation returns a non-ok response", async () => {
    mockFetch.mockImplementation((url: string, opts?: RequestInit) => {
      const method = opts?.method ?? "GET";

      if (/\/repos\/[^/]+\/[^/]+$/.test(url)) {
        return Promise.resolve({ status: 200 } as Response);
      }
      if (url.includes("/branches/")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ commit: { sha: PARENT_SHA } }),
        } as unknown as Response);
      }
      if (url.includes(`/git/commits/${PARENT_SHA}`)) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ tree: { sha: BASE_TREE_SHA } }),
        } as unknown as Response);
      }
      if (url.includes(`/git/trees/${BASE_TREE_SHA}`) && method !== "POST") {
        // Return an empty existing tree so all files need uploading
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ tree: [] }),
        } as unknown as Response);
      }
      // Blob upload fails
      if (url.includes("/git/blobs") && method === "POST") {
        return Promise.resolve({
          ok: false,
          statusText: "Unprocessable Entity",
          headers: { get: () => null },
          json: () => Promise.resolve({ message: "blob too large" }),
        } as unknown as Response);
      }
      throw new Error(`Unexpected fetch: ${method} ${url}`);
    });

    const result = await pushToGitHub({
      files: makeFiles(1),
      repoName: "test-repo",
      token: "tok",
      owner: "owner",
    });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/blob too large/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Custom branch / commit message
// ─────────────────────────────────────────────────────────────────────────────

describe("github-push: custom branch and commit message", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("pushes to the specified branch and uses the supplied commit message", async () => {
    const files = makeFiles(1);
    // Return stale SHA so the file needs uploading → commit is created
    const existingEntries = [{ path: files[0]!.path, sha: "stale-sha", type: "blob" }];

    mockFetch.mockImplementation((url: string, opts?: RequestInit) => {
      const method = opts?.method ?? "GET";

      if (/\/repos\/[^/]+\/[^/]+$/.test(url)) {
        return Promise.resolve({ status: 200 } as Response);
      }
      if (url.includes("/branches/deploy")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ commit: { sha: PARENT_SHA } }),
        } as unknown as Response);
      }
      if (url.includes(`/git/commits/${PARENT_SHA}`)) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ tree: { sha: BASE_TREE_SHA } }),
        } as unknown as Response);
      }
      if (url.includes(`/git/trees/${BASE_TREE_SHA}`) && method !== "POST") {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ tree: existingEntries }),
        } as unknown as Response);
      }
      const headers = { get: () => null };
      if (url.includes("/git/blobs") && method === "POST") {
        return Promise.resolve({
          ok: true, headers,
          json: () => Promise.resolve({ sha: "blob-sha" }),
        } as unknown as Response);
      }
      if (url.includes("/git/trees") && method === "POST") {
        return Promise.resolve({
          ok: true, headers,
          json: () => Promise.resolve({ sha: "tree-sha" }),
        } as unknown as Response);
      }
      if (url.includes("/git/commits") && method === "POST") {
        // Capture the body to verify the commit message
        return Promise.resolve({
          ok: true, headers,
          json: () => Promise.resolve({ sha: "commit-sha" }),
        } as unknown as Response);
      }
      if (url.includes("/git/refs/heads/deploy") && method === "PATCH") {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as unknown as Response);
      }
      throw new Error(`Unexpected fetch: ${method} ${url}`);
    });

    const result = await pushToGitHub({
      files,
      repoName: "test-repo",
      token: "tok",
      owner: "owner",
      branch: "deploy",
      commitMessage: "chore: deploy site",
    });

    expect(result.success).toBe(true);
    expect(result.commitSha).toBe("commit-sha");

    // Verify the PATCH was issued against the "deploy" branch
    const patchCall = mockFetch.mock.calls.find(
      ([url, opts]) => String(url).includes("/git/refs/heads/deploy") && (opts as RequestInit | undefined)?.method === "PATCH"
    );
    expect(patchCall).toBeDefined();

    // Verify commit body contains the custom message
    const commitPostCall = mockFetch.mock.calls.find(
      ([url, opts]) => String(url).includes("/git/commits") && (opts as RequestInit | undefined)?.method === "POST"
    );
    const body = JSON.parse((commitPostCall?.[1] as RequestInit | undefined)?.body as string) as { message: string };
    expect(body.message).toBe("chore: deploy site");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// getExistingTree exported function
// ─────────────────────────────────────────────────────────────────────────────

import { getExistingTree, createBlobs, createCommit, updateBranchRef, createTree } from "../github-push.js";

describe("getExistingTree", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("rejects when the existing commit is missing", async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 404 } as Response);

    await expect(getExistingTree("tok", "owner/repo", "sha-abc"))
      .rejects.toThrow("Could not read existing commit");
  });

  it("rejects when the existing tree cannot be read", async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ tree: { sha: "t-sha" } }),
      } as unknown as Response)
      .mockResolvedValueOnce({ ok: false } as Response);

    await expect(getExistingTree("tok", "owner/repo", "sha-abc")).rejects.toThrow("Could not read existing tree");
  });

  it("populates entries map from blob tree entries only", async () => {
    mockFetch
      .mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ tree: { sha: "t-sha" } }),
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: () =>
          Promise.resolve({
            tree: [
              { path: "index.html", sha: "sha-a", type: "blob" },
              { path: "src", sha: "sha-b", type: "tree" }, // should be ignored
            ],
          }),
      } as unknown as Response);

    const result = await getExistingTree("tok", "owner/repo", "sha-abc");

    expect(result.entries.size).toBe(1);
    expect(result.entries.get("index.html")).toBe("sha-a");
  });

  it("rejects persistent network failures instead of treating the repository as empty", async () => {
    vi.useFakeTimers();
    mockFetch.mockRejectedValue(new Error("network error"));
    const assertion = expect(getExistingTree("tok", "owner/repo", "sha-abc")).rejects.toThrow("request failed");
    await vi.runAllTimersAsync();
    await assertion;
    vi.useRealTimers();
  });

  it.each([
    ["commit failure", new Response(null, { status: 503 }), null],
    ["tree failure", Response.json({ tree: { sha: "base" } }), new Response(null, { status: 503 })],
    ["missing tree SHA", Response.json({ tree: {} }), null],
    ["malformed tree", Response.json({ tree: { sha: "base" } }), Response.json({ tree: null })],
    ["truncated tree", Response.json({ tree: { sha: "base" } }), Response.json({ tree: [], truncated: true })],
  ])("stops publishing before writes on %s", async (_name, commitResponse, treeResponse) => {
    mockFetch
      .mockResolvedValueOnce(Response.json({}))
      .mockResolvedValueOnce(Response.json({ commit: { sha: "parent" } }))
      .mockResolvedValueOnce(commitResponse);
    if (treeResponse) mockFetch.mockResolvedValueOnce(treeResponse);

    vi.useFakeTimers();
    mockFetch.mockImplementation(() => Promise.resolve(new Response(null, { status: 503 })));
    const pending = pushToGitHub({
      files: makeFiles(1), repoName: "repo", owner: "owner", token: "tok",
    });
    await vi.runAllTimersAsync();
    const result = await pending;
    vi.useRealTimers();
    expect(result.success).toBe(false);
    expect(mockFetch.mock.calls.every(([, init]) => !(init as RequestInit | undefined)?.method)).toBe(true);
  });

  it("supplies deadlines for both existing-state reads and propagates abortion", async () => {
    vi.useFakeTimers();
    mockFetch.mockResolvedValueOnce(Response.json({ tree: { sha: "base" } }))
      .mockImplementation((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => { reject(new Error("read deadline")); });
      }));
    const assertion = expect(getExistingTree("tok", "owner/repo", "parent")).rejects.toThrow("request failed");
    await vi.runAllTimersAsync();
    await assertion;
    expect(mockFetch.mock.calls.every(([, init]) => (init as RequestInit).signal instanceof AbortSignal)).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(5);
    vi.useRealTimers();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// createBlobs exported function
// ─────────────────────────────────────────────────────────────────────────────

describe("createBlobs", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("uploads all files when no existing tree is supplied", async () => {
    const files = makeFiles(2);
    const headers = { get: () => null };
    mockFetch.mockResolvedValue({
      ok: true,
      headers,
      json: () => Promise.resolve({ sha: "new-blob" }),
    } as unknown as Response);

    const blobs = await createBlobs("tok", "owner/repo", files);

    expect(blobs).toHaveLength(2);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("skips files whose SHA matches the existing tree", async () => {
    const files = makeFiles(2);
    // Pre-populate existing tree with matching SHAs for both files
    const existingTree = new Map<string, string>();
    for (const f of files) {
      // Compute the same SHA used in the source
      const { createHash } = await import("crypto");
      const raw = Buffer.from(f.content, "utf-8");
      const store = Buffer.concat([Buffer.from(`blob ${String(raw.length)}\0`), raw]);
      const sha = createHash("sha1").update(store).digest("hex");
      existingTree.set(f.path, sha);
    }

    const blobs = await createBlobs("tok", "owner/repo", files, existingTree);

    // Both skipped — no fetch calls
    expect(mockFetch).not.toHaveBeenCalled();
    expect(blobs).toHaveLength(2);
  });

  it("throws when blob creation returns a non-ok response", async () => {
    const files = makeFiles(1);
    mockFetch.mockResolvedValue({
      ok: false,
      statusText: "Bad Request",
      headers: { get: () => null },
      json: () => Promise.resolve({ message: "invalid encoding" }),
    } as unknown as Response);

    await expect(createBlobs("tok", "owner/repo", files)).rejects.toThrow(/invalid encoding/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// createCommit exported function
// ─────────────────────────────────────────────────────────────────────────────

describe("createCommit", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("returns the commit sha on success", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      json: () => Promise.resolve({ sha: "commit-sha-xyz" }),
    } as unknown as Response);

    const result = await createCommit("tok", "owner/repo", "test commit", "tree-sha", "parent-sha");

    expect(result.sha).toBe("commit-sha-xyz");
  });

  it("throws when the API returns a non-ok response", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      statusText: "Unprocessable Entity",
      headers: { get: () => null },
      json: () => Promise.resolve({ message: "invalid tree" }),
    } as unknown as Response);

    await expect(
      createCommit("tok", "owner/repo", "msg", "bad-tree", "parent")
    ).rejects.toThrow(/invalid tree/);
  });

  it("throws when the API returns no sha in the response body", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      json: () => Promise.resolve({ sha: undefined }),
    } as unknown as Response);

    await expect(
      createCommit("tok", "owner/repo", "msg", "tree", "parent")
    ).rejects.toThrow(/no sha for commit/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// updateBranchRef exported function
// ─────────────────────────────────────────────────────────────────────────────

describe("updateBranchRef", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("resolves without throwing on success", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({}),
    } as unknown as Response);

    await expect(
      updateBranchRef("tok", "owner/repo", "main", "new-sha")
    ).resolves.toBeUndefined();
  });

  it("throws when the ref update returns a non-ok response", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      statusText: "Conflict",
      json: () => Promise.resolve({ message: "Update is not a fast forward" }),
    } as unknown as Response);

    await expect(
      updateBranchRef("tok", "owner/repo", "main", "new-sha")
    ).rejects.toThrow(/not a fast forward/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// fetchWithRetry timeout path (AbortError after all retries)
// ─────────────────────────────────────────────────────────────────────────────

describe("fetchWithRetry via createTree: timeout triggers retry then throws", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const ENTRIES = [{ path: "index.html", mode: "100644" as const, type: "blob" as const, sha: "s" }];

  it("throws a timed-out error after exhausting retries on AbortError", async () => {
    // Simulate fetch always throwing an AbortError (like a timeout fires immediately)
    const abortErr = new DOMException("The user aborted a request.", "AbortError");
    mockFetch.mockRejectedValue(abortErr);

    const resultPromise = createTree("tok", "owner/repo", ENTRIES);
    resultPromise.catch(() => undefined);

    await vi.runAllTimersAsync();

    await expect(resultPromise).rejects.toThrow(/request failed|Failed to create tree/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// fetchWithRetry rate-limit path (429 and 403 + Retry-After)
// ─────────────────────────────────────────────────────────────────────────────

describe("fetchWithRetry via createBlobs: rate-limit handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("retries on 429 and eventually succeeds", async () => {
    // 429 first then ok — rate-limit path in fetchWithRetry
    mockFetch
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        statusText: "Too Many Requests",
        headers: { get: (h: string) => (h === "retry-after" ? null : null) },
        json: () => Promise.resolve({ message: "rate limited" }),
        text: () => Promise.resolve(""),
      } as unknown as Response)
      .mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: () => Promise.resolve({ sha: "blob-after-rate-limit" }),
      } as unknown as Response);

    const files = [{ path: "a.html", content: "<h1>a</h1>", encoding: "utf-8" as const }];
    const resultPromise = createBlobs("tok", "owner/repo", files);
    await vi.runAllTimersAsync();
    const blobs = await resultPromise;

    expect(blobs).toHaveLength(1);
    expect(blobs[0]!.sha).toBe("blob-after-rate-limit");
  });

  it("retries on 403 with Retry-After header and succeeds", async () => {
    // 403 + Retry-After is treated as rate-limited in fetchWithRetry
    mockFetch
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        statusText: "Forbidden",
        headers: { get: (h: string) => (h === "retry-after" ? "1" : null) },
        json: () => Promise.resolve({ message: "secondary rate limit" }),
        text: () => Promise.resolve(""),
      } as unknown as Response)
      .mockResolvedValue({
        ok: true,
        status: 200,
        headers: { get: () => null },
        json: () => Promise.resolve({ sha: "blob-after-403" }),
      } as unknown as Response);

    const files = [{ path: "b.html", content: "<h1>b</h1>", encoding: "utf-8" as const }];
    const resultPromise = createBlobs("tok", "owner/repo", files);
    await vi.runAllTimersAsync();
    const blobs = await resultPromise;

    expect(blobs).toHaveLength(1);
    expect(blobs[0]!.sha).toBe("blob-after-403");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// pushToGitHub: large file warning threshold (> 3000 files)
// ─────────────────────────────────────────────────────────────────────────────

describe("pushToGitHub: large export warning", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("logs a warning but continues when file count is between warning and limit thresholds", async () => {
    // 3001 files — above TREE_ENTRY_WARNING (3000) but below TREE_ENTRY_LIMIT (5000)
    // The repo-not-found check fires first; returning 404 gives us a clean failure
    // without needing to mock the full tree/blob/commit chain.
    mockFetch.mockResolvedValueOnce({ status: 404 } as Response);

    const files = Array.from({ length: 3001 }, (_, i) => ({
      path: `f${String(i)}.html`,
      content: "",
      encoding: "utf-8" as const,
    }));

    const result = await pushToGitHub({
      files,
      repoName: "test-repo",
      token: "tok",
      owner: "owner",
    });

    // Warning was logged but we got the repo-not-found failure (not a guard-clause failure)
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/not found/i);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// pushToGitHub: deletion of files not in new export (delta path)
// ─────────────────────────────────────────────────────────────────────────────

describe("pushToGitHub: file deletion delta", () => {
  beforeEach(() => { vi.resetAllMocks(); });

  it("includes null-sha deletion entries for files present in old tree but absent from new export", async () => {
    const PARENT = "parent-sha";
    const BASE_TREE = "base-tree";

    // New export only has file0.html; old tree had both file0.html AND old.html
    const newFile = { path: "file0.html", content: "<h1>0</h1>", encoding: "utf-8" as const };
    // old.html will be in the existing tree but NOT in the new export → deletion entry
    const existingEntries = [
      { path: "file0.html", sha: "stale-for-file0", type: "blob" },
      { path: "old.html", sha: "sha-old", type: "blob" },
    ];

    const capturedBodies: unknown[] = [];

    mockFetch.mockImplementation((url: string, opts?: RequestInit) => {
      const method = opts?.method ?? "GET";

      if (/\/repos\/[^/]+\/[^/]+$/.test(url)) {
        return Promise.resolve({ status: 200 } as Response);
      }
      if (url.includes("/branches/")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ commit: { sha: PARENT } }),
        } as unknown as Response);
      }
      if (url.includes(`/git/commits/${PARENT}`)) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ tree: { sha: BASE_TREE } }),
        } as unknown as Response);
      }
      if (url.includes(`/git/trees/${BASE_TREE}`) && method !== "POST") {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ tree: existingEntries }),
        } as unknown as Response);
      }
      const headers = { get: () => null };
      if (url.includes("/git/blobs") && method === "POST") {
        return Promise.resolve({
          ok: true, headers,
          json: () => Promise.resolve({ sha: "new-blob-sha" }),
        } as unknown as Response);
      }
      if (url.includes("/git/trees") && method === "POST") {
        capturedBodies.push(JSON.parse((opts?.body as string) ?? "{}") as unknown);
        return Promise.resolve({
          ok: true, headers,
          json: () => Promise.resolve({ sha: "new-tree-sha" }),
        } as unknown as Response);
      }
      if (url.includes("/git/commits") && method === "POST") {
        return Promise.resolve({
          ok: true, headers,
          json: () => Promise.resolve({ sha: "new-commit-sha" }),
        } as unknown as Response);
      }
      if (url.includes("/git/refs/heads/") && method === "PATCH") {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as unknown as Response);
      }
      throw new Error(`Unexpected fetch: ${method} ${url}`);
    });

    const result = await pushToGitHub({
      files: [newFile],
      repoName: "test-repo",
      token: "tok",
      owner: "owner",
    });

    expect(result.success).toBe(true);

    // The createTree POST body should contain a null-sha entry for old.html
    const treeBody = capturedBodies[0] as { tree: Array<{ path: string; sha: string | null }> };
    const deletionEntry = treeBody?.tree.find((e) => e.path === "old.html");
    expect(deletionEntry).toBeDefined();
    expect(deletionEntry?.sha).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// pushToGitHub: too-many-tree-entries guard (line 569-575)
// This path is reached when treeEntries (delta) exceeds TREE_ENTRY_LIMIT (5000).
// We use fake timers so the BATCH_DELAY_MS between blob batches resolves instantly.
// We mock the GitHub API to return an existing tree with old-only files so the
// combined changed+deleted entries exceed the limit.
// ─────────────────────────────────────────────────────────────────────────────

describe("pushToGitHub: too-many-tree-entries guard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns failure when tree entries after delta calculation exceed the limit", async () => {
    const PARENT = "parent-sha";
    const BASE_TREE = "base-tree";

    // 3001 new files + 2001 old-only files = 5002 treeEntries > 5000 limit.
    // Fake timers skip the BATCH_DELAY_MS (1500ms) between blob batches.
    const NEW_COUNT = 3001;
    const OLD_ONLY_COUNT = 2001;

    const newFiles = Array.from({ length: NEW_COUNT }, (_, i) => ({
      path: `new${String(i)}.html`,
      content: `c${String(i)}`,
      encoding: "utf-8" as const,
    }));

    const existingEntries = [
      // All new files with stale SHAs so they all appear as "changed"
      ...newFiles.map((f) => ({ path: f.path, sha: "stale", type: "blob" })),
      // Old-only files that become deletions
      ...Array.from({ length: OLD_ONLY_COUNT }, (_, i) => ({
        path: `old${String(i)}.html`,
        sha: "sha-old",
        type: "blob",
      })),
    ];

    mockFetch.mockImplementation((url: string, opts?: RequestInit) => {
      const method = opts?.method ?? "GET";
      if (/\/repos\/[^/]+\/[^/]+$/.test(url)) {
        return Promise.resolve({ status: 200 } as Response);
      }
      if (url.includes("/branches/")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ commit: { sha: PARENT } }),
        } as unknown as Response);
      }
      if (url.includes(`/git/commits/${PARENT}`)) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ tree: { sha: BASE_TREE } }),
        } as unknown as Response);
      }
      if (url.includes(`/git/trees/${BASE_TREE}`) && method !== "POST") {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ tree: existingEntries }),
        } as unknown as Response);
      }
      // Blob upload always succeeds with a unique sha (forcing "changed" in delta)
      if (url.includes("/git/blobs") && method === "POST") {
        return Promise.resolve({
          ok: true,
          headers: { get: () => null },
          json: () => Promise.resolve({ sha: `b${String(Math.random())}` }),
        } as unknown as Response);
      }
      throw new Error(`Unexpected fetch: ${method} ${url}`);
    });

    const resultPromise = pushToGitHub({
      files: newFiles,
      repoName: "test-repo",
      token: "tok",
      owner: "owner",
    });

    // Drain all BATCH_DELAY_MS timers so blob batches don't stall
    await vi.runAllTimersAsync();
    const result = await resultPromise;

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Too many tree entries/);
  }, 30_000);
});

// ─────────────────────────────────────────────────────────────────────────────
// pushToGitHub: chunked-tree stacking path (> TREE_CHUNK_SIZE entries with baseTreeSha)
// TREE_CHUNK_SIZE = 100; use fake timers to skip BATCH_DELAY_MS between blob batches.
// ─────────────────────────────────────────────────────────────────────────────

describe("pushToGitHub: chunked tree stacking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("stacks multiple createTree calls when delta entries exceed chunk size (100)", async () => {
    const PARENT = "parent-sha";
    const BASE_TREE = "base-tree";

    // 150 new files; existing tree has stale SHAs for all → 150 changed entries.
    // Since 150 > TREE_CHUNK_SIZE (100) and we have baseTreeSha, chunking is used.
    const FILE_COUNT = 150;
    const newFiles = Array.from({ length: FILE_COUNT }, (_, i) => ({
      path: `chunk${String(i)}.html`,
      content: `c${String(i)}`,
      encoding: "utf-8" as const,
    }));
    const existingEntries = newFiles.map((f) => ({
      path: f.path,
      sha: "stale-sha",
      type: "blob",
    }));

    let treeCallCount = 0;

    mockFetch.mockImplementation((url: string, opts?: RequestInit) => {
      const method = opts?.method ?? "GET";
      if (/\/repos\/[^/]+\/[^/]+$/.test(url)) {
        return Promise.resolve({ status: 200 } as Response);
      }
      if (url.includes("/branches/")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ commit: { sha: PARENT } }),
        } as unknown as Response);
      }
      if (url.includes(`/git/commits/${PARENT}`)) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ tree: { sha: BASE_TREE } }),
        } as unknown as Response);
      }
      if (url.includes(`/git/trees/${BASE_TREE}`) && method !== "POST") {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ tree: existingEntries }),
        } as unknown as Response);
      }
      const headers = { get: () => null };
      if (url.includes("/git/blobs") && method === "POST") {
        return Promise.resolve({
          ok: true, headers,
          json: () => Promise.resolve({ sha: `b${String(Math.random())}` }),
        } as unknown as Response);
      }
      if (url.includes("/git/trees") && method === "POST") {
        treeCallCount++;
        return Promise.resolve({
          ok: true, headers,
          json: () => Promise.resolve({ sha: `tree-chunk-${String(treeCallCount)}` }),
        } as unknown as Response);
      }
      if (url.includes("/git/commits") && method === "POST") {
        return Promise.resolve({
          ok: true, headers,
          json: () => Promise.resolve({ sha: "final-commit-sha" }),
        } as unknown as Response);
      }
      if (url.includes("/git/refs/heads/") && method === "PATCH") {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({}) } as unknown as Response);
      }
      throw new Error(`Unexpected fetch: ${method} ${url}`);
    });

    const resultPromise = pushToGitHub({
      files: newFiles,
      repoName: "test-repo",
      token: "tok",
      owner: "owner",
    });

    await vi.runAllTimersAsync();
    const result = await resultPromise;

    expect(result.success).toBe(true);
    expect(result.commitSha).toBe("final-commit-sha");
    // 150 entries / 100 chunk size = 2 chunks → 2 createTree POST calls
    expect(treeCallCount).toBe(2);
  }, 30_000);
});

// ─────────────────────────────────────────────────────────────────────────────
// createTree exported function — retry loop (422 / 500)
//
// Strategy: fake timers let the `delay()` calls inside createTree resolve
// instantly. We use vi.useFakeTimers + runAllTimersAsync to skip waiting.
// The unhandled-rejection problem is avoided by always awaiting the promise
// through expect().rejects rather than storing it separately.
// ─────────────────────────────────────────────────────────────────────────────

describe("createTree", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const ENTRIES = [{ path: "index.html", mode: "100644" as const, type: "blob" as const, sha: "sha-a" }];

  it("resolves on the first attempt when the response is ok", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      json: () => Promise.resolve({ sha: "tree-sha-ok" }),
    } as unknown as Response);

    const result = await createTree("tok", "owner/repo", ENTRIES);

    expect(result.sha).toBe("tree-sha-ok");
    const postCalls = mockFetch.mock.calls.filter(
      ([url, opts]) => String(url).includes("/git/trees") && (opts as RequestInit | undefined)?.method === "POST"
    );
    expect(postCalls).toHaveLength(1);
  });

  it("retries on 422 and succeeds on the second attempt", async () => {
    // First call → 422 (createTree retries); second call → 200
    mockFetch
      .mockResolvedValueOnce({
        ok: false,
        status: 422,
        statusText: "Unprocessable Entity",
        headers: { get: () => null },
        json: () => Promise.resolve({ message: "too many entries" }),
        text: () => Promise.resolve(""),
      } as unknown as Response)
      .mockResolvedValue({
        ok: true,
        headers: { get: () => null },
        json: () => Promise.resolve({ sha: "tree-sha-retry" }),
      } as unknown as Response);

    // Run timers alongside the promise so delay() calls resolve immediately
    const resultPromise = createTree("tok", "owner/repo", ENTRIES);
    await vi.runAllTimersAsync();
    const result = await resultPromise;

    expect(result.sha).toBe("tree-sha-retry");
    const postCalls = mockFetch.mock.calls.filter(
      ([url, opts]) => String(url).includes("/git/trees") && (opts as RequestInit | undefined)?.method === "POST"
    );
    expect(postCalls.length).toBeGreaterThanOrEqual(2);
  });

  it("retries on 500 (via fetchWithRetry) and succeeds after retry", async () => {
    // 500 triggers fetchWithRetry's own retry loop, but createTree sees ok=true on success
    mockFetch
      .mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: "Internal Server Error",
        headers: { get: () => null },
        json: () => Promise.resolve({ message: "server error" }),
        text: () => Promise.resolve(""),
      } as unknown as Response)
      .mockResolvedValue({
        ok: true,
        headers: { get: () => null },
        json: () => Promise.resolve({ sha: "tree-sha-after-500" }),
      } as unknown as Response);

    const resultPromise = createTree("tok", "owner/repo", ENTRIES);
    await vi.runAllTimersAsync();
    const result = await resultPromise;

    expect(result.sha).toBe("tree-sha-after-500");
  });

  it("throws after exhausting all retries on repeated 422", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 422,
      statusText: "Unprocessable Entity",
      headers: { get: () => null },
      json: () => Promise.resolve({ message: "always fails" }),
      text: () => Promise.resolve(""),
    } as unknown as Response);

    // Attach .catch() immediately so the rejection is always "handled"
    // (avoids the "unhandled rejection" noise from vitest), then drain
    // all fake timers so the retry delays resolve instantly.
    const resultPromise = createTree("tok", "owner/repo", ENTRIES);
    resultPromise.catch(() => undefined); // suppress unhandled-rejection warning

    await vi.runAllTimersAsync();

    await expect(resultPromise).rejects.toThrow(/Failed to create tree/);
  });

  it("throws immediately on a 4xx error that is not 422 or 5xx", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 400,
      statusText: "Bad Request",
      headers: { get: () => null },
      json: () => Promise.resolve({ message: "bad request body" }),
      text: () => Promise.resolve(""),
    } as unknown as Response);

    await expect(createTree("tok", "owner/repo", ENTRIES)).rejects.toThrow(/bad request body/);

    // Only one POST — no retry attempted
    const postCalls = mockFetch.mock.calls.filter(
      ([url, opts]) => String(url).includes("/git/trees") && (opts as RequestInit | undefined)?.method === "POST"
    );
    expect(postCalls).toHaveLength(1);
  });

  it("throws when the successful response contains no sha", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      json: () => Promise.resolve({ sha: undefined }),
    } as unknown as Response);

    await expect(createTree("tok", "owner/repo", ENTRIES)).rejects.toThrow(/no sha for tree/);
  });

  it("omits base_tree from the request body when baseTreeSha is null", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      json: () => Promise.resolve({ sha: "tree-no-base" }),
    } as unknown as Response);

    await createTree("tok", "owner/repo", ENTRIES, null);

    const postCall = mockFetch.mock.calls.find(
      ([url, opts]) => String(url).includes("/git/trees") && (opts as RequestInit | undefined)?.method === "POST"
    );
    const body = JSON.parse((postCall?.[1] as RequestInit | undefined)?.body as string) as Record<string, unknown>;
    expect(body).not.toHaveProperty("base_tree");
    expect(body).toHaveProperty("tree");
  });

  it("includes base_tree in the request body when baseTreeSha is provided", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      headers: { get: () => null },
      json: () => Promise.resolve({ sha: "tree-with-base" }),
    } as unknown as Response);

    await createTree("tok", "owner/repo", ENTRIES, "base-sha-abc");

    const postCall = mockFetch.mock.calls.find(
      ([url, opts]) => String(url).includes("/git/trees") && (opts as RequestInit | undefined)?.method === "POST"
    );
    const body = JSON.parse((postCall?.[1] as RequestInit | undefined)?.body as string) as Record<string, unknown>;
    expect(body.base_tree).toBe("base-sha-abc");
  });
});
