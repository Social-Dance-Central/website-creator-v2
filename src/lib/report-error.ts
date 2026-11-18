/**
 * @file report-error.ts
 * @description Single reporting seam for caught runtime errors (error boundaries,
 * try/catch sites). Logs through the structured client {@link logger} AND forwards
 * to Sentry (`Sentry.captureException`) so render errors swallowed by the editor's
 * error boundaries still reach the tracker. Callers never talk to Sentry directly.
 * Sentry is initialized (editor only) by `src/sentry.client.ts`, which keeps every
 * PII data-collection category off; without `VITE_SENTRY_DSN` no client exists and
 * `captureException` is a no-op, so local dev and tests send nothing.
 */

import * as Sentry from "@sentry/react";
import { logger } from "@/lib/logger";

/**
 * Unactionable browser-security artifact: the editor's same-origin preview
 * iframe briefly resolves to a CROSS-ORIGIN document when a nested third-party
 * embed (e.g. a YouTube <iframe>) has navigation context at the moment a React
 * effect runs or — more often — when its cleanup runs during unmount. Touching
 * ANY property on that Window then throws a `SecurityError: Blocked a frame …
 * from accessing a cross-origin frame` (Sentry WEBSITECREATOR-WWW-9 read
 * `removeEventListener`; WWW-A read `scrollTo`). First-party effects that reach
 * into the frame are guarded (PreviewIframe/LivePreview), but React's own and
 * third-party libraries' effect cleanups are not, and we cannot patch them.
 * These are caught by the preview error boundary and auto-recover, so they are
 * logged for local visibility but NOT forwarded to Sentry — there is nothing to
 * fix and they only drown out real issues.
 */
function isCrossOriginFrameError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "SecurityError" || /SecurityError/.test(error.name)) &&
    /cross-origin frame/i.test(error.message)
  );
}

/**
 * Report a caught error with optional structured context (boundary name,
 * component stack, ids…). Never throws — reporting must not itself break the
 * caller. The context is attached as Sentry `extra`; a string `boundary` is also
 * promoted to a searchable tag.
 */
export function reportError(
  error: unknown,
  context?: Record<string, unknown>,
): void {
  try {
    logger.error("Caught runtime error", { error, ...context });
  } catch {
    // Logging must never prevent the capture below.
  }
  // Known-benign, unactionable cross-origin frame access: log above, don't page.
  if (isCrossOriginFrameError(error)) return;
  try {
    const boundary = context?.boundary;
    Sentry.captureException(error, {
      extra: context,
      ...(typeof boundary === "string" ? { tags: { boundary } } : {}),
    });
  } catch {
    // Reporting must never surface a new error to the caller.
  }
}
