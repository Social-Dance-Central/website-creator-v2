import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { authorizePage } from "../middleware/authorize.js";
import { validated } from "../middleware/validate.js";
import { exportLimiter } from "../middleware/rate-limit.js";
import { enqueue, isQueueConfigured } from "../services/job-queue.js";
import { getServiceRoleClient } from "../services/supabase.js";
import { getLogger } from "../../shared/logger.js";
import { githubRepositoryNameSchema } from "../../shared/github-repository.js";
// Type-only: the worker owns the export_jobs lifecycle, so the initial status
// must come from its union rather than a bare string that can drift out of it.
import type { JobStatus } from "../../worker/services/job-status.js";

const router = Router();

const createExportSchema = z.object({
  pageId: z.string().uuid(),
  // trim() guards against stray whitespace (e.g. a pasted " sdc-webtest"), which
  // would otherwise produce "owner/ repo" and 404 on push.
  targetRepo: githubRepositoryNameSchema.optional(),
});

/** Every export job starts here; the worker advances it from `generating` on. */
const INITIAL_JOB_STATUS: JobStatus = "queued";

/** Job ids are the primary key of `export_jobs`; reject anything not a uuid. */
const exportIdSchema = z.string().uuid();

router.post(
  "/exports",
  requireAuth,
  exportLimiter,
  // IDOR guard: the worker reads this page with the RLS-bypassing service role,
  // so the caller's right to edit it is established here first. The inline copy
  // of this check used to live in the handler below.
  authorizePage(),
  validated(createExportSchema, async (req, res) => {
    const { pageId, targetRepo } = req.body;
    const userId = req.user?.id;

    if (!userId) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }

    const jobId = crypto.randomUUID();

    try {
      const supabase = getServiceRoleClient();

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
        status: INITIAL_JOB_STATUS,
      });

      if (insertError) {
        getLogger().error({ err: insertError }, "failed to insert export_jobs row");
        res.status(500).json({ error: "Failed to create export job" });
        return;
      }

      // Enqueue via the shared web pg-boss instance (single process-wide pool —
      // see server/web/services/job-queue.ts; no per-request connections).
      if (isQueueConfigured()) {
        await enqueue("generate-export", { jobId });
      }

      getLogger().info({ jobId, pageId, userId }, "export job created");
      res.status(202).json({ jobId });
    } catch (error) {
      getLogger().error({ err: error }, "error creating export job");
      res.status(500).json({ error: "Failed to create export job" });
    }
  }),
);

router.get("/exports/:id", requireAuth, async (req, res) => {
  const userId = req.user?.id;

  if (!userId) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  const parsedId = exportIdSchema.safeParse(req.params.id);
  if (!parsedId.success) {
    res.status(400).json({
      error: "Validation failed",
      details: { id: ["A valid export job id is required"] },
    });
    return;
  }
  const jobId = parsedId.data;

  try {
    const supabase = getServiceRoleClient();

    // DB columns are `metadata`/`error_message`; the API contract exposes them
    // as `result`/`error` (what the frontend hook expects).
    const { data, error } = await supabase
      .from("export_jobs")
      .select("id, status, metadata, error_message, updated_at")
      .eq("id", jobId)
      .eq("user_id", userId)
      .single();

    if (error) {
      res.status(404).json({ error: "Export job not found" });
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
