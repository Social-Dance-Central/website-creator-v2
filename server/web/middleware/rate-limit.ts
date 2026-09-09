import { isIP } from "node:net";
import type { Request } from "express";
import rateLimit from "express-rate-limit";

/**
 * Railway overwrites X-Real-IP at its edge, but its X-Forwarded-For chain may
 * contain a variable number of CDN/internal hops. Only trust the former when a
 * Railway-provided environment marker confirms that the process runs there.
 */
function clientIpKey(req: Request): string {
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
  // Each media file = one presign request. A gallery batch can be ~100 files,
  // and users build several galleries per session, so allow generous per-user
  // headroom (still per-user via keyGenerator, so it stays abuse-resistant).
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? clientIpKey(req),
  message: { error: "Upload rate limit exceeded" },
});
