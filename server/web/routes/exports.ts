/**
 * Owns: `POST /api/v1/exports` and `GET /api/v1/exports/:id` (base path
 * `/api/v1`, mounted in server/web/app.ts). Authorizes and enqueues export
 * jobs (ownership check + pg-boss enqueue) and exposes owner-scoped status
 * polling; the worker owns the export_jobs lifecycle from there.
 */
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { authorizeOwnership } from "../middleware/authorize.js";
import { validated } from "../middleware/validate.js";
import { exportLimiter } from "../middleware/rate-limit.js";
import { jsonBody } from "../middleware/json-body.js";
import { enqueue, isQueueConfigured } from "../services/job-queue.js";
import { QUEUES } from "../../shared/queue-policy.js";
import { getServiceRoleClient } from "../services/supabase.js";
import { getLogger } from "../../shared/logger.js";
import { githubRepositoryNameSchema } from "../../shared/github-repository.js";
import { mediaKeyFromPublicUrl } from "../../shared/r2-media.js";
import { isRasterKey } from "../../shared/image-variants.js";
import { isPageMediaKey } from "../../shared/media-keys.js";
// Type-only: the worker owns the export_jobs lifecycle, so the initial status
// must come from its union rather than a bare string that can drift out of it.
import type { JobStatus } from "../../worker/services/job-status.js";

const router = Router();

const createExportSchema = z.object({
  pageId: z.guid(),
  // trim() guards against stray whitespace (e.g. a pasted " sdc-webtest"), which
  // would otherwise produce "owner/ repo" and 404 on push.
  targetRepo: githubRepositoryNameSchema.optional(),
});

/** Every export job starts here; the worker advances it from `generating` on. */
const INITIAL_JOB_STATUS: JobStatus = "queued";

/** Job ids are the primary key of `export_jobs`; reject anything not a uuid. */
const exportIdSchema = z.guid();

// L1 audit finding: if the web process dies between the `export_jobs` INSERT
// commit and `enqueue()` resolving (see the POST handler below), no pg-boss
// job is ever created — the row stays `queued` forever and nothing
// reconciles it, so a poller would hang indefinitely. Age it out here.
const STUCK_QUEUED_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes
const STUCK_QUEUED_MESSAGE = "Publish did not start — please try again.";

/**
 * The logo URLs under the app scoreboard — Highlight sections' logo and the older
 * Schedule (Teams & scores) competition logo — which AppHighlight requests as
 * near-lossless variants. Best-effort: a read error yields none.
 */
async function competitionLogoUrls(
  supabase: ReturnType<typeof getServiceRoleClient>,
  pageId: string,
): Promise<unknown[]> {
  try {
    const { data, error } = await supabase
      .from("sections")
      // Project just these keys: a schedule's `content` also holds every session, artist and team.
      .select("competition_logo:content->competition_logo, highlight_logo:content->logo")
      .eq("page_id", pageId)
      .in("type", ["schedule", "app_highlight"]);
    if (error || !Array.isArray(data)) return [];
    return (data as { competition_logo?: unknown; highlight_logo?: unknown }[])
      .flatMap((row) => [row.competition_logo, row.highlight_logo]);
  } catch (err) {
    getLogger().warn({ err, pageId }, "failed to read competition logo (non-fatal)");
    return [];
  }
}

router.post(
  "/exports",
  requireAuth,
  exportLimiter,
  jsonBody(),
  // IDOR guard: the worker reads this page with the RLS-bypassing service role,
  // so the caller's right to edit it is established here first, by the same
  // `user_can_edit_page` predicate the media routes use. An inline copy of this
  // check used to live in the handler below.
  authorizeOwnership,
  validated(createExportSchema, async (req, res) => {
    const { pageId, targetRepo } = req.body;
    const userId = req.user?.id;

    if (!userId) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }

    if (!isQueueConfigured()) { res.status(503).json({ error: "Publishing is temporarily unavailable" }); return; }
    const jobId = crypto.randomUUID();

    try {
      const supabase = getServiceRoleClient();

      const { data: page, error: pageError } = await supabase
        .from("pages_v2")
        .select("github_repo_name, hero_content")
        .eq("id", pageId)
        .single();
      if (pageError) {
        getLogger().error({ err: pageError }, "repository authorization check failed");
        res.status(500).json({ error: "Failed to create export job" });
        return;
      }
      const configuredRepo = githubRepositoryNameSchema.safeParse(page.github_repo_name);
      if (targetRepo && (!configuredRepo.success || configuredRepo.data !== targetRepo)) {
        res.status(403).json({ error: "Repository is not configured for this page" });
        return;
      }
      const effectiveTargetRepo = configuredRepo.success ? configuredRepo.data : null;

      // Insert job row
      const { error: insertError } = await supabase.from("export_jobs").insert({
        id: jobId,
        user_id: userId,
        page_id: pageId,
        target_repo: effectiveTargetRepo,
        status: INITIAL_JOB_STATUS,
      });

      if (insertError) {
        getLogger().error({ err: insertError }, "failed to insert export_jobs row");
        res.status(500).json({ error: "Failed to create export job" });
        return;
      }

      // Enqueue via the shared web pg-boss instance (single process-wide pool —
      // see server/web/services/job-queue.ts; no per-request connections).
      try { await enqueue(QUEUES.generateExport, { jobId }); }
      catch (error) {
        await supabase.from("export_jobs").update({ status: "failed", error_message: "Could not enqueue publish", completed_at: new Date().toISOString() }).eq("id", jobId);
        throw error;
      }

      // Best-effort: give the logos their near-lossless pair on publish (the only
      // path the renderer ever requests them for): the page logo, the home page
      // hero logo and the logo under the app scoreboard (Highlight, or the older Teams one). Non-fatal — a missing/slow nl
      // variant degrades to the Cloudflare-transform fallback (handleImgVariantError).
      // Only this page's own media, like /generate-image-variants. The worker
      // refuses any other key anyway (authorizeMediaJob), so a cloned page whose logo still
      // points at the source page's media enqueues nothing for it, as before; that logo
      // keeps the source page's nl variant or the fallback.
      const heroContent = page.hero_content as { logo?: unknown; hero_logo?: unknown } | null;
      const logoUrls = [heroContent?.logo, heroContent?.hero_logo, ...(await competitionLogoUrls(supabase, pageId))];
      const logoKeys = new Set<string>();
      for (const url of logoUrls) {
        const key = typeof url === "string" ? mediaKeyFromPublicUrl(url)?.split(/[?#]/)[0] ?? null : null;
        if (key && isRasterKey(key) && isPageMediaKey(key, pageId)) logoKeys.add(key);
      }
      for (const logoKey of logoKeys) {
        try { await enqueue(QUEUES.generateImageVariants, { key: logoKey, pageId, userId, nearLossless: true }); }
        catch (err) { getLogger().warn({ err, logoKey }, "failed to enqueue logo nl variants (non-fatal)"); }
      }

      getLogger().info({ jobId, pageId, userId }, "export job created");
      res.status(202).json({ jobId, hasTargetRepo: effectiveTargetRepo !== null });
    } catch (error) {
      getLogger().error({ err: error }, "error creating export job");
      res.status(500).json({ error: "Failed to create export job" });
    }
  }),
);

router.get("/exports/:id", requireAuth, async (req, res) => {
  const parsedJobId = exportIdSchema.safeParse(req.params.id);
  const userId = req.user?.id;

  if (!userId) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  // A non-uuid id can never match a row: reject it here rather than sending a
  // malformed value to PostgREST (which answers 400 with its own error text).
  if (!parsedJobId.success) {
    res.status(404).json({ error: "Export job not found" });
    return;
  }
  const jobId = parsedJobId.data;

  try {
    const supabase = getServiceRoleClient();

    // DB columns are `metadata`/`error_message`; the API contract exposes them
    // as `result`/`error` (what the frontend hook expects). `created_at` drives
    // the stuck-`queued` age-out below (see STUCK_QUEUED_TIMEOUT_MS).
    const { data, error } = await supabase
      .from("export_jobs")
      .select("id, status, metadata, error_message, updated_at, created_at")
      .eq("id", jobId)
      .eq("user_id", userId)
      .single();

    if (error) {
      const missing = error.code === "PGRST116";
      res.status(missing ? 404 : 503).json({ error: missing ? "Export job not found" : "Could not check publish status. Please try again." });
      return;
    }

    let responseData = data;

    // Only rows that never advanced out of `queued` are candidates — anything
    // in-progress or terminal is left alone.
    if (data.status === "queued") {
      const queuedAt = new Date(data.created_at as string).getTime();
      if (Number.isFinite(queuedAt) && Date.now() - queuedAt > STUCK_QUEUED_TIMEOUT_MS) {
        // Conditional on status = 'queued' so a job that legitimately starts
        // between the SELECT above and this UPDATE isn't clobbered. `.select("id")`
        // + `.maybeSingle()` tells us whether a row actually matched (0 rows on a
        // race is not an error).
        const agedOutAt = new Date().toISOString();
        const { data: claimed, error: updateError } = await supabase
          .from("export_jobs")
          .update({ status: "failed", error_message: STUCK_QUEUED_MESSAGE, completed_at: agedOutAt })
          .eq("id", jobId)
          .eq("status", "queued")
          .select("id")
          .maybeSingle();

        if (updateError) {
          getLogger().warn({ err: updateError, jobId }, "failed to age out stuck-queued export job");
        } else if (claimed) {
          responseData = {
            ...data,
            status: "failed",
            error_message: STUCK_QUEUED_MESSAGE,
            updated_at: agedOutAt,
          };
        }
        // If `claimed` is null, the update raced and matched 0 rows (the job
        // legitimately transitioned concurrently) — fall through and report
        // the freshly-read `data` from the SELECT above.
      }
    }

    res.json({
      id: responseData.id as string,
      status: responseData.status as string,
      result: responseData.metadata as unknown,
      error: responseData.error_message as string | null,
      updated_at: responseData.updated_at as string,
    });
  } catch (error) {
    getLogger().error({ err: error }, "error fetching export job");
    res.status(500).json({ error: "Failed to fetch export job" });
  }
});

export { router as exportRoutes };
