import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { env } from "../config/env.js";
import type { Request, Response, NextFunction } from "express";

/** Authorize owners, accepted editors and explicit admins; never infer access from a URL. */
export async function authorizeOwnership(req: Request, res: Response, next: NextFunction): Promise<void> {
  if (!req.user) { res.status(401).json({ error: "Not authenticated" }); return; }
  const body = req.body as Record<string, unknown> | undefined;
  const parsed = z.string().uuid().safeParse(body?.pageId ?? req.params.pageId);
  if (!parsed.success) { res.status(400).json({ error: "A valid pageId is required" }); return; }
  const token = req.headers.authorization?.startsWith("Bearer ") ? req.headers.authorization.slice(7) : undefined;
  if (!token) { res.status(401).json({ error: "Not authenticated" }); return; }
  if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_PUBLISHABLE_KEY) {
    res.status(503).json({ error: "Page authorization unavailable" }); return;
  }
  try {
    const client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data, error } = await client.rpc("user_can_edit_page", {
      p_page_id: parsed.data, p_user_id: req.user.id,
    }).abortSignal(AbortSignal.timeout(10_000)) as { data: unknown; error: { message: string } | null };
    if (error) { res.status(503).json({ error: "Page authorization unavailable" }); return; }
    if (data !== true) { res.status(404).json({ error: "Page not found" }); return; }
    next();
  } catch {
    res.status(503).json({ error: "Page authorization unavailable" });
  }
}

export { isPageMediaKey } from "../../shared/media-keys.js";
