/**
 * @file server/worker/services/job-runner.ts
 * @description Shared retry-aware wrapper for pg-boss work() handlers.
 *
 * pg-boss only retries a job when its work() handler throws. The handlers used
 * to swallow their own errors, so `retryLimit` never fired. This wrapper runs
 * the handler, and on failure:
 *   - marks the export_jobs row `failed` ONLY on the final attempt
 *     (retryCount >= retryLimit), so the user-facing status doesn't flap to
 *     "failed" and back while retries are still pending;
 *   - re-throws, so pg-boss records the attempt and retries (or dead-letters).
 */

/** The retry metadata a pg-boss job carries when work() runs with includeMetadata. */
export interface RetryMeta<T> {
  data: T;
  retryCount: number;
  retryLimit: number;
}

/**
 * True when this execution is the job's last permitted attempt (no further
 * pg-boss retry will follow a throw).
 */
export function isFinalAttempt(retryCount: number, retryLimit: number): boolean {
  return retryCount >= retryLimit;
}

/**
 * Run a job handler with retry-aware failure handling. Always re-throws on
 * failure so pg-boss can retry; invokes `onFinalFailure` (e.g. mark the row
 * failed) only when no retry will follow.
 */
export async function runJobWithRetry<T extends { jobId: string }>(
  job: RetryMeta<T>,
  run: (data: T) => Promise<void>,
  onFinalFailure: (jobId: string, error: string) => Promise<void>,
): Promise<void> {
  try {
    await run(job.data);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    if (isFinalAttempt(job.retryCount, job.retryLimit)) {
      await onFinalFailure(job.data.jobId, errMsg);
    }
    throw err instanceof Error ? err : new Error(errMsg);
  }
}
