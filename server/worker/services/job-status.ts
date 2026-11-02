import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import { DATA_PLANE_TIMEOUT_MS } from "../../shared/deadline.js";
import { getLogger } from "../../shared/logger.js";
import {
  connectWithRetry,
  isTransientDbError,
  type BackoffPolicy,
} from "../../shared/pg-boss-lifecycle.js";

// State machine (see generate-export.ts + push-to-github.ts for the transitions):
//   "queued"     intermediate — waiting to run, or requeued after a transient/retryable error.
//   "generating" intermediate — generate-export job is running.
//   "generated"  terminal for generate-only exports (no repo push requested); also the
//                hand-off point into push-to-github, which immediately moves it to "pushing".
//   "pushing"    intermediate — push-to-github job is running.
//   "done"       terminal — pushed to the repo successfully.
//   "failed"     terminal — a non-retryable (or retries-exhausted) error; see userFacingJobError.
export type JobStatus = "queued" | "generating" | "generated" | "pushing" | "done" | "failed";

function getSupabaseServiceClient() {
  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");
  return createClient(url, key);
}

// 30s ceiling (DATA_PLANE_TIMEOUT_MS, shared with the collab server), so a stalled
// status write can never hold a job handler (and its pg-boss slot) open indefinitely.

// Short in-process budget for retrying a TRANSIENT status write (a momentary
// Supabase REST blip: connection reset, capacity, a fast 5xx). Without it, the
// pre-try "generating" write in generate-export.ts would propagate on a single
// blip and make pg-boss re-run the whole (expensive) generate job. Because
// connectWithRetry checks `elapsed + nextDelay > maxElapsedMs` BEFORE sleeping,
// a genuine 30s stall (one aborted attempt) already exceeds this 7s budget and
// fails fast after one attempt; only fast failures get 2–3 jittered retries. The
// ceiling stays well under the job handler's own timeouts so it is safe to hold
// a pg-boss slot for.
const STATUS_WRITE_BACKOFF: BackoffPolicy = {
  baseDelayMs: 300,
  maxDelayMs: 2_000,
  maxElapsedMs: 7_000,
  maxAttempts: 4,
};

// Render a Supabase/PostgREST error (or any thrown shape) as one compact line so
// the message Sentry groups on names the real cause — code, message, details,
// hint — instead of a generic "Failed to persist job status". Mirrors the push
// path's summarizeGitError diagnosability pattern.
function summarizeStatusError(error: unknown): string {
  if (error && typeof error === "object") {
    const e = error as { code?: unknown; message?: unknown; details?: unknown; hint?: unknown };
    const parts: string[] = [];
    if (typeof e.code === "string" && e.code) parts.push(`[${e.code}]`);
    if (typeof e.message === "string" && e.message) parts.push(e.message);
    if (typeof e.details === "string" && e.details) parts.push(e.details);
    if (typeof e.hint === "string" && e.hint) parts.push(`hint: ${e.hint}`);
    if (parts.length > 0) return parts.join(" ");
  }
  return String(error);
}

export async function updateJobStatus(
  jobId: string,
  status: JobStatus,
  extra?: { error?: string; result?: Record<string, unknown> },
): Promise<void> {
  getLogger().info({ jobId, status, ...extra }, "job status updated");

  try {
    const supabase = getSupabaseServiceClient();
    // The export_jobs table stores these as `error_message` and `metadata`
    // (see greenfield_schema.sql) — there are no `error`/`result` columns.
    const update: Record<string, unknown> = { status };
    if (status === "generating" || status === "pushing") { update.started_at = new Date().toISOString(); update.completed_at = null; }
    if (status === "done" || status === "failed") update.completed_at = new Date().toISOString();
    if (!extra?.error) update.error_message = null;
    if (extra?.error !== undefined) update.error_message = extra.error;
    if (extra?.result !== undefined) update.metadata = extra.result;

    // Retry only TRANSIENT failures (isTransientDbError walks the cause chain, so
    // it sees the underlying PostgREST code / socket error even through the
    // wrapped Error below). connectWithRetry rethrows the ORIGINAL (enriched)
    // error once retries are exhausted or the failure is non-transient, so the
    // real cause still reaches the logs and Sentry. A fresh AbortSignal.timeout
    // is built per attempt — a signal is single-use.
    await connectWithRetry({
      policy: STATUS_WRITE_BACKOFF,
      isRetryable: isTransientDbError,
      onRetry: ({ attempt, delayMs, err }) => {
        getLogger().warn({ jobId, status, attempt, delayMs, err }, "job status write retry");
      },
      attempt: async () => {
        const { error } = await supabase
          .from("export_jobs")
          .update(update)
          .eq("id", jobId)
          .abortSignal(AbortSignal.timeout(DATA_PLANE_TIMEOUT_MS));

        if (error) {
          throw new Error(
            `Failed to persist job status (${status}): ${summarizeStatusError(error)}`,
            { cause: error },
          );
        }
      },
    });
  } catch (err) {
    getLogger().error({ jobId, err }, "unexpected error updating job");
    throw err;
  }
}
