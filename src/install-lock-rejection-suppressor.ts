/**
 * @file install-lock-rejection-suppressor.ts
 * @description Silences a benign, well-known background rejection from the
 * Supabase auth client's Web Locks usage.
 *
 * `@supabase/auth-js`'s internal `navigatorLock` guards the `sb-<ref>-auth-token`
 * refresh with a `navigator.locks` lock. When two acquirers collide — React
 * `<StrictMode>` double-mounts the app in dev, and multiple editor tabs share one
 * origin — auth-js's acquire timeout fires and it re-requests the lock with
 * `{ steal: true }`. The browser then rejects the losing holder's still-pending
 * `locks.request` promise with a raw `AbortError: Lock broken by another request
 * with the 'steal' option.` (DOMException code 20). No token refresh is lost and
 * the editor keeps working; the rejection is pure noise. Left alone it surfaces as
 * an uncaught rejection in the console and (via @sentry/react's global handler) as
 * a Sentry error — see the prod incident on /edit/*.
 *
 * `BENIGN_LOCK_ERROR_PATTERNS` is the single source of truth for this family and is
 * reused by `src/sentry.client.ts` (`ignoreErrors`) so the two layers never drift.
 * The Sentry filter is still required independently: Sentry's global
 * `unhandledrejection` handler runs regardless of our `preventDefault()`.
 *
 * EXPORT-SAFETY: this file lives at the src/ root and is NOT under any
 * export-collected directory nor on EXPORT_MANIFEST.rootLibFiles, so the collector
 * never ships it into an exported customer site (which has no Supabase auth client
 * and so never hits this lock). Only main.tsx (the editor entry, never collected)
 * and sentry.client.ts import it. Keep it that way.
 */

/**
 * Tight patterns for the benign Supabase auth lock-contention rejections. Kept
 * narrow so genuine `AbortError`s (e.g. a fetch "The user aborted a request.")
 * are never suppressed. Matched against a `"<name>: <message>"` haystack (see
 * `reasonText`), so a pattern can target either the message text or the error
 * type. Covers every variant seen across browsers / auth-js versions:
 * - native Web Locks steal rejection (DOMException AbortError) — the "steal
 *   option" wording and the older "Lock was stolen by another request" wording
 * - auth-js `NavigatorLockAcquireTimeoutError` (message + type)
 * - auth-js `ifAvailable` immediate-failure and null-lock paths
 */
export const BENIGN_LOCK_ERROR_PATTERNS: RegExp[] = [
  /Lock broken by another request with the 'steal' option/,
  /Lock was stolen by another request/,
  /another request stole it/,
  /NavigatorLockAcquireTimeoutError/,
  /Acquiring an exclusive Navigator ?LockManager lock .* immediately failed/,
  /Navigator ?LockManager returned a null lock/,
];

/**
 * Build a comparable string from an unknown rejection reason. For `Error`s
 * (including `DOMException`) it returns `"<name>: <message>"` — mirroring how
 * Sentry composes `ignoreErrors` haystacks — so a pattern can match either the
 * message text or the error type (e.g. `NavigatorLockAcquireTimeoutError`).
 */
function reasonText(reason: unknown): string {
  if (typeof reason === "string") return reason;
  if (reason instanceof Error) return `${reason.name}: ${reason.message}`; // DOMException is an Error subclass
  if (reason && typeof reason === "object" && "message" in reason) {
    return String((reason as { message: unknown }).message);
  }
  return "";
}

/** True only for the benign Supabase auth lock-contention rejection family. */
export function isBenignLockRejection(reason: unknown): boolean {
  const text = reasonText(reason);
  if (!text) return false;
  return BENIGN_LOCK_ERROR_PATTERNS.some((pattern) => pattern.test(text));
}

let installed = false;

/**
 * Suppress the console noise from the benign auth lock rejections by
 * `preventDefault()`-ing only those `unhandledrejection` events. Idempotent; call
 * once at app startup (before the app mounts, so it catches refresh-triggered
 * rejections). Genuine rejections are left untouched so they still surface.
 */
export function installLockRejectionSuppressor(): void {
  if (typeof window === "undefined" || installed) return;
  installed = true;
  window.addEventListener("unhandledrejection", (event) => {
    if (isBenignLockRejection(event.reason)) {
      event.preventDefault();
    }
  });
}
