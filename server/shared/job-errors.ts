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
