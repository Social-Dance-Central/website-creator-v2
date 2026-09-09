import type { WebEnv } from "./env.js";

// Railway-hosted origins: https + a single-label subdomain of up.railway.app.
// Left-anchored on the scheme so cors's `.test(origin)` can't match a substring,
// and https-only so a plaintext origin can't slip through.
export const RAILWAY_ORIGIN = /^https:\/\/[a-z0-9-]+\.up\.railway\.app$/;

/**
 * Builds the production CORS allow-list. Not used in dev — index.ts passes
 * `origin: true` to reflect any origin when NODE_ENV !== "production".
 *
 * Deliberately excludes localhost: dev already reflects every origin, so
 * localhost entries would only ever widen the production allow-list.
 */
export function buildAllowedOrigins(env: Pick<WebEnv, "APP_ORIGIN">): (string | RegExp)[] {
  const origins: (string | RegExp)[] = [RAILWAY_ORIGIN];
  if (env.APP_ORIGIN) origins.push(env.APP_ORIGIN);
  return origins;
}
