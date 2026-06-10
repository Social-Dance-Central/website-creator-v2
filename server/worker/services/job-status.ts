import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";

export type JobStatus = "queued" | "generating" | "generated" | "pushing" | "done" | "failed";

/**
 * Statuses whose write MUST persist. Losing one of these silently leaves the
 * job stuck in an in-progress state forever (eternal "publishing" spinner), so
 * a failure to persist them is thrown — the worker runner then retries the whole
 * job (the atomic claim makes the re-run idempotent). In-progress statuses are
 * already persisted by the claim RPC, so a failed best-effort write of those is
 * only logged.
 */
const MUST_PERSIST: readonly JobStatus[] = ["generated", "done", "failed"];

const MAX_ATTEMPTS = 3;

function getSupabaseServiceClient() {
  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");
  return createClient(url, key);
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

/** Exponential backoff: 200ms, 400ms, … (attempt is 1-based). */
function backoffMs(attempt: number): number {
  return 200 * 2 ** (attempt - 1);
}

export async function updateJobStatus(
  jobId: string,
  status: JobStatus,
  extra?: { error?: string; result?: Record<string, unknown> },
  deps: { sleep?: (ms: number) => Promise<void> } = {},
): Promise<void> {
  const sleep = deps.sleep ?? defaultSleep;
  console.log(`[job-status] Job ${jobId} → ${status}`, extra ?? "");

  // The export_jobs table stores these as `error_message` and `metadata`
  // (see greenfield_schema.sql) — there are no `error`/`result` columns.
  const update: Record<string, unknown> = { status };
  if (extra?.error !== undefined) update.error_message = extra.error;
  if (extra?.result !== undefined) update.metadata = extra.result;
  // Stamp completed_at when the job reaches a terminal state (column exists but
  // was never written). 'generated' is intermediate when a target repo is set
  // (push follows), so only 'done'/'failed' are treated as terminal here.
  if (status === "done" || status === "failed") {
    update.completed_at = new Date().toISOString();
  }

  let lastError = "unknown error";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const supabase = getSupabaseServiceClient();
      const { error } = await supabase.from("export_jobs").update(update).eq("id", jobId);
      if (!error) return; // persisted
      lastError = error.message;
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
    }
    if (attempt < MAX_ATTEMPTS) {
      console.warn(
        `[job-status] Update ${status} for job ${jobId} failed (attempt ${String(attempt)}/${String(MAX_ATTEMPTS)}): ${lastError} — retrying`,
      );
      await sleep(backoffMs(attempt));
    }
  }

  const message = `[job-status] Failed to persist ${status} for job ${jobId} after ${String(MAX_ATTEMPTS)} attempts: ${lastError}`;
  console.error(message);
  // A must-persist status that couldn't be written → throw so the job retries
  // rather than silently stranding the row in an in-progress state.
  if (MUST_PERSIST.includes(status)) {
    throw new Error(message);
  }
}
