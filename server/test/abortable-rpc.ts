/**
 * @file server/test/abortable-rpc.ts
 * @description Test double for a Supabase RPC builder. Production code attaches its
 * deadline with `abortable()` (server/shared/deadline.ts), which FAILS CLOSED on a
 * builder without `abortSignal()`, so an `rpc` double must expose one. The signal is
 * accepted and ignored: these doubles resolve immediately.
 */

export type AbortableResult<T> = Promise<T> & { abortSignal: (signal: AbortSignal) => Promise<T> };

/** A promise of `result` that also has the `abortSignal()` a real Supabase builder has. */
export function abortableResult<T>(result: Promise<T> | T): AbortableResult<T> {
  const promise = Promise.resolve(result);
  return Object.assign(promise, { abortSignal: () => promise });
}

/** Wrap an `rpc(name, args)` implementation so each call returns an {@link abortableResult}. */
export function abortableRpc<A extends unknown[], R>(
  impl: (...args: A) => Promise<R> | R,
): (...args: A) => AbortableResult<R> {
  return (...args: A) => abortableResult(impl(...args));
}
