import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import { isPageMediaKey } from "../../shared/media-keys.js";
import { getLogger } from "../../shared/logger.js";
export interface MediaJob {
  key: string; pageId?: string; userId?: string; trustedMaintenance?: boolean; nearLossless?: boolean;
  /** Purge the written variant URLs from the CDN (publish-time self-heal: their 404s may be cached). */
  purgeCdn?: boolean;
}
let client: SupabaseClient | undefined;
/** Recheck revocation before a queued job mutates storage. Old unauthenticated jobs are skipped. */
export async function authorizeMediaJob(job: MediaJob): Promise<boolean> {
  if (job.trustedMaintenance === true) return true; // only operator CLI producers set this
  if (!job.pageId || !job.userId || !isPageMediaKey(job.key, job.pageId)) {
    getLogger().warn({ key: job.key }, "skipping media job without valid authorization context"); return false;
  }
  if (!env.VITE_SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) throw new Error("Media authorization unavailable");
  client ??= createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.rpc("user_can_edit_page", { p_page_id: job.pageId, p_user_id: job.userId }).abortSignal(AbortSignal.timeout(10000)) as { data: unknown; error: { message: string } | null };
  if (error) throw new Error("Media authorization unavailable");
  return data === true;
}
