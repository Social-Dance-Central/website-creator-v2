/**
 * @file timeout-signal.ts
 * @description `timeoutSignal(ms)`: an AbortSignal that aborts after `ms`, built from a manual
 * AbortController + timer. `AbortSignal.timeout()` needs iOS Safari 16.x/17.4+ and an installed
 * app may run older, where it is `undefined` and every request would throw before being sent.
 * Unlike `AbortSignal.timeout` the timer is cleared by `clear()` once the request (including its
 * body read) is done, so no timer lingers; `abort()` lets the owner cancel early (unmount).
 * Export-safe (no DOM-only imports beyond the global timer).
 */

export interface TimeoutSignal {
  /** Aborts when the deadline passes or `abort()` is called. */
  signal: AbortSignal;
  /** Abort now (e.g. on unmount); also stops the timer. */
  abort(): void;
  /** Stop the timer without aborting; call in `finally` once the request is complete. */
  clear(): void;
}

export function timeoutSignal(ms: number): TimeoutSignal {
  const controller = new AbortController();
  const timer = setTimeout(() => { controller.abort(); }, ms);
  return {
    signal: controller.signal,
    abort: () => { clearTimeout(timer); controller.abort(); },
    clear: () => { clearTimeout(timer); },
  };
}
