import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import type { Request, Response, NextFunction } from "express";

export async function authorizeOwnership(req: Request, res: Response, next: NextFunction): Promise<void> {
  const body = req.body as Record<string, unknown>;
  const pageId = (body.pageId as string | undefined) ?? req.params.pageId;

  if (!pageId) {
    next();
    return;
  }

  if (!req.user) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    res.status(500).json({ error: "Server not configured" });
    return;
  }

  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : undefined;
  if (!token) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  const supabase = createClient(url, key, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data } = await supabase
    .from("pages_v2")
    .select("id")
    .eq("id", pageId)
    .eq("owner_id", req.user.id)
    .single();

  if (!data) {
    res.status(403).json({ error: "Access denied" });
    return;
  }

  next();
}
