/**
 * @file bookmark-sync.ts
 * @description Syncs the attendee's "my schedule" bookmarks with the festival
 * project (`public.bookmarks`, schema 7), so the app server can push a reminder
 * before each bookmarked session. Bookmarks live in localStorage, one key per
 * schedule section (`schedule-bookmarks:<section id>` → session ids, see
 * use-schedule-bookmarks); in the project each is a `<section id>/<session id>` row
 * (`bookmarkKey`), at most `BOOKMARK_SYNC_MAX` per attendee (the schema's row cap).
 * Two modes:
 *  - anonymous attendee (`reconcileBookmarks`): the device is the source of truth and
 *    a sync makes the project's rows equal to it (add what is missing, remove what is
 *    gone);
 *  - attendee ACCOUNT (Accounts plugin, `mergeBookmarks`): several devices share the
 *    rows, so a sync is a three-way merge against what this device last synced (its
 *    baseline, `sdc-bookmarks-synced:<user id>`): bookmarks added here are added there,
 *    bookmarks removed here are removed there, and what other devices changed comes
 *    back into this device's storage (`BOOKMARKS_REPLACED_EVENT` tells the schedule).
 *    With no baseline yet (the device just signed in) it is a union: nothing is lost.
 * Both are idempotent, so any failed sync is simply repeated later. Export-safe.
 */
import { BOOKMARK_KEY_RE, BOOKMARK_SYNC_MAX, bookmarkKey } from "@shared/session-reminders";

/** localStorage key prefix of a schedule section's bookmarks. */
export const SCHEDULE_BOOKMARKS_PREFIX = "schedule-bookmarks:";

/** Window event fired after this tab changed a bookmark (the sync listens for it). */
export const BOOKMARKS_CHANGED_EVENT = "sdc:schedule-bookmarks-changed";

/** Window event fired after a sync (or a sign-out) changed this device's bookmarks (the schedule re-reads them). */
export const BOOKMARKS_REPLACED_EVENT = "sdc:schedule-bookmarks-replaced";

/** localStorage key prefix of an account's last synced bookmarks on this device (`mergeBookmarks`). */
export const BOOKMARK_BASELINE_PREFIX = "sdc-bookmarks-synced:";

type SyncStorage = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;

/** Tell a running bookmark sync that the local bookmarks changed. */
export function notifyBookmarksChanged(): void {
  try {
    window.dispatchEvent(new Event(BOOKMARKS_CHANGED_EVENT));
  } catch {
    /* no window (prerender) */
  }
}

/**
 * Every bookmark on this device as festival-project keys, sorted, capped at `limit` (default
 * BOOKMARK_SYNC_MAX, the per-attendee row cap). The account merge reads them ALL (`Infinity`): a key
 * cut off by the cap must not read as "removed on this device" (ARCH-SCHED-6).
 */
export function collectLocalBookmarkKeys(storage: Pick<Storage, "length" | "key" | "getItem"> | null, limit = BOOKMARK_SYNC_MAX): string[] {
  const keys = new Set<string>();
  if (!storage) return [];
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const name = storage.key(i);
      if (!name?.startsWith(SCHEDULE_BOOKMARKS_PREFIX)) continue;
      const sectionId = name.slice(SCHEDULE_BOOKMARKS_PREFIX.length);
      let ids: unknown;
      try {
        ids = JSON.parse(storage.getItem(name) ?? "[]");
      } catch {
        continue;
      }
      if (!Array.isArray(ids)) continue;
      for (const id of ids) {
        const key = typeof id === "string" ? bookmarkKey(sectionId, id) : null;
        if (key) keys.add(key);
      }
    }
  } catch {
    return [];
  }
  return [...keys].sort().slice(0, limit);
}

/** The attendee-API calls a sync needs (see createAttendeeApi). */
export interface BookmarkSyncApi {
  listBookmarks(): Promise<string[]>;
  addBookmarks(keys: readonly string[]): Promise<void>;
  removeBookmarks(keys: readonly string[]): Promise<void>;
}

/**
 * Make the project's bookmarks equal `local`. Removes first, so a full project
 * (the per-attendee cap) has room for the additions. Throws on any failed call;
 * the caller retries on the next change, the next app start or when back online.
 * Run it on calls pinned to the anonymous attendee (`AttendeeApi.pin()`): an account
 * signing in mid-mirror then makes the next call throw instead of deleting the
 * account's other-device bookmarks (SEC-APP-5 / ARCH-SCHED-3).
 */
export async function reconcileBookmarks(api: BookmarkSyncApi, local: readonly string[]): Promise<{ added: number; removed: number }> {
  const want = new Set(local.filter((k) => BOOKMARK_KEY_RE.test(k)).slice(0, BOOKMARK_SYNC_MAX));
  const remote = new Set(await api.listBookmarks());
  const remove = [...remote].filter((k) => !want.has(k) && BOOKMARK_KEY_RE.test(k));
  const add = [...want].filter((k) => !remote.has(k));
  if (remove.length > 0) await api.removeBookmarks(remove);
  if (add.length > 0) await api.addBookmarks(add);
  return { added: add.length, removed: remove.length };
}

/** The keys of `keys` a sync may send, de-duplicated. */
function validKeys(keys: readonly string[]): Set<string> {
  return new Set(keys.filter((k) => BOOKMARK_KEY_RE.test(k)));
}

/**
 * The three-way merge of an account's bookmarks (see the file header): what to add to and remove
 * from the project, and the merged set the account now holds (`result`, the next baseline).
 * `baseline` null = this device never synced with the account: a union. Additions beyond the
 * per-attendee cap are not synced (`unsynced`): they stay on this device, never removed from it
 * (ARCH-SCHED-4), and are offered again by the next sync, when there may be room.
 */
export function planBookmarkMerge(
  local: readonly string[],
  remote: readonly string[],
  baseline: readonly string[] | null,
): { add: string[]; remove: string[]; result: string[]; unsynced: string[] } {
  const mine = validKeys(local);
  const theirs = validKeys(remote);
  const base = baseline ? validKeys(baseline) : null;
  const remove = base ? [...base].filter((k) => !mine.has(k) && theirs.has(k)) : [];
  const kept = [...theirs].filter((k) => !remove.includes(k));
  const room = Math.max(0, BOOKMARK_SYNC_MAX - kept.length);
  // Kept here and in the baseline but gone there = removed on another device: not re-added.
  const additions = [...mine].filter((k) => !theirs.has(k) && !base?.has(k)).sort();
  const add = additions.slice(0, room);
  return { add, remove: remove.sort(), result: [...kept, ...add].sort(), unsynced: additions.slice(room) };
}

/** The account's bookmarks as this device last synced them, or null when it never did. */
export function loadBookmarkBaseline(storage: Pick<Storage, "getItem"> | null, userId: string): string[] | null {
  try {
    const raw = storage?.getItem(BOOKMARK_BASELINE_PREFIX + userId);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed.filter((k): k is string => typeof k === "string") : null;
  } catch {
    return null;
  }
}

function saveBookmarkBaseline(storage: Pick<Storage, "setItem"> | null, userId: string, keys: readonly string[]): void {
  try {
    storage?.setItem(BOOKMARK_BASELINE_PREFIX + userId, JSON.stringify(keys));
  } catch {
    /* storage full or blocked: the next sync is a union again, which loses nothing */
  }
}

function announceReplaced(): void {
  try {
    window.dispatchEvent(new Event(BOOKMARKS_REPLACED_EVENT));
  } catch {
    /* no window (prerender) */
  }
}

/**
 * Apply bookmark keys to this device's storage: add `add`, remove `remove` (as
 * `<section>/<session>` keys), leaving every other stored id alone. Announces the change.
 */
export function applyLocalBookmarkChanges(storage: SyncStorage | null, add: readonly string[], remove: readonly string[]): boolean {
  if (!storage || (add.length === 0 && remove.length === 0)) return false;
  const bySection = new Map<string, { add: Set<string>; remove: Set<string> }>();
  const entry = (key: string, kind: "add" | "remove") => {
    const slash = key.indexOf("/");
    if (slash <= 0) return;
    const section = key.slice(0, slash);
    let changes = bySection.get(section);
    if (!changes) {
      changes = { add: new Set(), remove: new Set() };
      bySection.set(section, changes);
    }
    changes[kind].add(key.slice(slash + 1));
  };
  for (const key of add) entry(key, "add");
  for (const key of remove) entry(key, "remove");
  let changed = false;
  try {
    for (const [section, changes] of bySection) {
      const name = SCHEDULE_BOOKMARKS_PREFIX + section;
      let ids: unknown;
      try {
        ids = JSON.parse(storage.getItem(name) ?? "[]");
      } catch {
        ids = [];
      }
      const current = Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
      const next = current.filter((id) => !changes.remove.has(id));
      for (const id of changes.add) if (!next.includes(id)) next.push(id);
      if (next.length === current.length && next.every((id, i) => id === current[i])) continue;
      storage.setItem(name, JSON.stringify(next));
      changed = true;
    }
  } catch {
    /* storage blocked: the device keeps what it had; the next sync tries again */
  }
  if (changed) announceReplaced();
  return changed;
}

/** The attendee-API calls an account sync needs: the bookmark calls and who is signed in. */
export interface AccountBookmarkSyncApi extends BookmarkSyncApi {
  readonly session: { userId: string } | null;
}

/**
 * One account sync (see the file header): read the project's rows, merge them with this device's
 * bookmarks against the baseline, write both sides, remember the result as the new baseline. Skipped
 * (null) as soon as the session is no longer `userId`'s (signed out or switched meanwhile): the
 * identity is checked again after EVERY await, so a sign-out mid-merge never writes the account's
 * bookmarks back into the storage it just cleared, nor re-creates its baseline (ARCH-SCHED-1). Run it
 * on calls pinned to the account (`AttendeeApi.pin()`), which throw instead of acting for the next
 * identity. Throws on a failed call; the caller retries on the next change, start, return to the app
 * or reconnect.
 */
export async function mergeBookmarks(
  api: AccountBookmarkSyncApi,
  storage: SyncStorage | null,
  userId: string,
): Promise<{ added: number; removed: number; changedLocal: boolean } | null> {
  const stillSignedIn = () => api.session?.userId === userId;
  if (!stillSignedIn()) return null;
  const remote = await api.listBookmarks();
  if (!stillSignedIn()) return null;
  // Every local key, uncapped: a removal is derived from what this device really lacks, never from a
  // key past the cap (ARCH-SCHED-6); the plan caps only the additions (`unsynced` stays here).
  const local = collectLocalBookmarkKeys(storage, Infinity);
  const plan = planBookmarkMerge(local, remote, loadBookmarkBaseline(storage, userId));
  if (plan.remove.length > 0) {
    await api.removeBookmarks(plan.remove);
    if (!stillSignedIn()) return null;
  }
  if (plan.add.length > 0) {
    await api.addBookmarks(plan.add);
    if (!stillSignedIn()) return null;
  }
  // This device keeps what the account holds plus its own additions that did not fit (unsynced).
  const keep = new Set([...plan.result, ...plan.unsynced]);
  const localSet = new Set(local);
  const changedLocal = applyLocalBookmarkChanges(
    storage,
    plan.result.filter((k) => !localSet.has(k)),
    local.filter((k) => !keep.has(k) && BOOKMARK_KEY_RE.test(k)),
  );
  saveBookmarkBaseline(storage, userId, plan.result);
  return { added: plan.add.length, removed: plan.remove.length, changedLocal };
}

/**
 * Forget every bookmark on this device, and every account baseline (an attendee account signed out:
 * the next person on a shared phone must not inherit the schedule). Announces the change.
 */
export function clearDeviceBookmarks(storage: SyncStorage | null): void {
  if (!storage) return;
  const names: string[] = [];
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const name = storage.key(i);
      if (name?.startsWith(SCHEDULE_BOOKMARKS_PREFIX) || name?.startsWith(BOOKMARK_BASELINE_PREFIX)) names.push(name);
    }
    for (const name of names) storage.removeItem(name);
  } catch {
    /* storage blocked: nothing was stored either */
  }
  announceReplaced();
}
