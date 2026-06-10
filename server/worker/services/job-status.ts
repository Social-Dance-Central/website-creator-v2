import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";

export type JobStatus = "queued" | "generating" | "generated" | "pushing" | "done" | "failed";

function getSupabaseServiceClient() {
  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");
  return createClient(url, key);
}

export async function updateJobStatus(
  jobId: string,
  status: JobStatus,
  extra?: { error?: string; result?: Record<string, unknown> },
): Promise<void> {
  console.log(`[job-status] Job ${jobId} → ${status}`, extra ?? "");

  try {
    const supabase = getSupabaseServiceClient();
    // The export_jobs table stores these as `error_message` and `metadata`
    // (see greenfield_schema.sql) — there are no `error`/`result` columns.
    const update: Record<string, unknown> = { status };
    if (extra?.error !== undefined) update.error_message = extra.error;
    if (extra?.result !== undefined) update.metadata = extra.result;
    // Stamp completed_at when the job reaches a terminal state (column exists
    // but was never written). 'generated' is intermediate when a target repo is
    // set (push follows), so only 'done'/'failed' are treated as terminal here.
    if (status === "done" || status === "failed") {
      update.completed_at = new Date().toISOString();
    }

    const { error } = await supabase
      .from("export_jobs")
      .update(update)
      .eq("id", jobId);

    if (error) {
      console.error(`[job-status] Failed to update job ${jobId}:`, error);
    }
  } catch (err) {
    console.error(`[job-status] Unexpected error updating job ${jobId}:`, err);
  }
}
