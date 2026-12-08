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

export type TokenVerification =
  | { ok: true; user: NonNullable<Request["user"]> }
  | { ok: false; reason: "invalid" | "unavailable" };

/**
 * Verify a Supabase access token against Supabase Auth, with the short positive and
 * negative caches above. The one check behind every entry point that takes a user's
 * token: `requireAuth` (the `/api/v1` routes) and the Claude connector (`/mcp`).
 * "unavailable" is a provider failure (5xx / network), never a verdict on the token.
 */
export async function verifyAccessToken(token: string): Promise<TokenVerification> {
  if (!token || token.length > 8192) return { ok: false, reason: "invalid" };
  const key = createHash("sha256").update(token).digest("hex");
  const cached = verifiedTokens.get(key);
  if (cached && cached.expires > Date.now()) {
    // LRU touch: re-insert so a hot token moves to the newest position and the
    // size-cap eviction below (which drops the oldest by insertion order) never
    // evicts a frequently-used token.
    verifiedTokens.delete(key);
    verifiedTokens.set(key, cached);
    return { ok: true, user: cached.user };
  }
  verifiedTokens.delete(key);

  const invalidUntil = invalidTokens.get(key);
  if (invalidUntil !== undefined) {
    if (invalidUntil > Date.now()) return { ok: false, reason: "invalid" };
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
      return { ok: false, reason: unavailable ? "unavailable" : "invalid" };
    }

    const verified = { id: user.id, email: user.email };
    invalidTokens.delete(key);
    // Cache only successful remote verification, never past the verified JWT expiry.
    try {
      const claims = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString()) as { exp?: number };
      if (typeof claims.exp === "number") {
        const oldest = verifiedTokens.keys().next().value;
        if (verifiedTokens.size >= 1000 && oldest) verifiedTokens.delete(oldest);
        verifiedTokens.set(key, { user: verified, expires: Math.min(Date.now() + 30_000, claims.exp * 1000) });
      }
    } catch { /* Opaque tokens can validate remotely but are never cached. */ }
    return { ok: true, user: verified };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Missing or invalid authorization header" });
    return;
  }

  const result = await verifyAccessToken(authHeader.slice(7));
  if (!result.ok) {
    const unavailable = result.reason === "unavailable";
    res.status(unavailable ? 503 : 401).json({ error: unavailable ? "Authentication service unavailable" : "Invalid token" });
    return;
  }
  req.user = result.user;
  next();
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
