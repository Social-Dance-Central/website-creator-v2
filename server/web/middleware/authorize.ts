import { z } from "zod";
import type { Request, Response, NextFunction, RequestHandler } from "express";
import { getServiceRoleClient } from "../services/supabase.js";
import { getLogger } from "../../shared/logger.js";

/**
 * The one page-level authorization gate for the API.
 *
 * Authority is the `user_can_edit_page(p_page_id, p_user_id)` SECURITY DEFINER
 * function — the same predicate the editor's save/publish path uses, so owners,
 * accepted owner/editor collaborators and admins all pass. It is called through
 * the service-role client because RLS would otherwise hide the very rows the
 * check needs; the function authorizes its `p_user_id` argument itself, so the
 * elevated key does not weaken it.
 *
 * This replaced an owner-only `authorizeOwnership` that had zero call sites and
 * a fail-open shape (no pageId → `next()`). This one fails closed: a request
 * without a valid pageId is rejected, never waved through.
 */
const pageIdSchema = z.string().uuid();

/** Where a pageId may come from, in priority order: validated body, then route params. */
function extractPageId(req: Request): unknown {
  const body: unknown = req.body;
  if (body !== null && typeof body === "object" && "pageId" in body) {
    return (body as { pageId: unknown }).pageId;
  }
  return req.params.pageId;
}

export function authorizePage(): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    void (async () => {
      const userId = req.user?.id;
      if (!userId) {
        res.status(401).json({ error: "Not authenticated" });
        return;
      }

      const pageId = pageIdSchema.safeParse(extractPageId(req));
      if (!pageId.success) {
        res.status(400).json({
          error: "Validation failed",
          details: { pageId: ["A valid pageId is required"] },
        });
        return;
      }

      try {
        const supabase = getServiceRoleClient();
        const { data: canEdit, error } = (await supabase.rpc("user_can_edit_page", {
          p_page_id: pageId.data,
          p_user_id: userId,
        })) as { data: boolean | null; error: { message: string } | null };

        if (error) {
          getLogger().error({ err: error }, "page authorization check failed");
          res.status(500).json({ error: "Authorization check failed" });
          return;
        }

        if (!canEdit) {
          // 403 rather than 404: existence is not leaked either way, and the
          // caller genuinely is authenticated.
          res.status(403).json({ error: "Access denied" });
          return;
        }

        next();
      } catch (err) {
        getLogger().error({ err }, "page authorization check failed");
        res.status(500).json({ error: "Authorization check failed" });
      }
    })();
  };
}
