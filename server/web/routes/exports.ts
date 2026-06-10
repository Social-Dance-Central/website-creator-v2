import { Router } from "express";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import { requireAuth } from "../middleware/auth.js";
import { authorizeOwnership } from "../middleware/authorize.js";
import { validate } from "../middleware/validate.js";
import { exportLimiter } from "../middleware/rate-limit.js";

const router = Router();

const createExportSchema = z.object({
  pageId: z.string().uuid(),
  // trim() guards against stray whitespace (e.g. a pasted " sdc-webtest"), which
  // would otherwise produce "owner/ repo" and 404 on push. The regex restricts
  // input to a bare GitHub repo name (no slashes/path traversal), since it is
  // interpolated into `https://github.com/${owner}/${targetRepo}` on push.
  targetRepo: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._-]+$/, "Invalid repository name")
    .optional(),
});

function getSupabaseServiceClient() {
  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");
  return createClient(url, key);
}

router.post(
  "/exports",
  requireAuth,
  exportLimiter,
  validate(createExportSchema),
  // Object-level authz: confirm the caller owns `pageId` before any
  // service-role insert. Without this, any authed user could queue an export
  // (and thus publish) of any other tenant's page (IDOR).
  authorizeOwnership,
  async (req, res) => {
    const { pageId, targetRepo } = req.body as z.infer<typeof createExportSchema>;
    const userId = req.user?.id;

    if (!userId) {
      res.status(401).json({ error: "Not authenticated" });
      return;
    }

    const jobId = crypto.randomUUID();

    try {
      const supabase = getSupabaseServiceClient();

      // Insert job row
      const { error: insertError } = await supabase.from("export_jobs").insert({
        id: jobId,
        user_id: userId,
        page_id: pageId,
        target_repo: targetRepo ?? null,
        status: "queued",
      });

      if (insertError) {
        console.error("[exports] Failed to insert export_jobs row:", insertError);
        res.status(500).json({ error: "Failed to create export job" });
        return;
      }

      // Enqueue pg-boss job
      const PgBoss = (await import("pg-boss")).default;
      const databaseUrl = process.env.DATABASE_URL;
      if (databaseUrl) {
        const boss = new PgBoss({ connectionString: databaseUrl });
        await boss.start();
        // pg-boss v10 no longer auto-creates queues on send(); ensure it exists
        // (idempotent) so the job is actually enqueued, not silently dropped.
        await boss.createQueue("generate-export");
        await boss.send("generate-export", { jobId });
        await boss.stop();
      }

      console.log(`[exports] Job ${jobId} created for page ${pageId} by user ${userId}`);
      res.status(202).json({ jobId });
    } catch (error) {
      console.error("[exports] Error creating export job:", error);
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
    console.error("[exports] Error fetching export job:", error);
    res.status(500).json({ error: "Failed to fetch export job" });
  }
});

export { router as exportRoutes };
