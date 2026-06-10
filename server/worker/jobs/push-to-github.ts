import { env } from "../config/env.js";
import { getInstallationAccessToken, getInstallationOwner } from "../../shared/github-auth.js";
import { pushToGitHub } from "../services/github-push.js";
import { updateJobStatus } from "../services/job-status.js";
import { claimJob } from "../services/job-claims.js";
import type { ExportFile } from "../services/github-push.js";

export async function handlePushToGitHub(
  jobId: string,
  targetRepo: string,
  files: ExportFile[]
): Promise<string> {
  console.log(`[push-to-github] Starting push for job: ${jobId} to repo: ${targetRepo}`);

  // Atomically claim the job → pushing. Skip if already done or claimed by
  // another delivery (idempotent). 'failed' is claimable so a re-enqueued job
  // can retry the push; 'pushing' is claimable so an interrupted attempt retries.
  const claimed = await claimJob(jobId, ["generated", "pushing", "failed"], "pushing");
  if (!claimed) {
    console.log(`[push-to-github] Job ${jobId} not claimable (already done or claimed) — skipping`);
    return "";
  }

  try {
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
    console.error(`[push-to-github] Push failed for job ${jobId}:`, error);
    // Re-throw so pg-boss retries; the worker runner marks the row 'failed'
    // only once retries are exhausted (status doesn't flap during retries).
    throw error instanceof Error ? error : new Error(String(error));
  }
}
