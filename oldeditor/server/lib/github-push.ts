/**
 * @file server/lib/github-push.ts
 * @description GitHub push logic for the Express server.
 * Consolidated from supabase/functions/github-push/
 */

import { createHash } from "crypto";
import { readFileSync } from "node:fs";

import { isDiskFile, type OutputFile } from "../types.js";
import {
  getInstallationAccessToken,
  getInstallationOwner,
} from "./github-auth.js";

// =============================================================================
// Types
// =============================================================================

export interface GitHubPushInput {
  files: OutputFile[];
  repoName: string;
  branch?: string;
  commitMessage?: string;
  pageTitle?: string;
}

export interface GitHubPushResult {
  success: boolean;
  commitSha?: string;
  commitUrl?: string;
  repoUrl?: string;
  error?: string;
  fileCount?: number;
}

// GitHub API Response Types
interface GitHubErrorResponse {
  message?: string;
}

interface GitHubBranchData {
  commit: {
    sha: string;
  };
}

interface GitHubBlobData {
  sha: string;
}

interface GitHubTreeData {
  sha: string;
}

interface GitHubCommitData {
  sha: string;
}

// =============================================================================
// Constants
// =============================================================================

/** Timeout for individual GitHub API requests (30 seconds) */
const FETCH_TIMEOUT_MS = 30_000;

/** Longer timeout for tree creation which can be slow for large repos */
const TREE_FETCH_TIMEOUT_MS = 60_000;

/** Maximum retries specifically for createTree (on top of fetchWithRetry) */
const TREE_MAX_RETRIES = 3;

/** Base delay between createTree retries (5s, 10s, 20s) */
const TREE_RETRY_BASE_DELAY_MS = 5_000;

/** GitHub's practical limit for tree entries in a single createTree call */
const TREE_ENTRY_LIMIT = 5_000;

/** Warning threshold for tree entries */
const TREE_ENTRY_WARNING = 3_000;

/**
 * Maximum entries to send in a single createTree call when a base_tree is
 * available. GitHub's /git/trees endpoint 502s when the materialized tree
 * (base_tree size + delta) is too large — even a ~500-entry delta on top of
 * a 1300-file base tree triggers it. Splitting the delta into smaller chunks
 * (each stacked on the previous tree via base_tree) sidesteps the limit
 * while producing a single final commit.
 */
const TREE_CHUNK_SIZE = 100;

// =============================================================================
// GitHub API Helpers
// =============================================================================

const GITHUB_HEADERS = (token: string) => ({
  Authorization: `Bearer ${token}`,
  Accept: "application/vnd.github.v3+json",
  "Content-Type": "application/json",
  "User-Agent": "SocialDanceCentral-Export",
});

/**
 * Fetch wrapper with exponential backoff retry and request timeout.
 * Retries up to 3 times on:
 *   - 5xx server errors (backoff: 1s → 2s → 4s)
 *   - 403/429 secondary rate limits (uses Retry-After header, or 60s default)
 * All other responses (including 4xx) are returned immediately.
 */
async function fetchWithRetry(
  url: string,
  options: RequestInit,
  label: string,
  timeoutMs: number = FETCH_TIMEOUT_MS
): Promise<Response> {
  const MAX_RETRIES = 3;
  const BASE_DELAY_MS = 1000;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    let response: Response;
    try {
      response = await fetch(url, {
        ...options,
        signal: controller.signal,
      });
    } catch (err) {
      clearTimeout(timeout);
      if (err instanceof DOMException && err.name === "AbortError") {
        if (attempt < MAX_RETRIES) {
          const delay = BASE_DELAY_MS * Math.pow(2, attempt);
          console.log(
            `[github-push] Retry ${attempt + 1}/${MAX_RETRIES} for ${label} (timeout after ${timeoutMs / 1000}s), waiting ${Math.round(delay / 1000)}s...`
          );
          await new Promise((resolve) => setTimeout(resolve, delay));
          continue;
        }
        throw new Error(`Request timed out after ${timeoutMs / 1000}s for ${label}`);
      }
      throw err;
    } finally {
      clearTimeout(timeout);
    }

    const status = response.status;
    const isServerError = typeof status === "number" && status >= 500;

    // Secondary rate limit: 429 always, or 403 with Retry-After header
    const retryAfter = response.headers?.get?.("retry-after");
    const isRateLimited =
      typeof status === "number" &&
      (status === 429 || (status === 403 && retryAfter != null));

    if ((!isServerError && !isRateLimited) || attempt === MAX_RETRIES) {
      return response;
    }

    // Determine delay: Retry-After for rate limits, exponential backoff for 5xx
    let delay: number;
    if (isRateLimited && retryAfter) {
      delay = (parseInt(retryAfter, 10) || 60) * 1000;
    } else {
      delay = BASE_DELAY_MS * Math.pow(2, attempt);
    }

    const reason = isRateLimited ? "rate limited" : `HTTP ${status}`;
    console.log(
      `[github-push] Retry ${attempt + 1}/${MAX_RETRIES} for ${label} (${reason}), waiting ${Math.round(delay / 1000)}s...`
    );
    // Drain response body before retrying
    await response.text().catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, delay));
  }

  throw new Error("fetchWithRetry: unreachable");
}

/**
 * Compute a Git blob SHA-1 locally using the same algorithm as GitHub:
 * sha1("blob {byte_length}\0{raw_bytes}")
 */
function computeGitBlobSha(content: string, encoding: "utf-8" | "base64"): string {
  const raw = encoding === "base64"
    ? Buffer.from(content, "base64")
    : Buffer.from(content, "utf-8");
  const header = `blob ${raw.length}\0`;
  const store = Buffer.concat([Buffer.from(header), raw]);
  return createHash("sha1").update(store).digest("hex");
}

/**
 * Read file content for GitHub API. Disk files are read and base64-encoded
 * just-in-time; in-memory files return their content directly.
 * This keeps only one file in memory at a time during blob creation.
 */
function getFileContent(file: OutputFile): { content: string; encoding: "utf-8" | "base64" } {
  if (isDiskFile(file)) {
    const raw = readFileSync(file.diskPath);
    return { content: raw.toString("base64"), encoding: "base64" };
  }
  return {
    content: file.content,
    encoding: file.encoding === "base64" ? "base64" : "utf-8",
  };
}

interface GitHubCommitDetailData {
  tree: { sha: string };
}

interface GitHubRecursiveTreeData {
  tree: { path: string; sha: string; type: string }[];
}

interface ExistingTreeInfo {
  treeSha: string | null;
  entries: Map<string, string>;
}

/**
 * Fetch the existing tree for a commit, returning the tree SHA (for use as
 * `base_tree` in createTree) and a Map of path → blob SHA for diffing.
 * If either API call fails (new repo, empty tree, etc.), returns a null
 * tree SHA and an empty map so the caller falls back to a full tree upload.
 */
async function getExistingTree(
  token: string,
  repoFullName: string,
  commitSha: string
): Promise<ExistingTreeInfo> {
  const empty: ExistingTreeInfo = { treeSha: null, entries: new Map() };
  try {
    const commitResp = await fetch(
      `https://api.github.com/repos/${repoFullName}/git/commits/${commitSha}`,
      { headers: GITHUB_HEADERS(token) }
    );
    if (!commitResp.ok) return empty;

    const commitData = (await commitResp.json()) as GitHubCommitDetailData;
    const treeSha = commitData.tree?.sha;
    if (!treeSha) return empty;

    const treeResp = await fetch(
      `https://api.github.com/repos/${repoFullName}/git/trees/${treeSha}?recursive=1`,
      { headers: GITHUB_HEADERS(token) }
    );
    if (!treeResp.ok) return { treeSha, entries: new Map() };

    const treeData = (await treeResp.json()) as GitHubRecursiveTreeData;
    const entries = new Map<string, string>();
    for (const entry of treeData.tree || []) {
      if (entry.type === "blob") {
        entries.set(entry.path, entry.sha);
      }
    }

    console.log(`[github-push] Existing tree: ${entries.size} files found`);
    return { treeSha, entries };
  } catch {
    console.log("[github-push] Could not fetch existing tree, will upload all files");
    return empty;
  }
}

async function checkRepoExists(token: string, repoFullName: string): Promise<boolean> {
  const response = await fetch(`https://api.github.com/repos/${repoFullName}`, {
    headers: GITHUB_HEADERS(token),
  });
  return response.status === 200;
}

async function createRepository(
  token: string,
  repoName: string,
  pageTitle: string
): Promise<{ ok: boolean; error?: string }> {
  const response = await fetch("https://api.github.com/user/repos", {
    method: "POST",
    headers: GITHUB_HEADERS(token),
    body: JSON.stringify({
      name: repoName,
      description: `Website export: ${pageTitle || repoName}`,
      private: false,
      auto_init: true,
    }),
  });

  if (!response.ok) {
    const error = await response.json() as GitHubErrorResponse;
    console.error("[github-push] Failed to create repository:", error);
    return { ok: false, error: error.message || "Failed to create repository" };
  }

  // Wait for GitHub to initialize the repo
  await new Promise((resolve) => setTimeout(resolve, 2000));
  return { ok: true };
}

async function getBranch(
  token: string,
  repoFullName: string,
  branch: string
): Promise<{ ok: boolean; parentSha?: string; error?: string }> {
  const response = await fetch(
    `https://api.github.com/repos/${repoFullName}/branches/${branch}`,
    { headers: GITHUB_HEADERS(token) }
  );

  if (!response.ok) {
    const error = await response.json() as GitHubErrorResponse;
    console.error("[github-push] Branch fetch error:", error);
    return { ok: false, error: error.message || "Failed to fetch branch" };
  }

  const branchData = await response.json() as GitHubBranchData;
  return {
    ok: true,
    parentSha: branchData.commit.sha,
  };
}

async function createBlobs(
  token: string,
  repoFullName: string,
  files: { path: string; content: string; encoding: "utf-8" | "base64" }[],
  existingTree?: Map<string, string>
): Promise<{ path: string; mode: "100644"; type: "blob"; sha: string }[]> {
  // Separate files into unchanged (skip) and changed (upload)
  const toUpload: typeof files = [];
  const skipped: { path: string; mode: "100644"; type: "blob"; sha: string }[] = [];

  if (existingTree && existingTree.size > 0) {
    for (const file of files) {
      const localSha = computeGitBlobSha(file.content, file.encoding);
      const remoteSha = existingTree.get(file.path);
      if (remoteSha === localSha) {
        skipped.push({
          path: file.path,
          mode: "100644" as const,
          type: "blob" as const,
          sha: localSha,
        });
      } else {
        toUpload.push(file);
      }
    }
    console.log(
      `[github-push] Blobs: ${skipped.length} unchanged, ${toUpload.length} to upload out of ${files.length} total`
    );
  } else {
    toUpload.push(...files);
  }

  const BLOB_CONCURRENCY = 10;
  const BATCH_DELAY_MS = 1500; // Throttle between batches to avoid secondary rate limits
  const uploaded: { path: string; mode: "100644"; type: "blob"; sha: string }[] = [];

  if (toUpload.length > 0) {
    console.log(`[github-push] Creating ${toUpload.length} blobs with concurrency ${BLOB_CONCURRENCY}...`);

    for (let i = 0; i < toUpload.length; i += BLOB_CONCURRENCY) {
      const batch = toUpload.slice(i, i + BLOB_CONCURRENCY);

      const batchResults = await Promise.all(
        batch.map(async (file) => {
          const response = await fetchWithRetry(
            `https://api.github.com/repos/${repoFullName}/git/blobs`,
            {
              method: "POST",
              headers: GITHUB_HEADERS(token),
              body: JSON.stringify({
                content: file.content,
                encoding: file.encoding || "utf-8",
              }),
            },
            `blob:${file.path}`
          );

          if (!response.ok) {
            const error = await response.json().catch(() => ({})) as GitHubErrorResponse;
            console.error(`[github-push] createBlobs failed for ${file.path}:`, error);
            throw new Error(
              `Failed to create blob for "${file.path}": ${error.message || response.statusText}`
            );
          }

          const blobData = await response.json() as GitHubBlobData;
          if (!blobData.sha) {
            throw new Error(`GitHub returned no sha for blob "${file.path}"`);
          }

          return {
            path: file.path,
            mode: "100644" as const,
            type: "blob" as const,
            sha: blobData.sha,
          };
        })
      );

      uploaded.push(...batchResults);
      console.log(`[github-push] Blobs created: ${uploaded.length}/${toUpload.length}`);

      // Throttle between batches to stay under GitHub's secondary rate limits
      // (80 content-generating requests/minute, burst detection)
      if (i + BLOB_CONCURRENCY < toUpload.length) {
        await new Promise((resolve) => setTimeout(resolve, BATCH_DELAY_MS));
      }
    }
  }

  return [...skipped, ...uploaded];
}

/**
 * A tree entry sent to GitHub's createTree API. When `base_tree` is set,
 * `sha: null` signals deletion of a path that exists in the base tree.
 */
type TreeEntry = {
  path: string;
  mode: "100644";
  type: "blob";
  sha: string | null;
};

/**
 * Create a Git tree from blobs with dedicated retry logic.
 * Tree creation is the most failure-prone step for large exports —
 * GitHub can return transient "Server Error" for large payloads.
 * This retries with longer delays (5s → 10s → 20s) on top of
 * fetchWithRetry's own 5xx retry.
 *
 * When `baseTreeSha` is provided, the request is a delta against that tree:
 * only entries that differ need to be included, and `sha: null` deletes a path.
 * Omitting `baseTreeSha` creates a full tree from the provided entries alone.
 */
async function createTree(
  token: string,
  repoFullName: string,
  entries: TreeEntry[],
  baseTreeSha?: string | null
): Promise<{ sha: string }> {
  let lastError: Error | null = null;

  const body = baseTreeSha
    ? { base_tree: baseTreeSha, tree: entries }
    : { tree: entries };

  for (let treeAttempt = 0; treeAttempt <= TREE_MAX_RETRIES; treeAttempt++) {
    if (treeAttempt > 0) {
      const delay = TREE_RETRY_BASE_DELAY_MS * Math.pow(2, treeAttempt - 1);
      console.log(
        `[github-push] createTree retry ${treeAttempt}/${TREE_MAX_RETRIES}, waiting ${delay / 1000}s...`
      );
      await new Promise((resolve) => setTimeout(resolve, delay));
    }

    try {
      const response = await fetchWithRetry(
        `https://api.github.com/repos/${repoFullName}/git/trees`,
        {
          method: "POST",
          headers: GITHUB_HEADERS(token),
          body: JSON.stringify(body),
        },
        "createTree",
        TREE_FETCH_TIMEOUT_MS
      );

      if (!response.ok) {
        const error = await response.json().catch(() => ({})) as GitHubErrorResponse;
        const status = response.status;
        const msg = error.message || response.statusText;

        console.error(
          `[github-push] createTree failed (HTTP ${status}, attempt ${treeAttempt + 1}/${TREE_MAX_RETRIES + 1}):`,
          error
        );

        // On 422 or server errors, retry (GitHub returns these transiently for large trees)
        if (status === 422 || status >= 500) {
          lastError = new Error(
            `Failed to create tree (${entries.length} entries, HTTP ${status}): ${msg}`
          );
          continue;
        }

        // Non-retryable error (4xx other than 422)
        throw new Error(
          `Failed to create tree (${entries.length} entries, HTTP ${status}): ${msg}`
        );
      }

      const treeData = await response.json() as GitHubTreeData;
      if (!treeData.sha) {
        throw new Error("GitHub returned no sha for tree");
      }

      if (treeAttempt > 0) {
        console.log(`[github-push] createTree succeeded on retry ${treeAttempt}`);
      }

      return treeData;
    } catch (err) {
      // If it's a timeout or network error, retry
      if (err instanceof Error && err.message.includes("timed out")) {
        lastError = err;
        console.error(
          `[github-push] createTree timed out (attempt ${treeAttempt + 1}/${TREE_MAX_RETRIES + 1})`
        );
        continue;
      }
      // Re-throw non-retryable errors
      throw err;
    }
  }

  // All retries exhausted
  throw lastError || new Error("Failed to create tree after all retries");
}

async function createCommit(
  token: string,
  repoFullName: string,
  message: string,
  treeSha: string,
  parentSha: string
): Promise<{ sha: string }> {
  const response = await fetchWithRetry(
    `https://api.github.com/repos/${repoFullName}/git/commits`,
    {
      method: "POST",
      headers: GITHUB_HEADERS(token),
      body: JSON.stringify({
        message,
        tree: treeSha,
        parents: [parentSha],
      }),
    },
    "createCommit"
  );

  if (!response.ok) {
    const error = await response.json().catch(() => ({})) as GitHubErrorResponse;
    console.error("[github-push] createCommit failed:", error);
    throw new Error(`Failed to create commit: ${error.message || response.statusText}`);
  }

  const commitData = await response.json() as GitHubCommitData;
  if (!commitData.sha) {
    throw new Error("GitHub returned no sha for commit");
  }

  return commitData;
}

async function updateBranchRef(
  token: string,
  repoFullName: string,
  branch: string,
  commitSha: string
): Promise<{ ok: boolean; error?: string }> {
  const response = await fetch(
    `https://api.github.com/repos/${repoFullName}/git/refs/heads/${branch}`,
    {
      method: "PATCH",
      headers: GITHUB_HEADERS(token),
      body: JSON.stringify({ sha: commitSha }),
    }
  );

  if (!response.ok) {
    const error = await response.json() as GitHubErrorResponse;
    console.error("[github-push] Ref update error:", error);
    return { ok: false, error: error.message || "Failed to update branch" };
  }

  return { ok: true };
}

// =============================================================================
// Main Push Function
// =============================================================================

export async function pushToGitHub(input: GitHubPushInput): Promise<GitHubPushResult> {
  const { files, repoName, branch = "main", commitMessage, pageTitle } = input;

  if (!files || !Array.isArray(files) || files.length === 0) {
    return { success: false, error: "No files provided" };
  }

  if (!repoName) {
    return { success: false, error: "No repoName provided" };
  }

  // Pre-flight: reject exports that exceed GitHub's tree entry limit
  if (files.length > TREE_ENTRY_LIMIT) {
    console.error(
      `[github-push] File count ${files.length} exceeds tree entry limit ${TREE_ENTRY_LIMIT}`
    );
    return {
      success: false,
      fileCount: files.length,
      error: `Too many files (${files.length}). GitHub supports up to ~${TREE_ENTRY_LIMIT} files per push. Try reducing images or splitting into multiple pages.`,
    };
  }

  if (files.length > TREE_ENTRY_WARNING) {
    console.warn(
      `[github-push] Large export: ${files.length} files (warning threshold: ${TREE_ENTRY_WARNING})`
    );
  }

  console.log(`[github-push] Pushing ${files.length} files to ${repoName}/${branch}`);

  // Get GitHub credentials from environment
  const appId = process.env.GITHUB_APP_ID;
  const privateKey = process.env.GITHUB_APP_PRIVATE_KEY;
  const installationId = process.env.GITHUB_APP_INSTALLATION_ID;

  if (!appId || !privateKey || !installationId) {
    console.error("[github-push] Missing GitHub App credentials");
    return { success: false, error: "GitHub App not configured" };
  }

  try {
    // Get installation access token
    console.log("[github-push] Getting installation access token...");
    const token = await getInstallationAccessToken(appId, privateKey, installationId);

    // Get the owner from installation
    console.log("[github-push] Getting installation owner...");
    const owner = await getInstallationOwner(token);
    const repoFullName = `${owner}/${repoName}`;

    console.log(`[github-push] Target repo: ${repoFullName}`);

    // Check if repo exists, create if not
    const repoExists = await checkRepoExists(token, repoFullName);
    if (!repoExists) {
      console.log(`[github-push] Creating repository ${repoName}...`);
      const createResult = await createRepository(token, repoName, pageTitle || repoName);
      if (!createResult.ok) {
        return { success: false, error: createResult.error };
      }
    }

    // Get branch info
    console.log(`[github-push] Getting branch ${branch}...`);
    const branchResult = await getBranch(token, repoFullName, branch);
    if (!branchResult.ok) {
      return { success: false, error: branchResult.error };
    }

    const { parentSha } = branchResult;

    // Fetch existing tree for delta comparison + base_tree usage
    const { treeSha: baseTreeSha, entries: existingEntries } =
      await getExistingTree(token, repoFullName, parentSha!);

    // Convert files to GitHub format
    const githubFiles = files.map((file) => {
      const { content, encoding } = getFileContent(file);
      return { path: file.path, content, encoding };
    });

    // Create blobs (skipping unchanged files)
    console.log(`[github-push] Processing ${githubFiles.length} files...`);
    const blobs = await createBlobs(token, repoFullName, githubFiles, existingEntries);

    // Build the tree payload.
    // When we have a base_tree, send only a delta (changed files + deletions
    // for files that existed in the base but not in the new set). This keeps
    // the createTree payload small and avoids 502s for large repos.
    // Without a base_tree (new repo, empty tree, or fetch failed), fall back
    // to a full tree so each push remains a clean snapshot.
    let treeEntries: TreeEntry[];
    let deletedCount = 0;
    if (baseTreeSha && existingEntries.size > 0) {
      const newPaths = new Set(githubFiles.map((f) => f.path));
      const changedEntries: TreeEntry[] = blobs.filter(
        (b) => existingEntries.get(b.path) !== b.sha
      );
      const deletions: TreeEntry[] = [];
      for (const path of existingEntries.keys()) {
        if (!newPaths.has(path)) {
          deletions.push({ path, mode: "100644", type: "blob", sha: null });
        }
      }
      deletedCount = deletions.length;
      treeEntries = [...changedEntries, ...deletions];
      console.log(
        `[github-push] Creating tree: ${changedEntries.length} changed + ${deletedCount} deleted (base_tree=${baseTreeSha.slice(0, 7)})`
      );
    } else {
      treeEntries = blobs;
      console.log(
        `[github-push] Creating tree with ${treeEntries.length} entries (no base_tree)...`
      );
    }

    // Pre-flight: validate tree entry count before API call
    if (treeEntries.length > TREE_ENTRY_LIMIT) {
      return {
        success: false,
        fileCount: treeEntries.length,
        error: `Too many tree entries (${treeEntries.length}). GitHub supports up to ~${TREE_ENTRY_LIMIT} per push. Try reducing images or splitting into multiple pages.`,
      };
    }

    // Create tree. For large deltas against an existing base_tree, stack
    // multiple createTree calls instead of one big payload: chunk the delta
    // and use each intermediate tree's SHA as the base_tree for the next
    // chunk. GitHub 502s on large materialized trees (see TREE_CHUNK_SIZE
    // comment) and stacking avoids that while still producing a single
    // final commit pointing to the last tree.
    let finalTreeSha: string;
    if (baseTreeSha && treeEntries.length > TREE_CHUNK_SIZE) {
      const chunkCount = Math.ceil(treeEntries.length / TREE_CHUNK_SIZE);
      console.log(
        `[github-push] Stacking tree: ${treeEntries.length} entries across ${chunkCount} chunks of ≤${TREE_CHUNK_SIZE}`
      );
      let currentBase: string = baseTreeSha;
      for (let i = 0; i < treeEntries.length; i += TREE_CHUNK_SIZE) {
        const chunk = treeEntries.slice(i, i + TREE_CHUNK_SIZE);
        const chunkIdx = i / TREE_CHUNK_SIZE + 1;
        const chunkTree = await createTree(token, repoFullName, chunk, currentBase);
        console.log(
          `[github-push] Tree chunk ${chunkIdx}/${chunkCount} ok (${chunk.length} entries, tree=${chunkTree.sha.slice(0, 7)})`
        );
        currentBase = chunkTree.sha;
      }
      finalTreeSha = currentBase;
    } else {
      const tree = await createTree(token, repoFullName, treeEntries, baseTreeSha);
      finalTreeSha = tree.sha;
    }

    // Create commit
    const message = commitMessage || `Update site - ${new Date().toISOString()}`;
    console.log(`[github-push] Creating commit: ${message}`);
    const commit = await createCommit(token, repoFullName, message, finalTreeSha, parentSha!);

    // Update branch reference
    console.log("[github-push] Updating branch reference...");
    const refResult = await updateBranchRef(token, repoFullName, branch, commit.sha);
    if (!refResult.ok) {
      return { success: false, error: refResult.error };
    }

    console.log(`[github-push] Success! Commit: ${commit.sha} (${blobs.length} files)`);

    return {
      success: true,
      commitSha: commit.sha,
      commitUrl: `https://github.com/${repoFullName}/commit/${commit.sha}`,
      repoUrl: `https://github.com/${repoFullName}`,
      fileCount: blobs.length,
    };
  } catch (error) {
    console.error("[github-push] Error:", error);
    const rawMessage = error instanceof Error ? error.message : String(error);
    return {
      success: false,
      fileCount: files.length,
      error: rawMessage,
    };
  }
}
