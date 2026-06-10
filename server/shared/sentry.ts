/**
 * @file server/shared/sentry.ts
 * @description Thin wrapper around @sentry/node for the web + worker processes.
 *
 * SENTRY_DSN was plumbed through both env schemas but never consumed, so no
 * server-side errors were reported. This initializes Sentry when a DSN is set
 * (no-op otherwise) and re-exports the SDK for capturing exceptions.
 */
import * as Sentry from "@sentry/node";

let initialized = false;

/**
 * Initialize Sentry if a DSN is configured. Idempotent; returns whether Sentry
 * is active so callers can decide whether to wire error handlers.
 */
export function initSentry(dsn: string | undefined, environment: string): boolean {
  if (initialized) return true;
  if (!dsn) return false;
  Sentry.init({
    dsn,
    environment,
    // Error reporting only — no performance tracing by default.
    tracesSampleRate: 0,
  });
  initialized = true;
  console.log("[sentry] initialized");
  return true;
}

export { Sentry };
