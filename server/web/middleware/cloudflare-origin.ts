import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";
import { CLOUDFLARE_ORIGIN_HEADER, originSecretMatches, type ClientIpRequest } from "../../shared/client-ip.js";

const HEALTH_PATH = "/api/v1/health";

function header(req: Request, name: string): string | undefined {
  const value = req.get(name)?.trim();
  return value || undefined;
}

/** Adapt an Express request to the shared client-address rule (server/shared/client-ip.ts). */
export function expressClientIpRequest(req: Request): ClientIpRequest {
  return { header: (name) => req.get(name), remoteAddress: req.socket.remoteAddress };
}

/**
 * Once the shared secret is configured, block direct Railway-origin bypasses.
 * Railway's health check is exempt because it does not pass through Cloudflare.
 *
 * Gates strictly on the shared secret (timing-safe), not on
 * `trustedCloudflareClientIp` (server/shared/client-ip.ts): that helper additionally requires a parseable
 * CF-Connecting-IP, which is only used for rate-limit keying and must not
 * cause a correctly-secreted request to be rejected here.
 */
export function enforceCloudflareOrigin(req: Request, res: Response, next: NextFunction): void {
  const isHealthCheck = (req.method === "GET" || req.method === "HEAD") && req.path === HEALTH_PATH;
  if (!env.CLOUDFLARE_ORIGIN_SECRET || isHealthCheck) {
    next();
    return;
  }

  if (!originSecretMatches(header(req, CLOUDFLARE_ORIGIN_HEADER), env.CLOUDFLARE_ORIGIN_SECRET)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  next();
}
