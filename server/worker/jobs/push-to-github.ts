import { join } from "node:path";
import { env } from "../config/env.js";
import { getInstallationAccessToken, getInstallationOwner } from "../../shared/github-auth.js";
import { pushToGitHub } from "../services/github-push.js";
import { updateJobStatus } from "../services/job-status.js";
import { getLocalSinkDir, writeExportFilesToLocalDir } from "../services/local-fs-sink.js";
import type { ExportFile } from "../services/github-push.js";

export async function handlePushToGitHub(
  jobId: string,
  targetRepo: string,
  files: ExportFile[]
): Promise<string> {
  console.log(`[push-to-github] Starting push for job: ${jobId} to repo: ${targetRepo}`);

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
      console.log(
        `[push-to-github] LOCAL sink: wrote ${fileCount.toString()} files to ${repoDir}`,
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
    console.log("[push-to-github] Getting installation access token...");
    const token = await getInstallationAccessToken(
      GITHUB_APP_ID,
      GITHUB_APP_PRIVATE_KEY,
      GITHUB_APP_INSTALLATION_ID
    );

    // Get owner from installation
    console.log("[push-to-github] Getting installation owner...");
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

    console.log(`[push-to-github] Push completed: ${commitUrl}`);
    return commitUrl;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`[push-to-github] Push failed for job ${jobId}:`, error);
    await updateJobStatus(jobId, "failed", { error: msg });
    throw error;
  }
}
