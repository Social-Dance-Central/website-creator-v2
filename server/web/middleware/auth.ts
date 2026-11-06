import { createHash } from "node:crypto";
import type { Request, Response, NextFunction } from "express";
import { getAnonClient, getServiceRoleClient, resetSupabaseClients } from "../services/supabase.js";

const verifiedTokens = new Map<string, { user: NonNullable<Request["user"]>; expires: number }>();

// A repeated identical *invalid* token (retried by a client, or hammered by an
// attacker) would otherwise hit Supabase's getUser on every single request.
// Cache the negative result too, but only briefly: 10s is short enough that a
// token which becomes valid moments later (e.g. clock skew on issuance) is
// never locked out longer than that, while still collapsing a burst of
// identical failures into one remote call.
const NEGATIVE_CACHE_TTL_MS = 10_000;
const NEGATIVE_CACHE_MAX_SIZE = 1000;
const invalidTokens = new Map<string, number>();

/**
 * Clear short-lived verification state after an explicit local invalidation.
 * @internal test seam (tests reset the auth cache).
 */
export function clearAuthenticationCache(): void { verifiedTokens.clear(); invalidTokens.clear(); resetSupabaseClients(); }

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
  if (cached && cached.expires > Date.now()) {
    // LRU touch: re-insert so a hot token moves to the newest position and the
    // size-cap eviction below (which drops the oldest by insertion order) never
    // evicts a frequently-used token.
    verifiedTokens.delete(key);
    verifiedTokens.set(key, cached);
    req.user = cached.user; next(); return;
  }
  verifiedTokens.delete(key);

  const invalidUntil = invalidTokens.get(key);
  if (invalidUntil !== undefined) {
    if (invalidUntil > Date.now()) { res.status(401).json({ error: "Invalid token" }); return; }
    invalidTokens.delete(key);
  }

  try {
    const supabase = getAnonClient();
    const { data: { user }, error } = await supabase.auth.getUser(token);

    if (error || !user) {
      const unavailable = error && (!error.status || error.status >= 500);
      // Only a confirmed-invalid token is negative-cached; a transient
      // provider failure (5xx/network) must keep hitting Supabase so it
      // recovers the moment the service does.
      if (!unavailable) {
        const oldest = invalidTokens.keys().next().value;
        if (invalidTokens.size >= NEGATIVE_CACHE_MAX_SIZE && oldest) invalidTokens.delete(oldest);
        invalidTokens.set(key, Date.now() + NEGATIVE_CACHE_TTL_MS);
      }
      res.status(unavailable ? 503 : 401).json({ error: unavailable ? "Authentication service unavailable" : "Invalid token" });
      return;
    }

    req.user = { id: user.id, email: user.email };
    invalidTokens.delete(key);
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
