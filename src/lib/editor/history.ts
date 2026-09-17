/**
 * @file history.ts
 * @description Session-local read model over the editor's zundo temporal store
 * (§2.6, turn 17b). It is NOT a second undo model and NOT a second source of
 * truth — every number here is derived from `storeApi.temporal` (the one zundo
 * store).
 *
 * Nothing here is persisted to the server; server-side audit history is a
 * separate product decision (see the brief's §5).
 *
 * Only `trackSaveMarker` and `unsavedCount` are live — EditorLayout calls them
 * for the status strip's unsaved counter. This file previously also carried a
 * parked half (`trackHistory`/`historyEntries`/`changesSince`/`rollbackTo`/
 * `historyCount`) written for a History popover that was never shipped; it had
 * no production caller (R-5 audit) and was removed.
 */

import type { EditorStoreApi } from "@/store";

/** Per-store "last saved" marker: `pastStates.length` at the moment of the last
 * successful save, so `unsavedCount` can measure edits accumulated since. Keyed
 * by the temporal store object; a WeakMap so a discarded store is collectable. */
const savedMarker = new WeakMap<object, { len: number }>();

/**
 * Start tracking the save marker for a store. Called once by EditorLayout.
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
