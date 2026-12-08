import type { Request } from "express";
import rateLimit, { MemoryStore } from "express-rate-limit";
import { expressClientIpRequest } from "./cloudflare-origin.js";
import { resolveClientIp } from "../../shared/client-ip.js";
import { limiterKey } from "../../shared/limiter-key.js";
import { env } from "../config/env.js";

/**
 * The client address: Cloudflare's `CF-Connecting-IP` behind the origin secret, else
 * Railway's edge-overwritten `X-Real-IP` when the Railway marker is set, else the direct
 * peer. The rule lives in server/shared/client-ip.ts (shared with the collab server).
 */
function clientIp(req: Request): string {
  return resolveClientIp(expressClientIpRequest(req), {
    cloudflareOriginSecret: env.CLOUDFLARE_ORIGIN_SECRET,
    onRailway: Boolean(env.RAILWAY_ENVIRONMENT_ID),
  }).ip;
}

/**
 * The per-IP bucket key: the client address through `limiterKey` (IPv4 as is,
 * IPv6 by its /64, IPv4-mapped as IPv4). express-rate-limit 7 keys whatever this
 * returns verbatim, so without the /64 one IPv6 network could rotate addresses
 * and get a fresh budget on every request (the public form limit included).
 */
function clientIpKey(req: Request): string {
  return limiterKey(clientIp(req));
}

/**
 * Every limiter gets an explicitly-constructed store so the whole set can be
 * cleared between tests. The stores are module-scoped singletons; without a
 * reset, two tests in one file share a hit counter and the second one sees a
 * quota boundary that wandered (the long-standing flake in
 * server/web/__tests__/index.test.ts).
 */
const stores: MemoryStore[] = [];

function limiterStore(): MemoryStore {
  const store = new MemoryStore();
  stores.push(store);
  return store;
}

/**
 * Clear every limiter's hit counts. Test-only: production limiters expire
 * naturally by window.
 * @internal test seam (tests reset the limiter state).
 */
export function resetRateLimiters(): void {
  // `resetAll` is typed as possibly-async on the Store interface; MemoryStore
  // clears synchronously, so there is nothing to await.
  for (const store of stores) void store.resetAll();
}

export const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  // Headroom for legitimate bursts: a single "select all" gallery drop can
  // fire up to 1,000 presign requests in quick succession (see uploadLimiter's
  // cap below, which is sized for exactly this), plus concurrent variant
  // batches, retries, and autosave/history calls, all under this coarse
  // per-IP DoS guard. 500 clipped part of that legitimate burst even though
  // uploadLimiter — the per-user guard actually sized for it — would allow it.
  // Widening the shared ceiling (rather than an auth-aware `skip` for the
  // presign routes) was the chosen fix: globalLimiter is mounted in app.ts
  // BEFORE requireAuth runs on any route, so req.user isn't populated here —
  // a `skip` could only key off the raw Authorization header's presence, not
  // a verified identity, which an unauthenticated caller could spoof for free
  // to bypass this guard entirely. A flat higher ceiling protects every
  // caller (authenticated or not) equally, with no new bypass surface, and
  // still bounds sustained abuse (25 req/s per IP). Do not lower this back to
  // 500 without re-checking the gallery burst size in uploadLimiter's comment.
  // Sourced from env (default 1500) so the ceiling is tunable without a code
  // change and tests can drive quota exhaustion with a small value.
  max: env.GLOBAL_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientIpKey,
  store: limiterStore(),
  message: { error: "Too many requests" },
});

/**
 * Readiness runs a live round-trip to Postgres, Supabase and R2 on every hit,
 * so an unauthenticated caller could turn it into an amplifier against our own
 * dependencies. An orchestrator polls it every few seconds at most; this is
 * more than enough for that and still cheap to serve.
 */
export const readinessLimiter = rateLimit({
  windowMs: 10 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientIpKey,
  store: limiterStore(),
  message: { error: "Too many requests" },
});

export const formLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientIpKey,
  store: limiterStore(),
  message: { error: "Too many form submissions" },
});

export const exportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? clientIpKey(req),
  store: limiterStore(),
  message: { error: "Export rate limit exceeded" },
});

export const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  // A selection can contain 1,000 images (one presign each), plus variant
  // batches and retries. Leave room for several selections per account while
  // retaining the global per-IP burst limiter; bulk clients honor Retry-After.
  max: 5000,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? clientIpKey(req),
  store: limiterStore(),
  message: { error: "Upload rate limit exceeded" },
});

/**
 * Admin-only bulk media deletion. Deletion is irreversible (no R2 versioning),
 * so bound how many batches a single admin session can fire per hour on top of
 * the per-request key cap in the route schema.
 */
export const deleteMediaLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? clientIpKey(req),
  store: limiterStore(),
  message: { error: "Media deletion rate limit exceeded" },
});

/**
 * Admin-only `/cleanup-page-media`: deletes EVERY object under a page's media prefix
 * (irreversible, and one call can list and delete thousands of keys), so it gets its own
 * per-route budget like `/delete-media`. Separate counter: cleaning up pages
 * never eats the selective-delete budget, and the other way round.
 */
export const cleanupPageMediaLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? clientIpKey(req),
  store: limiterStore(),
  message: { error: "Media cleanup rate limit exceeded" },
});

export const repoProbeLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? clientIpKey(req),
  store: limiterStore(),
  message: { error: "Repository check rate limit exceeded" },
});

/**
 * Store section import (editor): each Load products / Add / Refresh reads the shop's
 * API once (a refresh of 60 products is ~60–400 shop requests), so keep it modest.
 */
export const storeImportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? clientIpKey(req),
  store: limiterStore(),
  message: { error: "Store import rate limit exceeded" },
});

/**
 * Admin → Ticket store → Create database / New token: each call creates a Turso database
 * or a database token through Turso's Platform API. Admins only; a handful an hour.
 */
export const ticketDatabaseLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? clientIpKey(req),
  store: limiterStore(),
  message: { error: "Ticket database rate limit exceeded" },
});

/** Ticket store "Door list" export: reads the site's ticket database (a fresh read token each time). */
export const ticketDoorListLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? clientIpKey(req),
  store: limiterStore(),
  message: { error: "Door list rate limit exceeded" },
});

/** Ticket store "Promo codes": list/make/pause/delete in the site's ticket database (a fresh token each time). */
export const ticketPromoCodesLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? clientIpKey(req),
  store: limiterStore(),
  message: { error: "Promo code rate limit exceeded" },
});

/** Ticket store "Free passes": give (≤25 a request, each emailed), list, cancel in the site's ticket database. */
export const ticketFreePassesLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? clientIpKey(req),
  store: limiterStore(),
  message: { error: "Free passes rate limit exceeded" },
});

/** Ticket store "Preview email": renders on the server; generous per account (one render each). */
export const ticketEmailPreviewLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? clientIpKey(req),
  store: limiterStore(),
  message: { error: "Email preview rate limit exceeded" },
});

/**
 * Teams & scores "Publish scores": staff push the scoreboard during a live event,
 * often after every round. Generous per account; each call is one small R2 PUT.
 */
export const liveScoresLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? clientIpKey(req),
  store: limiterStore(),
  message: { error: "Score publish rate limit exceeded" },
});

/**
 * The Claude connector (/mcp), before the token is checked: a per-address ceiling so a flood
 * of bad tokens cannot make this process call Supabase Auth without bound. Claude's requests
 * come from Anthropic's servers, a handful of addresses shared by every connected person, so
 * the ceiling is generous; the per-person limit below is the one that shapes real use.
 */
export const mcpAddressLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientIpKey,
  store: limiterStore(),
  message: { error: "Too many requests" },
});

/** The Claude connector, after the token is checked: per signed-in person (one conversation makes a few calls). */
export const mcpUserLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const userId = req.auth?.extra?.userId;
    return typeof userId === "string" ? userId : clientIpKey(req);
  },
  store: limiterStore(),
  message: { error: "Too many requests" },
});
