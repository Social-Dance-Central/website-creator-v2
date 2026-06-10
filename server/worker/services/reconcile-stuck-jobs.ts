import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";

/** Default age (minutes) after which a non-terminal job is considered stuck. */
export const DEFAULT_STUCK_TIMEOUT_MINUTES = 15;

function getSupabaseServiceClient() {
  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");
  return createClient(url, key);
}

/**
 * Fail export jobs that have stalled in a non-terminal state (no progress for
 * longer than `timeoutMinutes`). Returns the number of rows reconciled.
 *
 * Backed by the `reconcile_stuck_export_jobs` RPC. Intended to be invoked on a
 * schedule; throws on RPC error so the scheduled run is recorded as failed
 * rather than silently doing nothing.
 */
export async function reconcileStuckJobs(
  timeoutMinutes: number = DEFAULT_STUCK_TIMEOUT_MINUTES,
): Promise<number> {
  const supabase = getSupabaseServiceClient();
  const { data, error } = (await supabase.rpc("reconcile_stuck_export_jobs", {
    p_timeout_minutes: timeoutMinutes,
  })) as { data: number | null; error: { message: string } | null };

  if (error) {
    throw new Error(`reconcile_stuck_export_jobs failed: ${error.message}`);
  }

  const count = data ?? 0;
  if (count > 0) {
    console.warn(`[reconcile] Marked ${String(count)} stuck export job(s) as failed`);
  } else {
    console.log("[reconcile] No stuck export jobs");
  }
  return count;
}
