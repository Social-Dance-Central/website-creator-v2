import * as Sentry from "@sentry/react";

/**
 * Editor-only Sentry initializer for the React SPA.
 *
 * EXPORT-SAFETY: this file lives at the src/ root and is NOT under any
 * export-collected directory (the "public" component/lib/hook dirs, src/constants,
 * src/types, …) nor on EXPORT_MANIFEST.rootLibFiles, so the collector never ships it into an
 * exported customer site. `@sentry/react` is also absent from the committed
 * `server/worker/export-package/package.json` manifest that scaffold.ts installs
 * into an export — the export build never even has the dependency available to
 * bundle. Keep it that way — only main.tsx (the editor entry, never collected)
 * imports this.
 *
 * Reads `VITE_SENTRY_DSN` (a DSN is public and safe to embed in the bundle).
 * No-ops when unset, so local dev / tests send nothing.
 */
export function initSentryClient(): void {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return;

  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    // Errors-only by default; opt into performance tracing via env, no code change.
    tracesSampleRate: Number(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE ?? "0"),
    sendDefaultPii: false,
    initialScope: { tags: { component: "editor" } },
    // Benign Supabase auth (navigator.locks) token-refresh contention across tabs: opening the
    // editor in multiple tabs lets a newer context "steal" the auth-token lock from an in-flight
    // one. The stealing context still completes the refresh, so the user is never signed out. It
    // fires from auth-js's auto-refresh timer (no app-level catch seam), so the Sentry init is the
    // only place to drop it. See Sentry WEBSITECREATOR-WWW-4.
    ignoreErrors: [
      "Lock was stolen by another request", // raw Web Locks AbortError (older auth-js)
      /another request stole it/, // auth-js NavigatorLockAcquireTimeoutError message
      "NavigatorLockAcquireTimeoutError", // also match by exception type
    ],
  });
}
