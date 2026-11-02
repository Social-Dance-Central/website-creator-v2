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
