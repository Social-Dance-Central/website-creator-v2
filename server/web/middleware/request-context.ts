import type { Request, Response, NextFunction } from "express";
import { runWithLogger } from "../../shared/logger.js";

/**
 * Binds a request-scoped child logger carrying `req.requestId` for the rest of
 * the middleware chain. Must run AFTER `requestId` (which assigns the id) and
 * BEFORE anything that logs, so every downstream log line — access log, route
 * logs, and the error handler — is correlated to the same `x-request-id` the
 * client received.
 */
export function requestContext(req: Request, _res: Response, next: NextFunction): void {
  runWithLogger({ requestId: req.requestId }, next);
}
