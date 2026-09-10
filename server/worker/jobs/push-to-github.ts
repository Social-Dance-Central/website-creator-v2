import { join } from "node:path";
import { getLogger } from "../../shared/logger.js";
import { env } from "../config/env.js";
import { getInstallationAccessToken, getInstallationOwner } from "../../shared/github-auth.js";
import { pushToGitHub } from "../services/github-push.js";
import { loadExportArtifact } from "../services/export-artifact.js";
import { updateJobStatus } from "../services/job-status.js";
import { isNonRetryableJobError, userFacingJobError } from "../../shared/job-errors.js";
import { getLocalSinkDir, writeExportFilesToLocalDir } from "../services/local-fs-sink.js";
import type { ExportFile } from "../services/github-push.js";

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

    // Push files to GitHub
    const result = await pushToGitHub({
      files,
      repoName: targetRepo,
      token,
      owner,
    });

    if (!result.success) {
      throw new Error(result.error ?? "Push failed with no error message");
    }

    const commitUrl = result.commitUrl ?? `https://github.com/${owner}/${targetRepo}`;

    await updateJobStatus(jobId, "done", {
      result: {
        commitUrl,
        repoUrl: result.repoUrl,
        commitSha: result.commitSha,
        fileCount: result.fileCount,
      },
    });

    getLogger().info({ commitUrl }, "push completed");
    return commitUrl;
  } catch (error) {
    const permanent = isNonRetryableJobError(error);
    // Full detail (GitHub API text, repo, stack) goes to the logs and Sentry
    // only; the persisted status carries a generic, user-safe message so raw
    // GitHub/internal errors never reach the site owner. See userFacingJobError.
    getLogger().error({ err: error, permanent }, "push failed");
    // See handleGenerateExport: permanent → failed (no retry); otherwise →
    // queued while pg-boss retries. NOTE: a retry after the commit itself
    // succeeded (e.g. the `done` status write failed) pushes the same tree
    // again and creates a second commit — bounded by retryLimit; follow-up.
    await updateJobStatus(jobId, permanent ? "failed" : "queued", { error: userFacingJobError(permanent) }).catch(
      (statusErr: unknown) => {
        getLogger().error({ err: statusErr }, "failed to record push failure");
      },
    );
    throw error;
  }
}
