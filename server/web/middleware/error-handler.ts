import type { Request, Response, NextFunction } from "express";
import { getLogger } from "../../shared/logger.js";

export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) { next(err); return; }
  const message = err instanceof Error ? err.message : "Internal server error";
  const candidate = err && typeof err === "object" ? (err as { statusCode?: unknown }).statusCode : undefined;
  const statusCode = typeof candidate === "number" && Number.isInteger(candidate) && candidate >= 400 && candidate <= 599 ? candidate : 500;

  // Structured, correlated error log: `requestId` is attached automatically by
  // the request-scoped child logger (see request-context.ts), and pino's `err`
  // serializer preserves the full stack. This is what makes a client's
  // `x-request-id` matchable to the failing log line.
  getLogger().error(
    { err, statusCode, method: req.method, path: req.path },
    "request failed",
  );

  res.status(statusCode).json({
    error: statusCode >= 500 ? "Internal server error" : message,
    requestId: req.requestId,
  });
}
