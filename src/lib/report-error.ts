/**
 * @file report-error.ts
 * @description Single reporting seam for caught runtime errors (error boundaries,
 * try/catch sites). Routes through the structured client {@link logger} today and
 * is the ONE place to wire a client error tracker (e.g. `@sentry/react`
 * `Sentry.captureException`) later — so callers never talk to Sentry directly.
 * The editor does not initialize Sentry on the client yet; until it does this
 * just logs.
 */

import { logger } from "@/lib/logger";

/**
 * Report a caught error with optional structured context (boundary name,
 * component stack, ids…). Never throws — reporting must not itself break the
 * caller. When a client error tracker is added, capture it here (guarded by
 * whether it was initialized) in addition to the structured log.
 */
export function reportError(
  error: unknown,
  context?: Record<string, unknown>,
): void {
  try {
    logger.error("Caught runtime error", { error, ...context });
    // TODO(sentry): once the editor initializes @sentry/react on the client,
    // forward here, e.g.:
    //   if (isSentryInitialized) Sentry.captureException(error, { extra: context });
  } catch {
    // Reporting must never surface a new error to the caller.
  }
}
