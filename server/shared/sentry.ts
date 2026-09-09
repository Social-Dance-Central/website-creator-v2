import * as Sentry from "@sentry/node";

/**
 * Shared Sentry initializer for the Node services (web + worker).
 *
 * Reads `process.env` DIRECTLY rather than the zod-parsed `env` objects on
 * purpose: this must run as the very first thing a service does (before route/
 * express imports, so v9 auto-instrumentation can patch them), and the worker
 * degrades to "stub mode" when its env fails to validate — reading process.env
 * here keeps Sentry live even in that branch, so a boot/env crash still reports.
 *
 * No-ops when `SENTRY_DSN` is unset (local dev, tests), so nothing is sent and
 * no network handles are opened.
 *
 * @param component Which service this is, attached as a `component` tag so one
 *   shared Sentry project can distinguish web vs worker events.
 */
export function initSentry(component: "web" | "worker"): void {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;

  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV ?? "development",
    // Railway injects the deploy commit SHA; use it as the release when present
    // so events are attributable to a specific deploy (undefined is fine).
    release: process.env.RAILWAY_GIT_COMMIT_SHA,
    // Errors-only by default; opt into performance tracing via env, no code change.
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? "0"),
    sendDefaultPii: false,
    initialScope: { tags: { component } },
  });
}
