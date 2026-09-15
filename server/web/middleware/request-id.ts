import { randomUUID } from "node:crypto";
import type { Request, Response, NextFunction } from "express";

/**
 * A client-supplied id is only ever used for log correlation, but with no cap
 * an attacker could hand us an arbitrarily large string that gets echoed back
 * on the response header and threaded into every downstream log line for the
 * request. Generate a fresh id instead of trusting an oversized one.
 */
const MAX_CLIENT_REQUEST_ID_LENGTH = 128;

export function requestId(req: Request, res: Response, next: NextFunction): void {
  // A doubled header parses as string[], not string — Express doesn't collapse
  // it. Treat that case as absent rather than lying about the type, so the
  // length/charset check below always runs against a single string.
  const rawClientId = req.headers["x-request-id"];
  const clientId = typeof rawClientId === "string" ? rawClientId : undefined;
  const id = clientId && clientId.length <= MAX_CLIENT_REQUEST_ID_LENGTH ? clientId : randomUUID();
  req.requestId = id;
  res.setHeader("x-request-id", id);
  next();
}
