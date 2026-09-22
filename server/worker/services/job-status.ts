import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import { getLogger } from "../../shared/logger.js";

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

// 30s ceiling — mirrors server/collab/document-persistence.ts's
// DATA_PLANE_TIMEOUT_MS, so a stalled status write can never hold a job
// handler (and its pg-boss slot) open indefinitely.
const DATA_PLANE_TIMEOUT_MS = 30_000;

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

    const { error } = await supabase
      .from("export_jobs")
      .update(update)
      .eq("id", jobId)
      .abortSignal(AbortSignal.timeout(DATA_PLANE_TIMEOUT_MS));

    if (error) {
      throw new Error("Failed to persist job status", { cause: error });
    }
  } catch (err) {
    getLogger().error({ jobId, err }, "unexpected error updating job");
    throw err;
  }
}
