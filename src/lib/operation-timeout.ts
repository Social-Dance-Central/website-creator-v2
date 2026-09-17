/** Await an otherwise-unabortable promise under a caller-owned deadline. */
export async function awaitWithSignal<T>(
  promise: Promise<T>,
  signal: AbortSignal,
  message: string,
): Promise<T> {
  if (signal.aborted) throw new Error(message);
  return Promise.race([
    promise,
    new Promise<never>((_resolve, reject) => {
      signal.addEventListener("abort", () => { reject(new Error(message)); }, { once: true });
    }),
  ]);
}
