/**
 * @file use-bookmark-sync.ts
 * @description Keeps the festival project's copy of the attendee's bookmarks in
 * step with the device while it is needed (`active`): session reminders can reach
 * the attendee (the page publishes reminders and this browser's push subscription
 * is registered), or an attendee account is signed in (`account`, Accounts plugin:
 * the bookmarks follow the account to every device). One full sync when it becomes
 * active — app start, just enabled, just signed in — then a debounced one after
 * every bookmark change in this tab or another (`storage` event), when the device
 * comes back online, and (accounts) when the app returns to the foreground, to pick
 * up other devices' changes. An anonymous device mirrors itself
 * (`reconcileBookmarks`); an account merges (`mergeBookmarks`). A failed sync is
 * never retried in a loop: the next change, start or reconnect repeats it. It runs
 * in the background and never blocks the schedule. Switching notifications off
 * removes an anonymous device's synced copy (reminders no longer need it), never an
 * account's (its other devices still use it); while inactive nothing leaves the
 * device. Export-safe.
 */
import { useEffect, useRef } from "react";
import {
  BOOKMARKS_CHANGED_EVENT,
  SCHEDULE_BOOKMARKS_PREFIX,
  collectLocalBookmarkKeys,
  mergeBookmarks,
  reconcileBookmarks,
  type BookmarkSyncApi,
} from "@/lib/public/bookmark-sync";
import { browserStorage } from "@/lib/storage";

export const BOOKMARK_SYNC_DEBOUNCE_MS = 1500;

export interface UseBookmarkSyncOptions {
  api: BookmarkSyncApi & { clearBookmarks(): Promise<void>; readonly session?: { userId: string } | null };
  active: boolean;
  /** The user id of the signed-in attendee account (Accounts plugin), else null: merge instead of mirror. */
  account?: string | null;
  /** Test seam. */
  debounceMs?: number;
}

export function useBookmarkSync({ api, active, account = null, debounceMs = BOOKMARK_SYNC_DEBOUNCE_MS }: UseBookmarkSyncOptions): void {
  // Whether the last active sync was an anonymous device's mirror (only that copy is cleared).
  const mirroring = useRef(false);

  useEffect(() => {
    if (!active) {
      // Only an active → inactive switch (notifications turned off) clears the copy.
      if (mirroring.current) {
        mirroring.current = false;
        void api.clearBookmarks().catch(() => undefined);
      }
      return;
    }
    mirroring.current = account === null;
    let cancelled = false;
    let running = false;
    let again = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The session is read live: the first call of a sync may only just have created it.
    const accountApi = {
      get session() {
        return api.session ?? null;
      },
      listBookmarks: () => api.listBookmarks(),
      addBookmarks: (keys: readonly string[]) => api.addBookmarks(keys),
      removeBookmarks: (keys: readonly string[]) => api.removeBookmarks(keys),
    };

    const run = async (): Promise<void> => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        if (account === null) await reconcileBookmarks(api, collectLocalBookmarkKeys(browserStorage()));
        else await mergeBookmarks(accountApi, browserStorage(), account);
      } catch {
        // Offline or the project refused: the next change, start or reconnect retries.
      } finally {
        running = false;
        if (again && !cancelled) {
          again = false;
          void run();
        }
      }
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { void run(); }, debounceMs);
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith(SCHEDULE_BOOKMARKS_PREFIX)) schedule();
    };
    // Back in the foreground: another device of the account may have changed the bookmarks.
    const onVisible = () => {
      if (account !== null && document.visibilityState === "visible") schedule();
    };

    void run();
    window.addEventListener(BOOKMARKS_CHANGED_EVENT, schedule);
    window.addEventListener("storage", onStorage);
    window.addEventListener("online", schedule);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener(BOOKMARKS_CHANGED_EVENT, schedule);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", schedule);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [active, account, api, debounceMs]);
}
