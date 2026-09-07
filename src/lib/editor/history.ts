/**
 * @file history.ts
 * @description Session-local read model over the editor's zundo temporal store
 * (§2.6, turn 17b). It is NOT a second undo model and NOT a second source of
 * truth — every number here is derived from `storeApi.temporal` (the one zundo
 * store) and rollback is a plain `temporal.undo(n)`, redoable for one step.
 *
 * The rule this supports: the status strip always states a number, that number
 * opens the history, and every step afterwards repeats it — so a user never
 * reaches a destructive rollback without knowing how much is about to move.
 *
 * Nothing here is persisted to the server; server-side audit history is a
 * separate product decision (see the brief's §5).
 *
 * Note on actors: this editor's store is single-user (a page carries one
 * `userRole`), so entries are attributed to the current user's role, not a
 * multi-author log. The `count` groups a burst of edits; timestamps are captured
 * live because zundo snapshots don't record them.
 */

import type { EditorStoreApi } from "@/store";

/** Per-store "last saved" marker: `pastStates.length` at the moment of the last
 * successful save, so `unsavedCount` can measure edits accumulated since. Keyed
 * by the temporal store object; a WeakMap so a discarded store is collectable. */
const savedMarker = new WeakMap<object, { len: number }>();

/**
 * Start tracking the save marker for a store. Call once (e.g. in EditorLayout).
 * Idempotent per store; returns an unsubscribe. The marker resets to the current
 * history length whenever the save status transitions into "clean".
 */
export function trackSaveMarker(storeApi: EditorStoreApi): () => void {
  const key = storeApi.temporal;
  if (!savedMarker.has(key)) {
    savedMarker.set(key, { len: storeApi.temporal.getState().pastStates.length });
  }
  return storeApi.subscribe((state, prev) => {
    if (state.saveStatus === "clean" && prev.saveStatus !== "clean") {
      const marker = savedMarker.get(key);
      if (marker) marker.len = storeApi.temporal.getState().pastStates.length;
    }
  });
}

/**
 * How many unsaved changes there are right now. Authoritative when the store is
 * clean (0); otherwise the number of history steps accumulated since the last
 * save marker (never negative — undoing past the marker reads as 0).
 */
export function unsavedCount(storeApi: EditorStoreApi): number {
  if (storeApi.getState().saveStatus === "clean") return 0;
  const len = storeApi.temporal.getState().pastStates.length;
  const base = savedMarker.get(storeApi.temporal)?.len ?? 0;
  return Math.max(0, len - base);
}

/** Total history depth — the count the "History · N" affordance shows. */
export function historyCount(storeApi: EditorStoreApi): number {
  return storeApi.temporal.getState().pastStates.length;
}

/**
 * How many changes rolling back to `targetIndex` (an index into `pastStates`,
 * where 0 is the oldest kept state) would undo. Repeated at every step of the
 * flow — strip → history footer → confirm title → confirm button → toast.
 */
export function changesSince(storeApi: EditorStoreApi, targetIndex: number): number {
  const len = storeApi.temporal.getState().pastStates.length;
  return Math.max(0, len - targetIndex);
}

/**
 * Roll the page back to `targetIndex` in one logical action (a single
 * `temporal.undo(n)`), which zundo keeps redoable for exactly one step — so the
 * result toast can offer a working "Undo". No-op when already at or past it.
 */
export function rollbackTo(storeApi: EditorStoreApi, targetIndex: number): void {
  const steps = changesSince(storeApi, targetIndex);
  if (steps > 0) storeApi.temporal.getState().undo(steps);
}
