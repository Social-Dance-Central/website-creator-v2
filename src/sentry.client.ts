import * as Sentry from "@sentry/react";
import { BENIGN_LOCK_ERROR_PATTERNS } from "./install-lock-rejection-suppressor.ts";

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
    // Drop the benign Supabase auth Web Locks "steal" rejections — background
    // token-refresh lock contention (StrictMode double-mount / multi-tab), not a
    // real error. Shared with the unhandledrejection suppressor so the two never
    // drift; needed here independently because Sentry's own global handler fires
    // regardless of that listener's preventDefault(). See
    // install-lock-rejection-suppressor.ts.
    ignoreErrors: BENIGN_LOCK_ERROR_PATTERNS,
  });
}
