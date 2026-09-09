import type { Request, Response, NextFunction } from "express";
import { getLogger } from "../../shared/logger.js";

/**
 * One structured access-log line per request, emitted on response `finish`:
 * `{ method, path, statusCode, durationMs }` at a level matching the status
 * (≥500 → error, ≥400 → warn, else info).
 *
 * The request-scoped child logger (with `requestId`) is captured synchronously
 * here — inside the `requestContext` AsyncLocalStorage scope — because the
 * `finish` event fires later, outside that scope, where `getLogger()` would
 * otherwise fall back to the root logger and lose correlation. Must be
 * registered AFTER `requestContext`.
 */
/** Paths excluded from access logging — the platform health probe hits this every
 * few seconds per replica, which would otherwise bury real traffic in noise. */
const SKIP_PATHS = new Set(["/api/v1/health"]);

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  // Capture before mounted routers temporarily strip the prefix from req.path.
  const path = req.path;
  if (SKIP_PATHS.has(path)) {
    next();
    return;
  }

  const log = getLogger();
  const start = process.hrtime.bigint();

  res.on("finish", () => {
    const durationMs = Math.round(Number(process.hrtime.bigint() - start) / 1e6);
    const fields = {
      method: req.method,
      path,
      statusCode: res.statusCode,
      durationMs,
    };
    if (res.statusCode >= 500) log.error(fields, "request completed");
    else if (res.statusCode >= 400) log.warn(fields, "request completed");
    else log.info(fields, "request completed");
  });

  next();
}
