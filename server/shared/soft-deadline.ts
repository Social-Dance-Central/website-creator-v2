/**
 * @file soft-deadline.ts
 * @description `softDeadline`: wait for a promise, but give up quietly after N ms. The "resolve on
 * timeout" sibling of `withDeadline` (deadline.ts, which rejects): used by the shutdown sequences,
 * where a wedged step must never block the process from exiting and a late result is of no interest.
 * Pure and import-free; not shipped to exported sites. The underlying work is not cancelled, and a
 * rejection of `p` before the deadline still propagates (callers that must not throw catch it).
 */

/** What `softDeadline` resolves to when the deadline passes first. */
export const DEADLINE_PASSED = Symbol("deadline-passed");

/**
 * Settles like `p`, or resolves to {@link DEADLINE_PASSED} once `ms` have passed. `onTimeout` runs
 * (once) when the deadline wins, e.g. to log. The timer is cleared as soon as `p` settles and never
 * keeps a Node process alive.
 */
export async function softDeadline<T>(
  p: PromiseLike<T>,
  ms: number,
  onTimeout?: () => void,
): Promise<T | typeof DEADLINE_PASSED> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<typeof DEADLINE_PASSED>((resolve) => {
    timer = setTimeout(() => {
      onTimeout?.();
      resolve(DEADLINE_PASSED);
    }, ms);
    (timer as { unref?: () => void }).unref?.();
  });
  try {
    return await Promise.race([p, deadline]);
  } finally {
    clearTimeout(timer);
  }
}
