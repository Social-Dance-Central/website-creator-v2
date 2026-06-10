import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import type { JobStatus } from "./job-status.js";

function getSupabaseServiceClient() {
  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");
  return createClient(url, key);
}

/**
 * Atomically claim an export job: transition it to `claimStatus` only if it is
 * currently in one of `fromStatuses`, stamping `started_at` on the first claim.
 *
 * Returns `true` if THIS call claimed the job, `false` if it was already claimed
 * or in a non-claimable (e.g. terminal) state — in which case the handler should
 * skip the work, since a redelivery/duplicate is being processed elsewhere or
 * the job is already done.
 *
 * Backed by the `claim_export_job` SECURITY DEFINER RPC, whose single
 * status-guarded UPDATE is row-locked, so concurrent deliveries serialize and
 * exactly one wins the claim.
 */
export async function claimJob(
  jobId: string,
  fromStatuses: JobStatus[],
  claimStatus: JobStatus,
): Promise<boolean> {
  const supabase = getSupabaseServiceClient();
  const { data, error } = (await supabase.rpc("claim_export_job", {
    p_job_id: jobId,
    p_from: fromStatuses,
    p_to: claimStatus,
  })) as { data: boolean | null; error: { message: string } | null };

  if (error) {
    // A claim that errors must NOT be treated as "already claimed" (which would
    // silently drop the job). Throw so pg-boss can retry the delivery.
    throw new Error(`claim_export_job failed for ${jobId}: ${error.message}`);
  }

  return data === true;
}
