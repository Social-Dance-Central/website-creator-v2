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
 * WIRED vs PARKED. Only `trackSaveMarker` and `unsavedCount` are live —
 * EditorLayout calls them for the status strip's unsaved counter. Everything
 * else (`trackHistory`, `historyEntries`, `changesSince`, `rollbackTo`, and
 * `historyCount`, which EditorLayout reads straight off the temporal store
 * instead) is complete and unit-tested but has NO caller outside the tests: the
 * History popover UI it was written for was never shipped. Treat that half as
 * parked, not as live behaviour, and keep the two halves separable.
 *
 * Note on actors: this editor's store is single-user (a page carries one
 * `userRole`), so entries are attributed to the current user's role, not a
 * multi-author log. The `count` groups a burst of edits; timestamps are captured
 * live because zundo snapshots don't record them.
 */

import type { EditorStoreApi } from "@/store";
import type { Page } from "@/types";

/** One grouped, display-ready change (single-user: no actor column — every edit
 * is the current user; a multi-author log would add `actorId`/`actorRole`). */
export interface HistoryEntry {
  /** Stable key for React (the group's oldest pastStates index). */
  id: string;
  /** pastStates index rolling back "to here" targets — undoes this change and
   * everything newer. `changesSince(storeApi, index)` is how many that is. */
  index: number;
  /** Capture time of the group's newest edit (ms epoch). */
  at: number;
  /** Human sentence for the change ("Edited hero", "Reordered sections"). */
  summary: string;
  /** How many adjacent same-kind edits were merged into this row (≥1). */
  count: number;
}

/** Live capture, per store: `{ at, summary }` for each pastStates index. zundo
 * snapshots carry neither, so we record them as edits happen. Kept length-synced
 * to pastStates (undo/rollback truncates it). */
interface EditMeta { at: number; summary: string }
const editLog = new WeakMap<object, EditMeta[]>();

/** Top-level page diff → a short sentence. Single-user, best-effort: names the
 * most salient changed area rather than every field. */
function summarizeChange(prev: Page | null, cur: Page | null): string {
  if (!prev || !cur) return "Edited page";
  const p = prev as unknown as Record<string, unknown>;
  const c = cur as unknown as Record<string, unknown>;

  const sa = prev.sections ?? [];
  const sb = cur.sections ?? [];
  if (sa.length !== sb.length) {
    return sb.length > sa.length ? "Added a section" : "Removed a section";
  }
  const ids = (arr: Page["sections"]) => arr?.map((s) => s.id).join(",") ?? "";
  if (sa.length > 0 && ids(sa) !== ids(sb)) return "Reordered sections";
  // A single section's content changed → name it by label.
  for (let i = 0; i < sb.length; i++) {
    if (JSON.stringify(sa[i]) !== JSON.stringify(sb[i])) {
      const label = sb[i]?.label;
      return label ? `Edited ${label}` : "Edited a section";
    }
  }

  const changed = (keys: readonly (keyof Page)[]) =>
    keys.some((k) => JSON.stringify(prev[k]) !== JSON.stringify(cur[k]));
  if (changed(["title", "tagline", "location_text", "hero_layout", "hero_image", "hero_video", "hero_blur", "hero_overlay_opacity", "translations"])) {
    return "Edited hero";
  }
  if (Object.keys(c).some((k) => (k.startsWith("color") || k.includes("font") || k.includes("theme")) && JSON.stringify(p[k]) !== JSON.stringify(c[k]))) {
    return "Edited branding";
  }
  return "Edited settings";
}

/**
 * Start capturing per-edit timestamps + summaries for a store; idempotent,
 * returns an unsubscribe. The log stays length-synced to `pastStates` — growing
 * appends `{ at: now, summary }`, undo/rollback truncates.
 *
 * PARKED: no production caller. Whoever ships the History popover must call this
 * once, from the component that owns the store, or `historyEntries` reads empty.
 */
export function trackHistory(storeApi: EditorStoreApi): () => void {
  const key = storeApi.temporal;
  if (!editLog.has(key)) editLog.set(key, []);
  let prevLen = storeApi.temporal.getState().pastStates.length;
  return storeApi.temporal.subscribe((t) => {
    const log = editLog.get(key);
    if (!log) return;
    const len = t.pastStates.length;
    if (len > prevLen) {
      // The just-pushed pastState is the page BEFORE this edit; summarize the
      // transition from it to the current (post-edit) page.
      const before = (t.pastStates[len - 1] as { page?: Page } | undefined)?.page ?? null;
      const summary = summarizeChange(before, storeApi.getState().page);
      const at = Date.now();
      for (let i = prevLen; i < len; i++) log[i] = { at, summary };
    }
    if (len < log.length) log.length = len; // undo/rollback trimmed history
    prevLen = len;
  });
}

/**
 * The display list, newest first. Adjacent same-summary edits within 30s collapse
 * into one entry with a `count` (otherwise a burst of typing is unreadable). Each
 * entry's `index` targets `rollbackTo`.
 *
 * PARKED (see the file header): returns [] unless `trackHistory` is running.
 */
export function historyEntries(storeApi: EditorStoreApi): HistoryEntry[] {
  const log = editLog.get(storeApi.temporal) ?? [];
  const len = storeApi.temporal.getState().pastStates.length;
  const GROUP_MS = 30_000;

  // Walk oldest→newest, merging adjacent same-summary within 30s. Indices with
  // no captured meta pre-date tracking (the initial page load, before the temporal
  // store was cleared + trackHistory subscribed) — they are not user edits, skip them.
  const groups: HistoryEntry[] = [];
  for (let i = 0; i < len; i++) {
    const meta = log[i];
    if (!meta) continue;
    const last = groups[groups.length - 1];
    if (last && last.summary === meta.summary && Math.abs(meta.at - last.at) <= GROUP_MS) {
      last.count += 1;
      last.at = meta.at; // group time tracks the newest edit in the burst
    } else {
      groups.push({ id: String(i), index: i, at: meta.at, summary: meta.summary, count: 1 });
    }
  }
  return groups.reverse(); // newest first
}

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

/**
 * Total history depth — the count the "History · N" affordance shows.
 * PARKED (see the file header): EditorLayout reads `pastStates.length` from the
 * temporal store directly, so only the tests call this today.
 */
export function historyCount(storeApi: EditorStoreApi): number {
  return storeApi.temporal.getState().pastStates.length;
}

/**
 * How many changes rolling back to `targetIndex` (an index into `pastStates`,
 * where 0 is the oldest kept state) would undo. Intended to be repeated at every
 * step of the flow — strip → history footer → confirm title → confirm button →
 * toast. PARKED (see the file header): only the tests call it today.
 */
export function changesSince(storeApi: EditorStoreApi, targetIndex: number): number {
  const len = storeApi.temporal.getState().pastStates.length;
  return Math.max(0, len - targetIndex);
}

/**
 * Roll the page back to `targetIndex` in one logical action (a single
 * `temporal.undo(n)`), which zundo keeps redoable for exactly one step — so the
 * result toast can offer a working "Undo". No-op when already at or past it.
 *
 * PARKED (see the file header): no production caller.
 */
export function rollbackTo(storeApi: EditorStoreApi, targetIndex: number): void {
  const steps = changesSince(storeApi, targetIndex);
  if (steps > 0) storeApi.temporal.getState().undo(steps);
}
