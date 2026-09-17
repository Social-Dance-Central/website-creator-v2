/**
 * @file server/shared/job-errors.ts
 * @description Failure semantics shared by every pg-boss job handler.
 *
 * Every handler in server/worker/index.ts rethrows so pg-boss records the
 * failure and applies the queue's retry policy. Some failures are known to be
 * permanent (the page no longer exists, the caller is not authorized, the
 * repository is not configured): retrying them only flips the export_jobs
 * status back to "generating" and wastes attempts. Throw NonRetryableJobError
 * for those; the worker logs it, reports it, and completes the pg-boss job
 * without a retry. Everything else (RPC/network/R2 hiccups) stays a plain
 * Error and is retried.
 */

export class NonRetryableJobError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "NonRetryableJobError";
  }
}

/**
 * Name-based rather than `instanceof` so the check survives duplicate module
 * instances (vitest `resetModules`, bundled copies): the contract is the
 * `name`, which the constructor above pins.
 */
export function isNonRetryableJobError(err: unknown): err is NonRetryableJobError {
  return err instanceof Error && err.name === "NonRetryableJobError";
}

/**
 * Whether a git-push failure message describes a PERMANENT authorization/identity
 * problem — the installation token cannot write this repo and retrying will never
 * help (the GitHub App's `contents: write` is not granted/approved, the repo is
 * not in the installation's selection, or the credentials are rejected). These
 * should dead-letter to `failed` instead of retry-storming the queue and flipping
 * `export_jobs` status on every attempt.
 *
 * Deliberately NARROW: transient failures stay retryable and are NOT matched —
 * a non-fast-forward (`! [rejected]` / "fetch first"), a 5xx, a timeout, or a
 * missing branch (which a re-clone or a just-created branch resolves). In
 * particular a bare "not found" is not permanent; only an explicit
 * "repository not found" is.
 */
export function isPermanentGitPushError(message: string): boolean {
  return (
    /permission to .+ denied/i.test(message) ||
    /requested url returned error:\s*403\b/i.test(message) ||
    /\b403 forbidden\b/i.test(message) ||
    /remote:\s*repository not found/i.test(message) ||
    /fatal:\s*repository .+ not found/i.test(message) ||
    /authentication failed/i.test(message) ||
    /invalid username or password/i.test(message)
  );
}

/**
 * The ONLY publish-failure text allowed to reach the site owner: it is persisted
 * to `export_jobs.error_message`, returned by GET /exports/:id, and shown in the
 * editor. It must never carry GitHub API text, rate-limit details, tokens, repo
 * names, internal IDs, or stack traces — all of that belongs in the worker logs
 * and Sentry only. The two variants differ solely on whether a retry is coming.
 */
export function userFacingJobError(permanent: boolean): string {
  return permanent
    ? "Publishing couldn't be completed. Please try again, or contact support if it keeps happening."
    : "Publishing hit a temporary problem and is retrying automatically.";
}
