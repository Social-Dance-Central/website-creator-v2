// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createHash } from "crypto";

// Mock fetch globally
const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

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

/**
 * Wrap a partial mock response so it satisfies fetchWithRetry, which reads
 * `response.headers.get(...)`. Real Response objects always have headers; the
 * test stubs don't, so default one in (returning null = no Retry-After).
 */
function ghResponse(body: Record<string, unknown>): Response {
  return { headers: { get: () => null }, ...body } as unknown as Response;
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
        return Promise.resolve(ghResponse({ status: 200, ok: true }));
      }
      // getBranchParentSha
      if (u.includes("/branches/")) {
        return Promise.resolve(
          ghResponse({ ok: true, json: () => Promise.resolve({ commit: { sha: PARENT_SHA } }) }),
        );
      }
      // getExistingTree → commit detail
      if (u.includes(`/git/commits/${PARENT_SHA}`)) {
        return Promise.resolve(
          ghResponse({ ok: true, json: () => Promise.resolve({ tree: { sha: BASE_TREE_SHA } }) }),
        );
      }
      // getExistingTree → recursive tree
      if (u.includes(`/git/trees/${BASE_TREE_SHA}`) && opts?.method !== "POST") {
        return Promise.resolve(
          ghResponse({ ok: true, json: () => Promise.resolve({ tree: existingEntries }) }),
        );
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
        return Promise.resolve(ghResponse({ status: 200, ok: true }));
      }
      if (u.includes("/branches/")) {
        return Promise.resolve(
          ghResponse({ ok: true, json: () => Promise.resolve({ commit: { sha: PARENT_SHA } }) }),
        );
      }
      if (u.includes(`/git/commits/${PARENT_SHA}`)) {
        return Promise.resolve(
          ghResponse({ ok: true, json: () => Promise.resolve({ tree: { sha: BASE_TREE_SHA } }) }),
        );
      }
      if (u.includes(`/git/trees/${BASE_TREE_SHA}`) && method !== "POST") {
        return Promise.resolve(
          ghResponse({ ok: true, json: () => Promise.resolve({ tree: existingEntries }) }),
        );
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
        return Promise.resolve(ghResponse({ ok: true, json: () => Promise.resolve({}) }));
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
