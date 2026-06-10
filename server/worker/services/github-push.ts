/**
 * @file server/worker/services/github-push.ts
 * @description GitHub push logic for the worker service.
 * Ported from oldeditor/server/lib/github-push.ts.
 */

import { createHash } from "crypto";

// =============================================================================
// Types
// =============================================================================

export interface ExportFile {
  path: string;
  content: string;
  encoding: "utf-8" | "base64";
}

export interface GitHubPushInput {
  files: ExportFile[];
  repoName: string;
  token: string;
  owner: string;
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

// GitHub API response types
interface GitHubErrorResponse {
  message?: string;
}

interface GitHubBranchData {
  commit: { sha: string };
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

interface GitHubCommitDetailData {
  tree: { sha: string };
}

interface GitHubRecursiveTreeEntry {
  path: string;
  sha: string;
  type: string;
}

interface GitHubRecursiveTreeData {
  tree: GitHubRecursiveTreeEntry[];
}

type TreeEntry = {
  path: string;
  mode: "100644";
  type: "blob";
  sha: string | null;
};

// =============================================================================
// Constants
// =============================================================================

const FETCH_TIMEOUT_MS = 30_000;
const TREE_FETCH_TIMEOUT_MS = 60_000;
const TREE_MAX_RETRIES = 3;
const TREE_RETRY_BASE_DELAY_MS = 5_000;
const TREE_ENTRY_LIMIT = 5_000;
const TREE_ENTRY_WARNING = 3_000;
const TREE_CHUNK_SIZE = 100;
const BLOB_CONCURRENCY = 10;
const BATCH_DELAY_MS = 1500;
const MAX_RETRIES = 3;
const BASE_DELAY_MS = 1000;

// =============================================================================
// GitHub API Helpers
// =============================================================================

function githubHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github.v3+json",
    "Content-Type": "application/json",
    "User-Agent": "SocialDanceCentral-Export",
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => { setTimeout(resolve, ms); });
}

/**
 * Fetch wrapper with exponential backoff retry and request timeout.
 * Retries up to 3 times on 5xx and 429/403+Retry-After.
 */
async function fetchWithRetry(
  url: string,
  options: RequestInit,
  label: string,
  timeoutMs: number = FETCH_TIMEOUT_MS
): Promise<Response> {
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timeoutHandle = setTimeout(() => { controller.abort(); }, timeoutMs);

    let response: Response;
    try {
      response = await fetch(url, { ...options, signal: controller.signal });
    } catch (err) {
      clearTimeout(timeoutHandle);
      if (err instanceof DOMException && err.name === "AbortError") {
        if (attempt < MAX_RETRIES) {
          const backoff = BASE_DELAY_MS * Math.pow(2, attempt);
          const secs = String(Math.round(backoff / 1000));
          console.log(
            `[github-push] Retry ${String(attempt + 1)}/${String(MAX_RETRIES)} for ${label} (timeout), waiting ${secs}s...`
          );
          await delay(backoff);
          continue;
        }
        throw new Error(`Request timed out after ${String(timeoutMs / 1000)}s for ${label}`);
      }
      throw err;
    } finally {
      clearTimeout(timeoutHandle);
    }

    const { status } = response;
    const isServerError = status >= 500;
    const retryAfter = response.headers.get("retry-after");
    const isRateLimited = status === 429 || (status === 403 && retryAfter !== null);

    if ((!isServerError && !isRateLimited) || attempt === MAX_RETRIES) {
      return response;
    }

    let backoff: number;
    if (isRateLimited && retryAfter !== null) {
      backoff = (parseInt(retryAfter, 10) || 60) * 1000;
    } else {
      backoff = BASE_DELAY_MS * Math.pow(2, attempt);
    }

    const reason = isRateLimited ? "rate limited" : `HTTP ${String(status)}`;
    console.log(
      `[github-push] Retry ${String(attempt + 1)}/${String(MAX_RETRIES)} for ${label} (${reason}), waiting ${String(Math.round(backoff / 1000))}s...`
    );
    await response.text().catch(() => undefined);
    await delay(backoff);
  }

  throw new Error("fetchWithRetry: unreachable");
}

/**
 * Compute a Git blob SHA-1 locally using GitHub's algorithm:
 * sha1("blob {byte_length}\0{raw_bytes}")
 */
function computeGitBlobSha(content: string, encoding: "utf-8" | "base64"): string {
  const raw = encoding === "base64"
    ? Buffer.from(content, "base64")
    : Buffer.from(content, "utf-8");
  const header = `blob ${String(raw.length)}\0`;
  const store = Buffer.concat([Buffer.from(header), raw]);
  return createHash("sha1").update(store).digest("hex");
}

// =============================================================================
// Core GitHub Operations
// =============================================================================

/**
 * Fetch the existing tree for a commit for delta comparison.
 */
export async function getExistingTree(
  token: string,
  repoFullName: string,
  commitSha: string
): Promise<{ treeSha: string | null; entries: Map<string, string> }> {
  const empty = { treeSha: null, entries: new Map<string, string>() };
  try {
    const commitResp = await fetchWithRetry(
      `https://api.github.com/repos/${repoFullName}/git/commits/${commitSha}`,
      { headers: githubHeaders(token) },
      "get-existing-commit"
    );
    if (!commitResp.ok) return empty;

    const commitData = await commitResp.json() as GitHubCommitDetailData;
    const treeSha = commitData.tree.sha;
    if (!treeSha) return empty;

    const treeResp = await fetchWithRetry(
      `https://api.github.com/repos/${repoFullName}/git/trees/${treeSha}?recursive=1`,
      { headers: githubHeaders(token) },
      "get-existing-tree"
    );
    if (!treeResp.ok) return { treeSha, entries: new Map() };

    const treeData = await treeResp.json() as GitHubRecursiveTreeData;
    const entries = new Map<string, string>();
    for (const entry of treeData.tree) {
      if (entry.type === "blob") {
        entries.set(entry.path, entry.sha);
      }
    }

    console.info(`[github-push] Existing tree: ${String(entries.size)} files found`);
    return { treeSha, entries };
  } catch {
    console.log("[github-push] Could not fetch existing tree, will upload all files");
    return empty;
  }
}

/**
 * Create blobs for files, skipping unchanged ones via delta comparison.
 */
export async function createBlobs(
  token: string,
  repoFullName: string,
  files: ExportFile[],
  existingTree?: Map<string, string>
): Promise<{ path: string; mode: "100644"; type: "blob"; sha: string }[]> {
  const toUpload: ExportFile[] = [];
  const skipped: { path: string; mode: "100644"; type: "blob"; sha: string }[] = [];

  if (existingTree && existingTree.size > 0) {
    for (const file of files) {
      const localSha = computeGitBlobSha(file.content, file.encoding);
      const remoteSha = existingTree.get(file.path);
      if (remoteSha === localSha) {
        skipped.push({ path: file.path, mode: "100644", type: "blob", sha: localSha });
      } else {
        toUpload.push(file);
      }
    }
    console.log(
      `[github-push] Blobs: ${String(skipped.length)} unchanged, ${String(toUpload.length)} to upload of ${String(files.length)} total`
    );
  } else {
    toUpload.push(...files);
  }

  const uploaded: { path: string; mode: "100644"; type: "blob"; sha: string }[] = [];

  if (toUpload.length > 0) {
    console.log(`[github-push] Creating ${String(toUpload.length)} blobs (concurrency: ${String(BLOB_CONCURRENCY)})...`);

    for (let i = 0; i < toUpload.length; i += BLOB_CONCURRENCY) {
      const batch = toUpload.slice(i, i + BLOB_CONCURRENCY);

      const batchResults = await Promise.all(
        batch.map(async (file) => {
          const response = await fetchWithRetry(
            `https://api.github.com/repos/${repoFullName}/git/blobs`,
            {
              method: "POST",
              headers: githubHeaders(token),
              body: JSON.stringify({ content: file.content, encoding: file.encoding }),
            },
            `blob:${file.path}`
          );

          if (!response.ok) {
            const error = await response.json().catch(() => ({})) as GitHubErrorResponse;
            throw new Error(
              `Failed to create blob for "${file.path}": ${error.message ?? response.statusText}`
            );
          }

          const blobData = await response.json() as GitHubBlobData;
          if (!blobData.sha) {
            throw new Error(`GitHub returned no sha for blob "${file.path}"`);
          }

          return { path: file.path, mode: "100644" as const, type: "blob" as const, sha: blobData.sha };
        })
      );

      uploaded.push(...batchResults);
      console.log(`[github-push] Blobs created: ${String(uploaded.length)}/${String(toUpload.length)}`);

      if (i + BLOB_CONCURRENCY < toUpload.length) {
        await delay(BATCH_DELAY_MS);
      }
    }
  }

  return [...skipped, ...uploaded];
}

/**
 * Create a Git tree with dedicated retry logic.
 */
export async function createTree(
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
      const retryDelay = TREE_RETRY_BASE_DELAY_MS * Math.pow(2, treeAttempt - 1);
      console.log(
        `[github-push] createTree retry ${String(treeAttempt)}/${String(TREE_MAX_RETRIES)}, waiting ${String(retryDelay / 1000)}s...`
      );
      await delay(retryDelay);
    }

    try {
      const response = await fetchWithRetry(
        `https://api.github.com/repos/${repoFullName}/git/trees`,
        {
          method: "POST",
          headers: githubHeaders(token),
          body: JSON.stringify(body),
        },
        "createTree",
        TREE_FETCH_TIMEOUT_MS
      );

      if (!response.ok) {
        const error = await response.json().catch(() => ({})) as GitHubErrorResponse;
        const { status } = response;
        const msg = error.message ?? response.statusText;

        console.error(
          `[github-push] createTree failed (HTTP ${String(status)}, attempt ${String(treeAttempt + 1)}/${String(TREE_MAX_RETRIES + 1)}):`,
          error
        );

        if (status === 422 || status >= 500) {
          lastError = new Error(
            `Failed to create tree (${String(entries.length)} entries, HTTP ${String(status)}): ${msg}`
          );
          continue;
        }

        throw new Error(
          `Failed to create tree (${String(entries.length)} entries, HTTP ${String(status)}): ${msg}`
        );
      }

      const treeData = await response.json() as GitHubTreeData;
      if (!treeData.sha) {
        throw new Error("GitHub returned no sha for tree");
      }

      if (treeAttempt > 0) {
        console.log(`[github-push] createTree succeeded on retry ${String(treeAttempt)}`);
      }

      return treeData;
    } catch (err) {
      if (err instanceof Error && err.message.includes("timed out")) {
        lastError = err;
        console.error(
          `[github-push] createTree timed out (attempt ${String(treeAttempt + 1)}/${String(TREE_MAX_RETRIES + 1)})`
        );
        continue;
      }
      throw err;
    }
  }

  throw lastError ?? new Error("Failed to create tree after all retries");
}

/**
 * Create a Git commit.
 */
export async function createCommit(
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
      headers: githubHeaders(token),
      body: JSON.stringify({ message, tree: treeSha, parents: [parentSha] }),
    },
    "createCommit"
  );

  if (!response.ok) {
    const error = await response.json().catch(() => ({})) as GitHubErrorResponse;
    throw new Error(`Failed to create commit: ${error.message ?? response.statusText}`);
  }

  const commitData = await response.json() as GitHubCommitData;
  if (!commitData.sha) {
    throw new Error("GitHub returned no sha for commit");
  }

  return commitData;
}

/**
 * Update branch ref to point to a new commit.
 */
export async function updateBranchRef(
  token: string,
  repoFullName: string,
  branch: string,
  commitSha: string,
  expectedParentSha: string
): Promise<void> {
  // Compare-and-swap: re-read the branch head and confirm it still matches the
  // parent the new commit was built on. If another push advanced the branch in
  // the meantime, abort instead of overwriting it. (force:false also makes
  // GitHub reject a non-fast-forward update, but the explicit check yields a
  // clear error and avoids relying on that default.)
  const currentSha = await getBranchParentSha(token, repoFullName, branch);
  if (currentSha !== expectedParentSha) {
    throw new Error(
      `Branch ${branch} advanced concurrently (expected ${expectedParentSha.slice(0, 7)}, found ${currentSha.slice(0, 7)}); aborting push to avoid overwriting another commit.`
    );
  }

  const response = await fetchWithRetry(
    `https://api.github.com/repos/${repoFullName}/git/refs/heads/${branch}`,
    {
      method: "PATCH",
      headers: githubHeaders(token),
      body: JSON.stringify({ sha: commitSha, force: false }),
    },
    "update-branch-ref"
  );

  if (!response.ok) {
    const error = await response.json().catch(() => ({})) as GitHubErrorResponse;
    throw new Error(`Failed to update branch ref: ${error.message ?? response.statusText}`);
  }
}

// =============================================================================
// Repo Management
// =============================================================================

async function checkRepoExists(token: string, repoFullName: string): Promise<boolean> {
  const response = await fetchWithRetry(
    `https://api.github.com/repos/${repoFullName}`,
    { headers: githubHeaders(token) },
    "check-repo-exists"
  );
  return response.status === 200;
}

async function getBranchParentSha(
  token: string,
  repoFullName: string,
  branch: string
): Promise<string> {
  const response = await fetchWithRetry(
    `https://api.github.com/repos/${repoFullName}/branches/${branch}`,
    { headers: githubHeaders(token) },
    "get-branch-parent-sha"
  );

  if (!response.ok) {
    const error = await response.json().catch(() => ({})) as GitHubErrorResponse;
    throw new Error(`Failed to fetch branch: ${error.message ?? response.statusText}`);
  }

  const branchData = await response.json() as GitHubBranchData;
  return branchData.commit.sha;
}

// =============================================================================
// Main Push Orchestrator
// =============================================================================

export async function pushToGitHub(input: GitHubPushInput): Promise<GitHubPushResult> {
  const { files, token, owner, branch = "main", commitMessage } = input;
  const repoName = input.repoName.trim();

  if (files.length === 0) {
    return { success: false, error: "No files provided" };
  }

  if (!repoName) {
    return { success: false, error: "No repoName provided" };
  }

  if (files.length > TREE_ENTRY_LIMIT) {
    return {
      success: false,
      fileCount: files.length,
      error: `Too many files (${String(files.length)}). GitHub supports up to ~${String(TREE_ENTRY_LIMIT)} files per push.`,
    };
  }

  if (files.length > TREE_ENTRY_WARNING) {
    console.warn(
      `[github-push] Large export: ${String(files.length)} files (warning threshold: ${String(TREE_ENTRY_WARNING)})`
    );
  }

  const repoFullName = `${owner}/${repoName}`;
  console.log(`[github-push] Pushing ${String(files.length)} files to ${repoFullName}/${branch}`);

  try {
    // Repos are NOT created automatically — the GitHub App lacks Administration
    // permission. The repo must already exist (with an initialized default branch).
    const repoExists = await checkRepoExists(token, repoFullName);
    if (!repoExists) {
      return {
        success: false,
        error: `Repository ${repoFullName} not found. Create it on GitHub first — repos are not created automatically.`,
      };
    }

    console.log(`[github-push] Getting branch ${branch}...`);
    const parentSha = await getBranchParentSha(token, repoFullName, branch);

    const { treeSha: baseTreeSha, entries: existingEntries } =
      await getExistingTree(token, repoFullName, parentSha);

    console.log(`[github-push] Processing ${String(files.length)} files...`);
    const blobs = await createBlobs(token, repoFullName, files, existingEntries);

    let treeEntries: TreeEntry[];
    if (baseTreeSha !== null && existingEntries.size > 0) {
      const newPaths = new Set(files.map((f) => f.path));
      const changedEntries: TreeEntry[] = blobs.filter(
        (b) => existingEntries.get(b.path) !== b.sha
      );
      const deletions: TreeEntry[] = [];
      for (const path of existingEntries.keys()) {
        if (!newPaths.has(path)) {
          deletions.push({ path, mode: "100644", type: "blob", sha: null });
        }
      }
      treeEntries = [...changedEntries, ...deletions];
      console.log(
        `[github-push] Tree delta: ${String(changedEntries.length)} changed + ${String(deletions.length)} deleted (base_tree=${baseTreeSha.slice(0, 7)})`
      );
    } else {
      treeEntries = blobs;
      console.log(`[github-push] Full tree: ${String(treeEntries.length)} entries (no base_tree)`);
    }

    if (treeEntries.length === 0) {
      console.log(
        "[github-push] No changes — branch already matches generated output; skipping commit."
      );
      return {
        success: true,
        commitSha: parentSha,
        commitUrl: `https://github.com/${repoFullName}/commit/${parentSha}`,
        repoUrl: `https://github.com/${repoFullName}`,
        fileCount: blobs.length,
      };
    }

    if (treeEntries.length > TREE_ENTRY_LIMIT) {
      return {
        success: false,
        fileCount: treeEntries.length,
        error: `Too many tree entries (${String(treeEntries.length)}). Max is ~${String(TREE_ENTRY_LIMIT)}.`,
      };
    }

    let finalTreeSha: string;
    if (baseTreeSha !== null && treeEntries.length > TREE_CHUNK_SIZE) {
      const chunkCount = Math.ceil(treeEntries.length / TREE_CHUNK_SIZE);
      console.log(
        `[github-push] Stacking tree: ${String(treeEntries.length)} entries across ${String(chunkCount)} chunks of ≤${String(TREE_CHUNK_SIZE)}`
      );
      let currentBase = baseTreeSha;
      for (let i = 0; i < treeEntries.length; i += TREE_CHUNK_SIZE) {
        const chunk = treeEntries.slice(i, i + TREE_CHUNK_SIZE);
        const chunkIdx = Math.floor(i / TREE_CHUNK_SIZE) + 1;
        const chunkTree = await createTree(token, repoFullName, chunk, currentBase);
        console.log(
          `[github-push] Tree chunk ${String(chunkIdx)}/${String(chunkCount)} ok (${String(chunk.length)} entries, tree=${chunkTree.sha.slice(0, 7)})`
        );
        currentBase = chunkTree.sha;
      }
      finalTreeSha = currentBase;
    } else {
      const tree = await createTree(token, repoFullName, treeEntries, baseTreeSha);
      finalTreeSha = tree.sha;
    }

    const message = commitMessage ?? `Update site - ${new Date().toISOString()}`;
    console.log(`[github-push] Creating commit: ${message}`);
    const commit = await createCommit(token, repoFullName, message, finalTreeSha, parentSha);

    console.log("[github-push] Updating branch reference...");
    await updateBranchRef(token, repoFullName, branch, commit.sha, parentSha);

    console.log(`[github-push] Success! Commit: ${commit.sha} (${String(blobs.length)} files)`);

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
    return { success: false, fileCount: files.length, error: rawMessage };
  }
}
