import { join } from "node:path";
import { getLogger } from "../../shared/logger.js";
import { env } from "../config/env.js";
import { getInstallationAccessToken, getInstallationOwner } from "../../shared/github-auth.js";
import { pushToGitHub } from "../services/github-push.js";
import {
  updateJobStatus,
  recordJobRetry,
  isFinalAttempt,
  type JobAttempt,
} from "../services/job-status.js";
import { getLocalSinkDir, writeExportFilesToLocalDir } from "../services/local-fs-sink.js";
import type { ExportFile } from "../services/github-push.js";

export async function handlePushToGitHub(
  jobId: string,
  targetRepo: string,
  files: ExportFile[],
  attempt?: JobAttempt,
): Promise<string> {
  getLogger().info({ targetRepo }, "starting push");

  await updateJobStatus(jobId, "pushing");

  try {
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
      throw new Error(
        "GitHub App not configured — set GITHUB_APP_ID, GITHUB_APP_PRIVATE_KEY and GITHUB_APP_INSTALLATION_ID to push exports to a repo.",
      );
    }

    // Get installation access token
    getLogger().info("getting installation access token");
    const token = await getInstallationAccessToken(
      GITHUB_APP_ID,
      GITHUB_APP_PRIVATE_KEY,
      GITHUB_APP_INSTALLATION_ID
    );

    // Get owner from installation
    getLogger().info("getting installation owner");
    const owner = await getInstallationOwner(token);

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
    const msg = error instanceof Error ? error.message : String(error);
    getLogger().error({ err: error }, "push failed");
    // Only the LAST pg-boss attempt is terminal. Writing `failed` on an earlier
    // attempt would flicker back to `pushing` when the retry starts.
    try {
      if (attempt && !isFinalAttempt(attempt)) {
        await recordJobRetry(jobId, { ...attempt, error: msg });
      } else {
        await updateJobStatus(jobId, "failed", { error: msg });
      }
    } catch (statusError) {
      getLogger().error({ err: statusError }, "could not persist the failed job status");
    }
    throw error;
  }
}
