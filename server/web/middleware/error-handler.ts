import type { Request, Response, NextFunction } from "express";
import { getLogger } from "../../shared/logger.js";

/** Longest 4xx message forwarded to a client, past which it is truncated. */
const MAX_CLIENT_MESSAGE_LENGTH = 300;

/**
 * A deliberately-thrown 4xx (e.g. `Object.assign(new Error("Not found"), {
 * statusCode: 404 })`) is meant to be shown verbatim — that's the whole point
 * of setting a client-facing statusCode. But nothing stops a future call site
 * from tagging a *wrapped* upstream error (a DB/HTTP client exception) with a
 * 4xx statusCode while leaving its original message untouched, which could
 * carry internal detail never meant for a client. This can't tell "intentional
 * validation message" from "leaked internal detail" apart, so instead of an
 * allow/deny split it caps what a raw message can look like: single line
 * (stack traces and multi-line dumps never are) and length-bounded.
 */
function safeClientMessage(message: string): string {
  const firstLine = message.split("\n")[0] ?? message;
  return firstLine.length > MAX_CLIENT_MESSAGE_LENGTH
    ? `${firstLine.slice(0, MAX_CLIENT_MESSAGE_LENGTH)}…`
    : firstLine;
}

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
    error: statusCode >= 500 ? "Internal server error" : safeClientMessage(message),
    requestId: req.requestId,
  });
}
