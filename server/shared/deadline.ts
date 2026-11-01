/**
 * @file deadline.ts
 * @description `withDeadline`: reject if a promise has not settled in N ms. The one
 * implementation behind the server's bounded awaits (pg-boss release steps, the Resend
 * send, readiness probes, collab data-plane calls). Pure and import-free (no DOM, no
 * Node-only API). NOT shipped to exported sites, whose `templates/server/push.mjs` keeps
 * its own inline copy (it cannot import), and NOT used by the editor store: its
 * `withTimeout` in editor-store.yjs.ts is tick-sensitive (the collab recovery tests pin
 * microtask ordering), so it keeps a hand-rolled `new Promise` race.
 * The underlying work is not cancelled; pass `onTimeout` to abort a transport.
 */

export interface DeadlineOptions {
  /** Exact rejection message. Default: `<label> timed out after <ms>ms`. */
  message?: string;
  /** Runs with the timeout error just before the promise rejects (e.g. abort a controller). */
  onTimeout?: (error: Error) => void;
  /** Let the timer keep a Node process alive (default false: the timer is unref'd where supported). */
  ref?: boolean;
}

/**
 * Settles like `p`, or rejects with an Error once `ms` have passed. The timer is cleared as
 * soon as `p` settles and, unless `ref` is set, never keeps a Node process alive.
 */
export function withDeadline<T>(
  p: PromiseLike<T>,
  ms: number,
  label: string,
  options: DeadlineOptions = {},
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = new Error(options.message ?? `${label} timed out after ${String(ms)}ms`);
      options.onTimeout?.(error);
      reject(error);
    }, ms);
    if (!options.ref) (timer as { unref?: () => void }).unref?.();
  });
  return Promise.race([p, deadline]).finally(() => { clearTimeout(timer); });
}
