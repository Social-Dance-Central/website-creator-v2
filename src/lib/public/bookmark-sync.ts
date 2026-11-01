/**
 * @file bookmark-sync.ts
 * @description Mirrors the attendee's "my schedule" bookmarks into the festival
 * project (`public.bookmarks`, schema 7) so the app server can push a reminder
 * before each bookmarked session. The device stays the source of truth: bookmarks
 * live in localStorage, one key per schedule section (`schedule-bookmarks:<section
 * id>` → session ids, see use-schedule-bookmarks), and a sync only ever makes the
 * project's rows equal to that set — add what is missing, remove what is gone —
 * so it is idempotent and any failed sync is simply repeated later. A bookmark is
 * stored under `<section id>/<session id>` (`bookmarkKey`), at most
 * `BOOKMARK_SYNC_MAX` per attendee (the schema's row cap). Export-safe.
 */
import { BOOKMARK_KEY_RE, BOOKMARK_SYNC_MAX, bookmarkKey } from "@shared/session-reminders";

/** localStorage key prefix of a schedule section's bookmarks. */
export const SCHEDULE_BOOKMARKS_PREFIX = "schedule-bookmarks:";

/** Window event fired after this tab changed a bookmark (the sync listens for it). */
export const BOOKMARKS_CHANGED_EVENT = "sdc:schedule-bookmarks-changed";

/** Tell a running bookmark sync that the local bookmarks changed. */
export function notifyBookmarksChanged(): void {
  try {
    window.dispatchEvent(new Event(BOOKMARKS_CHANGED_EVENT));
  } catch {
    /* no window (prerender) */
  }
}

/** Every bookmark on this device as festival-project keys, sorted, capped at BOOKMARK_SYNC_MAX. */
export function collectLocalBookmarkKeys(storage: Pick<Storage, "length" | "key" | "getItem"> | null): string[] {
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
  return [...keys].sort().slice(0, BOOKMARK_SYNC_MAX);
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
