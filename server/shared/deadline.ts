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

/**
 * The ceiling for one Supabase data-plane call made by the collab server and the export
 * worker. 30 s so persisting a large Y.Doc bytea, a large page's normalized projection or a
 * big export read can finish (a tighter deadline aborted mid-write and left rows silently
 * stale), yet a stalled call can never hold a handler or a pg-boss slot open indefinitely.
 */
export const DATA_PLANE_TIMEOUT_MS = 30_000;

/** A query builder that can carry an abort signal (a real Supabase builder always can). */
export type AbortableQuery<T> = PromiseLike<T> & {
  abortSignal?: (signal: AbortSignal) => PromiseLike<T>;
};

/**
 * Attach `signal` to a Supabase query builder so the deadline really aborts the transport.
 * FAILS CLOSED: a builder without `abortSignal` would run with NO deadline, so it throws
 * instead of silently falling back to the bare query. Test doubles must provide an
 * `abortSignal` (see `server/test/supabase-mock.ts`).
 */
export function abortable<T>(query: AbortableQuery<T>, signal: AbortSignal): PromiseLike<T> {
  if (typeof query.abortSignal !== "function") {
    throw new Error("abortable: the query builder has no abortSignal(); refusing to run it without a deadline");
  }
  return query.abortSignal(signal);
}
