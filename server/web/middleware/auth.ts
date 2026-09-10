import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import type { Request, Response, NextFunction } from "express";

let tokenClient: SupabaseClient | undefined;
let serviceClient: SupabaseClient | undefined;
const verifiedTokens = new Map<string, { user: NonNullable<Request["user"]>; expires: number }>();

/** Clear short-lived verification state after an explicit local invalidation. */
export function clearAuthenticationCache(): void { verifiedTokens.clear(); tokenClient = serviceClient = undefined; }

const clientOptions = {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: (input: Parameters<typeof fetch>[0], init?: RequestInit) => fetch(input, {
    ...init, signal: init?.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
  }) },
};
function createTokenValidationClient() {
  const url = env.VITE_SUPABASE_URL; const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase not configured");
  return tokenClient ??= createClient(url, key, clientOptions);
}
function createServiceRoleClient() {
  const url = env.VITE_SUPABASE_URL; const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");
  return serviceClient ??= createClient(url, key, clientOptions);
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid authorization header" });
    return;
  }

  const token = authHeader.slice(7);
  if (!token || token.length > 8192) { res.status(401).json({ error: "Invalid token" }); return; }
  const key = createHash("sha256").update(token).digest("hex");
  const cached = verifiedTokens.get(key);
  if (cached && cached.expires > Date.now()) { req.user = cached.user; next(); return; }
  verifiedTokens.delete(key);

  try {
    const supabase = createTokenValidationClient();
    const { data: { user }, error } = await supabase.auth.getUser(token);

    if (error || !user) {
      const unavailable = error && (!error.status || error.status >= 500);
      res.status(unavailable ? 503 : 401).json({ error: unavailable ? "Authentication service unavailable" : "Invalid token" });
      return;
    }

    req.user = { id: user.id, email: user.email };
    // Cache only successful remote verification, never past the verified JWT expiry.
    try {
      const claims = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()) as { exp?: number };
      if (typeof claims.exp === "number") {
        const oldest = verifiedTokens.keys().next().value;
        if (verifiedTokens.size >= 1000 && oldest) verifiedTokens.delete(oldest);
        verifiedTokens.set(key, { user: req.user, expires: Math.min(Date.now() + 30_000, claims.exp * 1000) });
      }
    } catch { /* Opaque tokens can validate remotely but are never cached. */ }
    next();
  } catch {
    res.status(503).json({ error: "Authentication service unavailable" });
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
