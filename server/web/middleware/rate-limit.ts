import { isIP } from "node:net";
import type { Request } from "express";
import rateLimit from "express-rate-limit";
import { trustedCloudflareClientIp } from "./cloudflare-origin.js";

/**
 * Railway overwrites X-Real-IP at its edge, but its X-Forwarded-For chain may
 * contain a variable number of CDN/internal hops. Only trust the former when a
 * Railway-provided environment marker confirms that the process runs there.
 */
function clientIpKey(req: Request): string {
  // In the production Cloudflare -> Railway topology, Railway sees a Cloudflare
  // edge as its remote client. Prefer Cloudflare's single-value visitor header,
  // but only after the origin-secret middleware has made it non-spoofable.
  const cloudflareClientIp = trustedCloudflareClientIp(req);
  if (cloudflareClientIp) return cloudflareClientIp;

  if (process.env.RAILWAY_ENVIRONMENT_ID) {
    const railwayClientIp = req.get("x-real-ip")?.trim();
    if (railwayClientIp && isIP(railwayClientIp)) return railwayClientIp;
  }

  // Fail closed on the direct peer instead of trusting client-supplied headers.
  return req.socket.remoteAddress ?? "unknown";
}

export const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  // Headroom for legitimate bursts: batch media uploads fire one presign
  // request per file (up to ~100 at once), plus concurrent autosave/history
  // calls, all under this coarse per-IP DoS guard.
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientIpKey,
  message: { error: "Too many requests" },
});

export const formLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: clientIpKey,
  message: { error: "Too many form submissions" },
});

export const exportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? clientIpKey(req),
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
  message: { error: "Media deletion rate limit exceeded" },
});

export const repoProbeLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? clientIpKey(req),
  message: { error: "Repository check rate limit exceeded" },
});
