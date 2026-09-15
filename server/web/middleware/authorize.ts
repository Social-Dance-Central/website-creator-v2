import { z } from "zod";
import { createUserScopedClient } from "../services/supabase.js";
import type { Request, Response, NextFunction } from "express";

/**
 * The one page-level authorization gate for the API.
 *
 * Authority is the `current_user_can_edit_page(p_page_id)` SECURITY DEFINER
 * function — the self-scoped wrapper over the same `user_can_edit_page` predicate
 * the editor's save/publish path uses (bound to auth.uid()), so owners, accepted
 * owner/editor collaborators and explicit admins all pass. It is called with the
 * caller's own bearer token, so access is never inferred from a URL, and a
 * missing/invalid pageId fails closed rather than falling through. The
 * arbitrary-uid two-arg form is revoked from `authenticated` (oracle closure),
 * so this must use the self form.
 */
export async function authorizeOwnership(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!req.user) { res.status(401).json({ error: "Not authenticated" }); return; }
  const body = req.body as Record<string, unknown> | undefined;
  const parsed = z.string().uuid().safeParse(body?.pageId ?? req.params.pageId);
  if (!parsed.success) { res.status(400).json({ error: "A valid pageId is required" }); return; }
  const token = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : undefined;
  if (!token) { res.status(401).json({ error: "Not authenticated" }); return; }
  try {
    const client = createUserScopedClient(token);
    const { data, error } = await client.rpc("current_user_can_edit_page", {
      p_page_id: parsed.data,
    }).abortSignal(AbortSignal.timeout(10_000)) as { data: unknown; error: { message: string } | null };
    if (error) { res.status(503).json({ error: "Page authorization unavailable" }); return; }
    if (data !== true) { res.status(404).json({ error: "Page not found" }); return; }
    next();
  } catch {
    // Includes "Supabase not configured": an unconfigured server must never
    // wave a page-scoped request through.
    res.status(503).json({ error: "Page authorization unavailable" });
  }
}

export { isPageMediaKey } from "../../shared/media-keys.js";
