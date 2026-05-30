import { createClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import type { Request, Response, NextFunction } from "express";

function createTokenValidationClient() {
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase not configured");
  return createClient(url, key);
}

function createServiceRoleClient() {
  const url = env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");
  return createClient(url, key);
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid authorization header" });
    return;
  }

  const token = authHeader.slice(7);

  try {
    const supabase = createTokenValidationClient();
    const { data: { user }, error } = await supabase.auth.getUser(token);

    if (error || !user) {
      res.status(401).json({ error: "Invalid token" });
      return;
    }

    req.user = { id: user.id, email: user.email };
    next();
  } catch {
    res.status(401).json({ error: "Token validation failed" });
  }
}

/**
 * Require the authenticated user to have the app-wide `admin` role.
 *
 * Assumes `requireAuth` ran first (reads `req.user.id`). Uses a service-role
 * Supabase client so the `user_roles` lookup bypasses RLS. This is the real
 * server-side enforcement — UI admin gating is convenience only.
 */
export async function requireAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
  const userId = req.user?.id;
  if (!userId) {
    res.status(401).json({ error: "Not authenticated" });
    return;
  }

  let supabase;
  try {
    supabase = createServiceRoleClient();
  } catch {
    res.status(500).json({ error: "Server not configured for admin checks" });
    return;
  }

  try {
    const { data, error } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .eq("role", "admin")
      .maybeSingle();

    if (error) {
      res.status(500).json({ error: "Admin check failed" });
      return;
    }

    if (data) {
      next();
      return;
    }

    res.status(403).json({ error: "Admin access required" });
  } catch {
    res.status(500).json({ error: "Admin check failed" });
  }
}
