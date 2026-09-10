import type { Request, Response, NextFunction } from "express";
import { createUserScopedClient, getServiceRoleClient } from "../services/supabase.js";

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid authorization header" });
    return;
  }

  const token = authHeader.slice(7);

  try {
    const supabase = createUserScopedClient(token);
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
    supabase = getServiceRoleClient();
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
