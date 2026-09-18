/**
 * Owns: `GET /api/v1/pages/:pageId/snapshots` (base path `/api/v1`, mounted in
 * server/web/app.ts). Lists a page's recent published versions (Phase 3, B1) for
 * the editor's version-history panel. Owner/editor scoped by the SAME
 * `authorizeOwnership` gate the export routes use (current_user_can_edit_page).
 *
 * The restore ACTION is not here — it runs on the collab server (POST
 * /api/restore) under the per-page serialize lock so it can re-seed live clients
 * without racing a Save. This route is read-only.
 */
import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { authorizeOwnership } from "../middleware/authorize.js";
import { getServiceRoleClient } from "../services/supabase.js";
import { getLogger } from "../../shared/logger.js";

const router = Router();

const pageIdSchema = z.string().uuid();

/** Cap the list — the editor shows recent versions; 30-day retention bounds it too. */
const SNAPSHOT_LIST_LIMIT = 100;

router.get(
  "/pages/:pageId/snapshots",
  requireAuth,
  // IDOR guard: the query below uses the RLS-bypassing service role, so the
  // caller's right to edit this page is established here first (same predicate as
  // the export + media routes).
  authorizeOwnership,
  async (req, res) => {
    const parsed = pageIdSchema.safeParse(req.params.pageId);
    if (!parsed.success) {
      res.status(400).json({ error: "A valid pageId is required" });
      return;
    }
    const pageId = parsed.data;

    try {
      const supabase = getServiceRoleClient();
      const { data, error } = await supabase
        .from("page_snapshots")
        .select("id, published_at, version, created_at")
        .eq("page_id", pageId)
        .order("created_at", { ascending: false })
        .limit(SNAPSHOT_LIST_LIMIT);

      if (error) {
        getLogger().error({ err: error, pageId }, "failed to list page snapshots");
        res.status(500).json({ error: "Failed to list version history" });
        return;
      }

      res.json({
        snapshots: (data as Array<Record<string, unknown>>).map((row) => ({
          id: row.id as string,
          publishedAt: row.published_at as string,
          version: row.version as number | null,
          createdAt: row.created_at as string,
        })),
      });
    } catch (error) {
      getLogger().error({ err: error, pageId }, "error listing page snapshots");
      res.status(500).json({ error: "Failed to list version history" });
    }
  },
);

export { router as snapshotRoutes };
