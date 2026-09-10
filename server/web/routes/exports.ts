import { Router } from "express";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import { requireAuth } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { exportLimiter } from "../middleware/rate-limit.js";
import { enqueue, isQueueConfigured } from "../services/job-queue.js";
import { getLogger } from "../../shared/logger.js";
import { githubRepositoryNameSchema } from "../../shared/github-repository.js";

const router = Router();

const createExportSchema = z.object({
  pageId: z.string().uuid(),
  // trim() guards against stray whitespace (e.g. a pasted " sdc-webtest"), which
  // would otherwise produce "owner/ repo" and 404 on push.
  targetRepo: githubRepositoryNameSchema.optional(),
});

function getSupabaseServiceClient() {
  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: {
    fetch: (input, init) => fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000) }),
  } });
}

router.post(
  "/exports",
  requireAuth,
  exportLimiter,
  validate(createExportSchema),
  async (req, res) => {
    const { pageId, targetRepo } = req.body as z.infer<typeof createExportSchema>;
    const userId = req.user?.id;

    if (!userId) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }

    if (!isQueueConfigured()) { res.status(503).json({ error: "Publishing is temporarily unavailable" }); return; }
    const jobId = crypto.randomUUID();

    try {
      const supabase = getSupabaseServiceClient();

      // IDOR guard: verify the caller may edit this page before the worker reads
      // it with the RLS-bypassing service role. Mirrors the editor's save/publish
      // authorization (owner + accepted owner/editor collaborator + admin) via the
      // shared user_can_edit_page SECURITY DEFINER function, which authorizes its
      // p_user_id argument (so it stays correct under the service-role client).
      const { data: canEdit, error: authzError } = (await supabase.rpc("user_can_edit_page", {
        p_page_id: pageId,
        p_user_id: userId,
      })) as { data: boolean | null; error: { message: string } | null };

      if (authzError) {
        getLogger().error({ err: authzError }, "page authorization check failed");
        res.status(500).json({ error: "Failed to create export job" });
        return;
      }

      if (!canEdit) {
        res.status(403).json({ error: "Access denied" });
        return;
      }

      if (targetRepo) {
        const { data: page, error: pageError } = await supabase
          .from("pages_v2")
          .select("github_repo_name")
          .eq("id", pageId)
          .single();
        if (pageError) {
          getLogger().error({ err: pageError }, "repository authorization check failed");
          res.status(500).json({ error: "Failed to create export job" });
          return;
        }
        const configuredRepo = githubRepositoryNameSchema.safeParse(page.github_repo_name);
        if (!configuredRepo.success || configuredRepo.data !== targetRepo) {
          res.status(403).json({ error: "Repository is not configured for this page" });
          return;
        }
      }

      // Insert job row
      const { error: insertError } = await supabase.from("export_jobs").insert({
        id: jobId,
        user_id: userId,
        page_id: pageId,
        target_repo: targetRepo ?? null,
        status: "queued",
      });

      if (insertError) {
        getLogger().error({ err: insertError }, "failed to insert export_jobs row");
        res.status(500).json({ error: "Failed to create export job" });
        return;
      }

      // Enqueue via the shared web pg-boss instance (single process-wide pool —
      // see server/web/services/job-queue.ts; no per-request connections).
      try { await enqueue("generate-export", { jobId }); }
      catch (error) {
        await supabase.from("export_jobs").update({ status: "failed", error_message: "Could not enqueue publish", completed_at: new Date().toISOString() }).eq("id", jobId);
        throw error;
      }

      getLogger().info({ jobId, pageId, userId }, "export job created");
      res.status(202).json({ jobId });
    } catch (error) {
      getLogger().error({ err: error }, "error creating export job");
      res.status(500).json({ error: "Failed to create export job" });
    }
  },
);

router.get("/exports/:id", requireAuth, async (req, res) => {
  const jobId = req.params.id;
  const userId = req.user?.id;

  if (!userId) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  try {
    const supabase = getSupabaseServiceClient();

    // DB columns are `metadata`/`error_message`; the API contract exposes them
    // as `result`/`error` (what the frontend hook expects).
    const { data, error } = await supabase
      .from("export_jobs")
      .select("id, status, metadata, error_message, updated_at")
      .eq("id", jobId)
      .eq("user_id", userId)
      .single();

    if (error) {
      const missing = error.code === "PGRST116";
      res.status(missing ? 404 : 503).json({ error: missing ? "Export job not found" : "Could not check publish status. Please try again." });
      return;
    }

    res.json({
      id: data.id as string,
      status: data.status as string,
      result: data.metadata as unknown,
      error: data.error_message as string | null,
      updated_at: data.updated_at as string,
    });
  } catch (error) {
    getLogger().error({ err: error }, "error fetching export job");
    res.status(500).json({ error: "Failed to fetch export job" });
  }
});

export { router as exportRoutes };
