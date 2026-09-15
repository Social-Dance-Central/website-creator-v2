import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";

export const CLOUDFLARE_ORIGIN_HEADER = "x-sdc-origin-verify";

const CLOUDFLARE_CLIENT_IP_HEADER = "cf-connecting-ip";
const HEALTH_PATH = "/api/v1/health";

function header(req: Request, name: string): string | undefined {
  const value = req.get(name)?.trim();
  return value || undefined;
}

export function validIp(value: string | undefined): string | undefined {
  if (!value) return undefined;

  // Node commonly exposes IPv4 socket peers as IPv4-mapped IPv6 addresses.
  const normalized = value.startsWith("::ffff:") ? value.slice(7) : value;
  return isIP(normalized) === 0 ? undefined : normalized;
}

function secretsEqual(actual: string | undefined, expected: string): boolean {
  if (!actual) return false;

  const actualBytes = Buffer.from(actual);
  const expectedBytes = Buffer.from(expected);
  return actualBytes.length === expectedBytes.length && timingSafeEqual(actualBytes, expectedBytes);
}

/** Return the verified Cloudflare visitor address, or undefined for untrusted requests. */
export function trustedCloudflareClientIp(req: Request): string | undefined {
  const expected = env.CLOUDFLARE_ORIGIN_SECRET;
  if (!expected || !secretsEqual(header(req, CLOUDFLARE_ORIGIN_HEADER), expected)) {
    return undefined;
  }
  return validIp(header(req, CLOUDFLARE_CLIENT_IP_HEADER));
}

/**
 * Once the shared secret is configured, block direct Railway-origin bypasses.
 * Railway's health check is exempt because it does not pass through Cloudflare.
 *
 * Gates strictly on the shared secret (timing-safe), not on
 * `trustedCloudflareClientIp`: that helper additionally requires a parseable
 * CF-Connecting-IP, which is only used for rate-limit keying and must not
 * cause a correctly-secreted request to be rejected here.
 */
export function enforceCloudflareOrigin(req: Request, res: Response, next: NextFunction): void {
  const isHealthCheck = (req.method === "GET" || req.method === "HEAD") && req.path === HEALTH_PATH;
  if (!env.CLOUDFLARE_ORIGIN_SECRET || isHealthCheck) {
    next();
    return;
  }

  if (!secretsEqual(header(req, CLOUDFLARE_ORIGIN_HEADER), env.CLOUDFLARE_ORIGIN_SECRET)) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }

  next();
}
