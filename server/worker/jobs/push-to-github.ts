import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { getLogger } from "../../shared/logger.js";
import { env } from "../config/env.js";
import { insertPageSnapshot, parseFullPageSnapshotContent } from "../../shared/page-snapshot.js";
import {
  getInstallationAccessToken,
  getInstallationOwner,
  getRepositoryVisibility,
} from "../../shared/github-auth.js";
import { pushToGitHub } from "../services/github-push.js";
import { loadExportArtifact } from "../services/export-artifact.js";
import { updateJobStatus } from "../services/job-status.js";
import {
  isNonRetryableJobError,
  isPermanentGitPushError,
  NonRetryableJobError,
  userFacingJobError,
} from "../../shared/job-errors.js";
import { getLocalSinkDir, writeExportFilesToLocalDir } from "../services/local-fs-sink.js";
import type { ExportFile } from "../services/github-push.js";

const PUBLIC_REPOSITORY_MESSAGE =
  "Publishing is blocked because the configured GitHub repository is public. Make it private and try again.";

/**
 * Record a published-version snapshot (Phase 3, B1) once a repo push has reached
 * the terminal `done` state — i.e. the content actually shipped. The snapshot
 * content is `full-page.json` (the recovery artifact that was just pushed), so
 * the snapshot equals exactly what shipped. `page_id` / `created_by` come from
 * the export_jobs row. Best-effort: a snapshot failure must NEVER fail an
 * already-successful push, so this only logs.
 */
async function recordPublishSnapshot(jobId: string, files: ExportFile[]): Promise<void> {
  try {
    const url = env.VITE_SUPABASE_URL;
    const key = env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      getLogger().warn("skipping published-version snapshot: service client not configured");
      return;
    }
    const fullPageFile = files.find((f) => f.path === "full-page.json");
    if (!fullPageFile) {
      getLogger().warn({ jobId }, "skipping published-version snapshot: full-page.json absent");
      return;
    }
    const parsed = parseFullPageSnapshotContent(fullPageFile.content);
    if (!parsed) {
      getLogger().warn({ jobId }, "skipping published-version snapshot: unrecognized full-page.json");
      return;
    }
    const supabase = createClient(url, key);
    const { data: jobRow } = await supabase
      .from("export_jobs")
      .select("page_id, user_id")
      .eq("id", jobId)
      .single();
    const pageId = jobRow?.page_id as string | undefined;
    if (!pageId) {
      getLogger().warn({ jobId }, "skipping published-version snapshot: no page for job");
      return;
    }
    await insertPageSnapshot(supabase, {
      pageId,
      createdBy: (jobRow?.user_id as string | undefined) ?? null,
      version: parsed.version,
      content: parsed.content,
    });
    getLogger().info({ jobId, pageId, version: parsed.version }, "recorded published-version snapshot");
  } catch (snapshotErr) {
    getLogger().error(
      { err: snapshotErr, jobId },
      "failed to record published-version snapshot (push already succeeded)",
    );
  }
}

export async function handlePushToGitHub(
  jobId: string,
  targetRepo: string,
  artifact: ExportFile[] | string,
): Promise<string> {
  getLogger().info({ targetRepo }, "starting push");

  await updateJobStatus(jobId, "pushing");

  try {
    // TIMING: the ~30s slow-publish stall lives in this pre-clone phase (git
    // itself is ~2s — see github-push timing logs). Time each step to pin it:
    // R2 artifact load vs the two GitHub App API calls (token / owner).
    const artifactStartedAt = Date.now();
    const files = typeof artifact === "string" ? await loadExportArtifact(jobId, artifact) : artifact;
    getLogger().info(
      { durationMs: Date.now() - artifactStartedAt, fromArtifact: typeof artifact === "string", fileCount: files.length },
      "artifact loaded",
    );
    // Local sink: mock the GitHub push by writing the repo files to disk. Lets the
    // full publish pipeline run end-to-end locally without GitHub credentials.
    const localSinkDir = getLocalSinkDir();
    if (localSinkDir) {
      const safeRepo = targetRepo.replace(/[^a-zA-Z0-9._-]/g, "_");
      const repoDir = join(localSinkDir, jobId, "github", safeRepo);
      const fileCount = writeExportFilesToLocalDir(repoDir, files);
      const commitUrl = `file://${repoDir}`;
      await updateJobStatus(jobId, "done", {
        result: { commitUrl, repoUrl: commitUrl, fileCount, mock: "local-fs" },
      });
      await recordPublishSnapshot(jobId, files);
      getLogger().info(
        { fileCount, dir: repoDir },
        "local sink: wrote files",
      );
      return commitUrl;
    }

    const { GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY, GITHUB_APP_INSTALLATION_ID } = env;

    if (!GITHUB_APP_ID || !GITHUB_APP_PRIVATE_KEY || !GITHUB_APP_INSTALLATION_ID) {
      // Retryable on purpose: a missing env var is fixed by a redeploy, and
      // queuePolicy bounds the retries (then dead-letters to `failed`).
      throw new Error(
        "GitHub App not configured — set GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY and GITHUB_APP_INSTALLATION_ID to push exports to a repo.",
      );
    }

    // Get installation access token
    getLogger().info("getting installation access token");
    const tokenStartedAt = Date.now();
    const token = await getInstallationAccessToken(
      GITHUB_APP_ID,
      GITHUB_APP_PRIVATE_KEY,
      GITHUB_APP_INSTALLATION_ID
    );
    getLogger().info({ durationMs: Date.now() - tokenStartedAt }, "installation token acquired");

    // Get owner from installation
    getLogger().info("getting installation owner");
    const ownerStartedAt = Date.now();
    const owner = await getInstallationOwner(token);
    getLogger().info({ durationMs: Date.now() - ownerStartedAt }, "installation owner resolved");

    // full-page.json is an Admin recovery artifact and intentionally includes
    // unpublished blog drafts. The product contract requires repository targets
    // to be private, so verify that invariant immediately before every push.
    const visibility = await getRepositoryVisibility(token, owner, targetRepo);
    if (visibility === "missing") {
      throw new NonRetryableJobError("Configured GitHub repository was not found");
    }
    if (visibility === "public") {
      throw new NonRetryableJobError(PUBLIC_REPOSITORY_MESSAGE);
    }

    // Push files to GitHub
    const result = await pushToGitHub({
      files,
      repoName: targetRepo,
      token,
      owner,
    });

    if (!result.success) {
      const message = result.error ?? "Push failed with no error message";
      // A permanent authz failure (App lacks contents:write, repo not in the
      // installation, rejected credentials) will fail identically on every retry,
      // so dead-letter it to `failed` rather than letting pg-boss replay the whole
      // clone→commit→push. Transient failures (non-fast-forward, 5xx, timeout,
      // missing branch) stay a plain Error and remain retryable.
      throw isPermanentGitPushError(message)
        ? new NonRetryableJobError(message)
        : new Error(message);
    }

    const commitUrl = result.commitUrl ?? `https://github.com/${owner}/${targetRepo}`;

    // The git push has ALREADY fully succeeded at this point — a failure to
    // persist the "done" status must not be treated as a push failure. Letting
    // it fall through to the catch block below was the bug: isNonRetryableJobError
    // would see a DB/network blip (not a permanent push error), mark the job
    // retryable, and pg-boss would replay this whole handler — re-clone,
    // re-commit, re-push — creating a second commit on a repo the caller
    // already believes is done. Chosen over "check remote HEAD before
    // committing" (the file's own follow-up note) because that would need a new
    // GitHub API call plus diff-against-HEAD logic in github-push.ts just to
    // detect a no-op; this only changes what happens after the point of no
    // return, with no new I/O and no risk to the push path itself. Isolate the
    // write in its own try/catch and treat a failure here as terminal success:
    // log it, don't rethrow.
    try {
      await updateJobStatus(jobId, "done", {
        result: {
          commitUrl,
          repoUrl: result.repoUrl,
          commitSha: result.commitSha,
          fileCount: result.fileCount,
        },
      });
    } catch (statusErr) {
      getLogger().error(
        { err: statusErr, commitUrl },
        "push succeeded but failed to record done status — not retrying (would duplicate the commit)",
      );
    }

    // Terminal success: snapshot exactly what shipped (full-page.json) into the
    // published-version history. Best-effort — never fails the completed push.
    await recordPublishSnapshot(jobId, files);

    getLogger().info({ commitUrl }, "push completed");
    return commitUrl;
  } catch (error) {
    const permanent = isNonRetryableJobError(error);
    // Full detail (GitHub API text, repo, stack) goes to the logs and Sentry
    // only; the persisted status carries a generic, user-safe message so raw
    // GitHub/internal errors never reach the site owner. See userFacingJobError.
    getLogger().error({ err: error, permanent }, "push failed");
    // See handleGenerateExport: permanent → failed (no retry); otherwise →
    // queued while pg-boss retries. The `done` status write is no longer part
    // of this — it's isolated in its own try/catch above, so a failure there
    // no longer lands here and no longer triggers a duplicate-commit retry.
    // A retry can still duplicate the commit if the process crashes between
    // pushToGitHub() returning success and the `done` write actually landing
    // (a much smaller window) — bounded by retryLimit; unresolved follow-up.
    const safeError = isNonRetryableJobError(error) && error.message === PUBLIC_REPOSITORY_MESSAGE
      ? PUBLIC_REPOSITORY_MESSAGE
      : userFacingJobError(permanent);
    await updateJobStatus(jobId, permanent ? "failed" : "queued", { error: safeError }).catch(
      (statusErr: unknown) => {
        getLogger().error({ err: statusErr }, "failed to record push failure");
      },
    );
    throw error;
  }
}
