import rateLimit from "express-rate-limit";

export const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  // Headroom for legitimate bursts: batch media uploads fire one presign
  // request per file (up to ~100 at once), plus concurrent autosave/history
  // calls, all under this coarse per-IP DoS guard.
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests" },
});

export const formLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.ip ?? "unknown",
  message: { error: "Too many form submissions" },
});

export const exportLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.user?.id ?? req.ip ?? "unknown",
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
  keyGenerator: (req) => req.user?.id ?? req.ip ?? "unknown",
  message: { error: "Upload rate limit exceeded" },
});
