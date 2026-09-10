import type { WebEnv } from "./env.js";

/**
 * Builds the production CORS allow-list. Not used in dev — app.ts's
 * `createApp` passes `origin: true` to reflect any origin when
 * NODE_ENV !== "production".
 *
 * The editor SPA is served by this same process and calls the API via relative
 * paths (`/api/v1/...`), so editor → API traffic is same-origin and never
 * consults this list. It only governs genuine cross-origin browser callers, so
 * we keep it to the one origin we control: the editor's own origin (APP_ORIGIN).
 *
 * We deliberately do NOT allow `*.up.railway.app`: that is Railway's shared
 * platform domain, so any such entry would grant CORS access to every app
 * anyone deploys on Railway. Localhost is likewise excluded — dev already
 * reflects every origin, so a localhost entry would only widen production.
 */
export function buildAllowedOrigins(env: Pick<WebEnv, "APP_ORIGIN">): string[] {
  const origins: string[] = [];
  if (env.APP_ORIGIN) origins.push(env.APP_ORIGIN);
  return origins;
}
