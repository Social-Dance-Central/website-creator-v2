/**
 * @file server/worker/services/github-push.ts
 * @description Publish an exported site to its GitHub repo with a single git
 * smart-HTTP packfile push (git CLI), instead of N per-file REST Git-Data-API
 * calls. git computes the delta and sends one packfile, so the work is a
 * constant handful of round-trips regardless of how many files changed — it does
 * not trip GitHub's secondary rate limit the way a burst of blob POSTs did.
 *
 * Auth: the GitHub App installation token (see server/shared/github-auth.ts) is
 * fed to git as the HTTPS password via GIT_ASKPASS reading an env var — never on
 * the argv or persisted in .git/config, so it cannot leak into `ps` output, the
 * repo config, or logs. The remote username is the conventional `x-access-token`.
 *
 * Requires a `git` binary in the worker runtime image (installed in the
 * Dockerfile runtime stage).
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtempSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { getLogger } from "../../shared/logger.js";
import { writeExportFilesToLocalDir } from "./local-fs-sink.js";
import type { ExportFile } from "./export-file.js";

const execFileAsync = promisify(execFile);

// =============================================================================
// Types
// =============================================================================

// Re-exported so existing `import { ExportFile } from ".../github-push.js"` sites
// keep working; the canonical definition lives in ./export-file.ts to avoid an
// import cycle with local-fs-sink.
export type { ExportFile } from "./export-file.js";

export interface GitHubPushInput {
  files: ExportFile[];
  repoName: string;
  token: string;
  owner: string;
  branch?: string;
  commitMessage?: string;
  pageTitle?: string;
  /**
   * TEST-ONLY: clone/push against this URL instead of github.com (e.g. a local
   * `file://` bare repo). Production never sets it — the github.com HTTPS URL is
   * derived from `owner`/`repoName`.
   */
  remoteUrl?: string;
}

export interface GitHubPushResult {
  success: boolean;
  commitSha?: string;
  commitUrl?: string;
  repoUrl?: string;
  error?: string;
  fileCount?: number;
}

// =============================================================================
// Constants
// =============================================================================

const GIT_TIMEOUT_MS = 5 * 60_000;
const GIT_MAX_BUFFER = 64 * 1024 * 1024;
// A sanity ceiling; a single site is ~130 files. git itself scales far past this.
const FILE_COUNT_LIMIT = 20_000;
const COMMITTER_NAME = "Social Dance Central";
const COMMITTER_EMAIL = "bot@socialdancecentral.com";

// =============================================================================
// Helpers
// =============================================================================

/** Replace any occurrence of the secret in a string with a redaction marker. */
function redactToken(text: string, token: string): string {
  return token ? text.split(token).join("***") : text;
}

/**
 * Build a compact, high-signal reason string from a failed git subprocess.
 *
 * Why this exists: a failed `git push` run under GITHUB_PUSH_TRACE floods stderr
 * with the GIT_CURL_VERBOSE handshake, and git's ACTUAL reason (`remote:` /
 * `fatal:` / `! [rejected]`) is at the very END. Node folds that whole stderr
 * into `error.message`; Sentry then truncates the message HEAD-first (~8 KB
 * exception-value cap) and drops the real reason — every push failure reads as an
 * opaque handshake dump (see Sentry 146298076). So: pull git's human-facing
 * diagnostic lines out (or, failing that, keep the message TAIL, not the head),
 * prefix the exit code, and cap the result so the reason survives truncation.
 *
 * Exported for unit testing.
 */
export function summarizeGitError(error: unknown): string {
  const err = error as { message?: unknown; stderr?: unknown; stdout?: unknown; code?: unknown };
  const stderr = typeof err.stderr === "string" ? err.stderr : "";
  const stdout = typeof err.stdout === "string" ? err.stdout : "";

  // Keep only git's human-facing diagnostic lines; drop the curl/trace noise
  // (`== Info:`, `=> Send`, `<= Recv`, and the `HH:MM:SS.uuuuuu file.c:NN` trace
  // prefixes are all excluded because they don't start with a git keyword). These
  // patterns cover permission (`remote:` / `403`), non-fast-forward (`! [rejected]`,
  // `error:`, `hint:`) and auth (`fatal:`) failures.
  const meaningful = `${stderr}\n${stdout}`
    .split("\n")
    .map((l) => l.trimEnd())
    .filter(
      (l) =>
        /^(remote:|fatal:|error:|hint:|warning:|To )/i.test(l.trimStart()) ||
        /^\s*!\s*\[/.test(l) ||
        /denied|rejected|returned error|authentication failed|repository not found/i.test(l),
    )
    .filter((l, i, a) => l !== a[i - 1]) // collapse consecutive duplicates
    .slice(-20);

  let reason: string;
  if (meaningful.length > 0) {
    reason = meaningful.join("\n");
  } else {
    // No recognizable git diagnostic (unusual): keep the message TAIL so we keep
    // the end (where the reason lives), not the head Sentry would otherwise show.
    const raw = typeof err.message === "string" ? err.message : String(error);
    reason = raw.length > 1500 ? `…${raw.slice(-1500)}` : raw;
  }

  const code = err.code;
  const prefix =
    typeof code === "number" || typeof code === "string" ? `git exited with code ${String(code)}\n` : "";
  return `${prefix}${reason}`.slice(-2000);
}

// =============================================================================
// Main Push Orchestrator
// =============================================================================

export async function pushToGitHub(input: GitHubPushInput): Promise<GitHubPushResult> {
  const { files, token, owner, branch = "main", commitMessage } = input;
  const repoName = input.repoName.trim();

  if (files.length === 0) return { success: false, error: "No files provided" };
  if (!repoName) return { success: false, error: "No repoName provided" };
  if (files.length > FILE_COUNT_LIMIT) {
    return {
      success: false,
      fileCount: files.length,
      error: `Too many files (${String(files.length)}). Limit is ~${String(FILE_COUNT_LIMIT)}.`,
    };
  }

  const repoFullName = `${owner}/${repoName}`;
  const repoUrl = `https://github.com/${repoFullName}`;
  // Username in the URL is required so git asks GIT_ASKPASS for the password;
  // the token itself is NOT in the URL (it comes from the env-backed askpass).
  const remoteUrl = input.remoteUrl ?? `https://x-access-token@github.com/${repoFullName}.git`;

  const scratch = mkdtempSync(join(tmpdir(), "gh-push-"));
  const repoDir = join(scratch, "repo");
  const askpass = join(scratch, "askpass.sh");

  getLogger().info({ repoFullName, branch, fileCount: files.length }, "pushing files (packfile)");

  try {
    // Askpass prints the token from the environment. Keeping it out of argv and
    // config is the whole point — env is visible only to this process's own uid.
    writeFileSync(askpass, '#!/bin/sh\nprintf "%s" "$GIT_ASKPASS_TOKEN"\n', { mode: 0o700 });

    const gitEnv: NodeJS.ProcessEnv = {
      ...process.env,
      GIT_ASKPASS: askpass,
      GIT_ASKPASS_TOKEN: token,
      GIT_TERMINAL_PROMPT: "0",
      GIT_CONFIG_NOSYSTEM: "1",
      // Point HOME at the scratch dir so no developer/CI ~/.gitconfig leaks in.
      HOME: scratch,
      // Pin git's smart-HTTP transport to HTTP/1.1. GitHub's HTTP/2 endpoint
      // intermittently drops a multiplexed stream mid-push — curl reports
      // `HTTP/2 stream N was not closed cleanly: PROTOCOL_ERROR (err 1)` and git
      // fails the whole push (Sentry WEBSITECREATOR-WORKER-D). HTTP/1.1 opens one
      // connection per request with no stream multiplexing, so it isn't exposed
      // to that fault; it was git's default for years and is fully supported by
      // GitHub. Injected via git's env-config (not argv) so it applies to every
      // runGit call — clone and push alike.
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "http.version",
      GIT_CONFIG_VALUE_0: "HTTP/1.1",
    };

    // INSTRUMENTATION: time every git subcommand so a slow publish can be pinned
    // to a specific step (clone vs push) from the logs alone — the push subprocess
    // can stay alive long after GitHub has the objects (its `pushed_at` updates
    // immediately) while the HTTP response is held open, e.g. secondary-rate-limit
    // backoff. `extraEnv` lets the caller layer on git's own tracing for one call.
    const runGit = async (args: string[], cwd: string, extraEnv?: NodeJS.ProcessEnv) => {
      const gitCmd = args[0];
      const startedAt = Date.now();
      try {
        const out = await execFileAsync("git", args, {
          cwd,
          env: extraEnv ? { ...gitEnv, ...extraEnv } : gitEnv,
          timeout: GIT_TIMEOUT_MS,
          maxBuffer: GIT_MAX_BUFFER,
        });
        getLogger().info({ gitCmd, durationMs: Date.now() - startedAt }, "git step complete");
        return out;
      } catch (err) {
        getLogger().warn({ gitCmd, durationMs: Date.now() - startedAt }, "git step failed");
        throw err;
      }
    };

    // 1. Shallow-clone the target branch. The repo must already exist with an
    //    initialized branch — repos are not created automatically (the App lacks
    //    Administration permission).
    await runGit(
      ["clone", "--depth", "1", "--single-branch", "--branch", branch, remoteUrl, repoDir],
      scratch,
    );

    // 2. Commit identity, scoped to this clone only.
    await runGit(["config", "user.name", COMMITTER_NAME], repoDir);
    await runGit(["config", "user.email", COMMITTER_EMAIL], repoDir);

    // 3. Replace the working tree with the generated output: wipe everything
    //    except .git, then write the files. `git add -A` then stages adds,
    //    modifications and deletions so the commit is an exact mirror.
    for (const entry of readdirSync(repoDir)) {
      if (entry === ".git") continue;
      rmSync(join(repoDir, entry), { recursive: true, force: true });
    }
    writeExportFilesToLocalDir(repoDir, files);

    await runGit(["add", "-A"], repoDir);

    // 4. Nothing changed → skip the commit (branch already matches output).
    const { stdout: statusOut } = await runGit(["status", "--porcelain"], repoDir);
    if (statusOut.trim() === "") {
      const { stdout: headSha } = await runGit(["rev-parse", "HEAD"], repoDir);
      const sha = headSha.trim();
      getLogger().info("no changes — branch already matches generated output; skipping commit");
      return { success: true, commitSha: sha, commitUrl: `${repoUrl}/commit/${sha}`, repoUrl, fileCount: files.length };
    }

    // 5. Commit + push (single packfile transfer).
    const message = commitMessage ?? `Update site - ${new Date().toISOString()}`;
    await runGit(["commit", "-m", message], repoDir);
    const { stdout: newSha } = await runGit(["rev-parse", "HEAD"], repoDir);
    const sha = newSha.trim();

    // Deep HTTP tracing for the push, opt-in via GITHUB_PUSH_TRACE (read straight
    // from process.env — NOT the worker env module — so the unit test that imports
    // this service without a full worker env still loads). GIT_TRACE2 timestamps
    // each phase; GIT_CURL_VERBOSE surfaces the /git-receive-pack POST + how long
    // GitHub takes to answer. Trace goes to the subprocess stderr, which we log.
    const pushTrace = process.env.GITHUB_PUSH_TRACE
      ? { GIT_TRACE2: "1", GIT_CURL_VERBOSE: "1", GIT_TRACE_CURL_NO_DATA: "1" }
      : undefined;
    const pushStartedAt = Date.now();
    const { stderr: pushStderr } = await runGit(["push", "origin", `HEAD:${branch}`], repoDir, pushTrace);
    if (pushTrace && pushStderr) {
      // Trim + redact: git echoes the askpass token into GIT_CURL_VERBOSE headers.
      getLogger().info({ trace: redactToken(pushStderr, token).slice(-6000) }, "git push http trace");
    }

    getLogger().info(
      { commitSha: sha, fileCount: files.length, pushDurationMs: Date.now() - pushStartedAt },
      "push succeeded",
    );
    return { success: true, commitSha: sha, commitUrl: `${repoUrl}/commit/${sha}`, repoUrl, fileCount: files.length };
  } catch (error) {
    // Distill git's real reason (remote:/fatal:/! [rejected]) from the — possibly
    // trace-flooded — subprocess output, tail-biased so it survives Sentry's
    // message truncation. Redact the token defensively; git never puts it in
    // argv/URL, but stderr is attacker-influenced text and this keeps the secret
    // out of the logs for sure.
    const safe = redactToken(summarizeGitError(error), token);
    getLogger().error({ err: safe }, "push failed");
    return { success: false, fileCount: files.length, error: safe };
  } finally {
    // Timed too: rmSync is synchronous, so a slow scratch delete would block the
    // job between "push succeeded" and the "done" status write.
    const cleanupStartedAt = Date.now();
    rmSync(scratch, { recursive: true, force: true });
    getLogger().info({ durationMs: Date.now() - cleanupStartedAt }, "scratch cleanup complete");
  }
}
