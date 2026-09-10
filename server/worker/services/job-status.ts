import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import { getLogger } from "../../shared/logger.js";

/**
 * Mirrors the `export_status` enum in supabase/migrations/20260419000000_greenfield_schema.sql.
 * There is deliberately NO `retrying` member — a mid-flight retry is recorded in
 * `metadata` by {@link recordJobRetry} instead of inventing a new status.
 */
export type JobStatus = "queued" | "generating" | "generated" | "pushing" | "done" | "failed";

/**
 * pg-boss attempt counters for the job currently being handled, read from the
 * job object (requires `includeMetadata: true` on `boss.work()`).
 *
 * pg-boss increments `retry_count` only when it RE-activates a job
 * (`retry_count = CASE WHEN started_on IS NOT NULL THEN retry_count + 1 …`,
 * node_modules/pg-boss/src/plans.js:532 in `fetchNextJob`), so the FIRST attempt
 * has `retryCount === 0` and the last allowed one has `retryCount === retryLimit`.
 */
export interface JobAttempt {
  retryCount: number;
  retryLimit: number;
}

/**
 * True when no further pg-boss retry will follow, so a terminal `failed` row is
 * accurate. Absent attempt info (direct callers, scripts, tests) is treated as
 * final — the historical behavior.
 */
export function isFinalAttempt(attempt?: JobAttempt): boolean {
  if (!attempt) return true;
  return attempt.retryCount >= attempt.retryLimit;
}

function getSupabaseServiceClient() {
  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");
  return createClient(url, key);
}

/**
 * Write the export_jobs row for `jobId`.
 *
 * THROWS when the row could not be updated (bad credentials, RLS, network,
 * unconfigured client). It used to log-and-continue, which let a job report
 * success while its row still said `generating` — the caller must be able to
 * fail the pg-boss job when its status never landed.
 */
export async function updateJobStatus(
  jobId: string,
  status: JobStatus,
  extra?: { error?: string; result?: Record<string, unknown> },
): Promise<void> {
  getLogger().info({ jobId, status, ...extra }, "job status updated");

  const supabase = getSupabaseServiceClient();
  // The export_jobs table stores these as `error_message` and `metadata`
  // (see greenfield_schema.sql) — there are no `error`/`result` columns.
  const update: Record<string, unknown> = { status };
  if (extra?.error !== undefined) update.error_message = extra.error;
  if (extra?.result !== undefined) update.metadata = extra.result;

  const { error } = await supabase
    .from("export_jobs")
    .update(update)
    .eq("id", jobId);

  if (error) {
    getLogger().error({ jobId, err: error }, "failed to update job");
    throw new Error(`Failed to update export job ${jobId} to "${status}": ${error.message}`);
  }
}

/**
 * Record a non-final failure WITHOUT moving the row to `failed`.
 *
 * pg-boss will retry the job, and a `failed` row that then flips back to
 * `generating`/`pushing` reads as a completed failure to anyone polling the
 * export. `export_status` has no `retrying` member, so the attempt is noted in
 * `metadata` (jsonb) and `error_message` while `status` is left untouched.
 */
export async function recordJobRetry(
  jobId: string,
  attempt: JobAttempt & { error: string },
): Promise<void> {
  getLogger().warn(
    { jobId, retryCount: attempt.retryCount, retryLimit: attempt.retryLimit },
    "job attempt failed — pg-boss will retry",
  );

  const supabase = getSupabaseServiceClient();
  const { error } = await supabase
    .from("export_jobs")
    .update({
      error_message: attempt.error,
      metadata: {
        retrying: true,
        attempt: attempt.retryCount + 1,
        maxAttempts: attempt.retryLimit + 1,
        lastError: attempt.error,
      },
    })
    .eq("id", jobId);

  if (error) {
    getLogger().error({ jobId, err: error }, "failed to record job retry");
    throw new Error(`Failed to record retry for export job ${jobId}: ${error.message}`);
  }
}
