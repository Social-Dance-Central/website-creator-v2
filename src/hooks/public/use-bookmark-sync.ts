/**
 * @file use-bookmark-sync.ts
 * @description Keeps the festival project's copy of the attendee's bookmarks in
 * step with the device while session reminders can reach them (`active`: the page
 * publishes reminders and this browser's push subscription is registered). One
 * full sync (`reconcileBookmarks`) when it becomes active — app start or just
 * enabled — then a debounced one after every bookmark change in this tab or
 * another (`storage` event), and when the device comes back online. A failed sync
 * is never retried in a loop: the next change, start or reconnect repeats it. It
 * runs in the background and never blocks the schedule. Switching notifications
 * off removes the synced copy (reminders no longer need it); while inactive
 * nothing leaves the device. Export-safe.
 */
import { useEffect, useRef } from "react";
import {
  BOOKMARKS_CHANGED_EVENT,
  SCHEDULE_BOOKMARKS_PREFIX,
  collectLocalBookmarkKeys,
  reconcileBookmarks,
  type BookmarkSyncApi,
} from "@/lib/public/bookmark-sync";

export const BOOKMARK_SYNC_DEBOUNCE_MS = 1500;

export interface UseBookmarkSyncOptions {
  api: BookmarkSyncApi & { clearBookmarks(): Promise<void> };
  active: boolean;
  /** Test seam. */
  debounceMs?: number;
}

function localStorageOrNull(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

export function useBookmarkSync({ api, active, debounceMs = BOOKMARK_SYNC_DEBOUNCE_MS }: UseBookmarkSyncOptions): void {
  const wasActive = useRef(false);

  useEffect(() => {
    if (!active) {
      // Only an active → inactive switch (notifications turned off) clears the copy.
      if (wasActive.current) {
        wasActive.current = false;
        void api.clearBookmarks().catch(() => undefined);
      }
      return;
    }
    wasActive.current = true;
    let cancelled = false;
    let running = false;
    let again = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const run = async (): Promise<void> => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        await reconcileBookmarks(api, collectLocalBookmarkKeys(localStorageOrNull()));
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

    void run();
    window.addEventListener(BOOKMARKS_CHANGED_EVENT, schedule);
    window.addEventListener("storage", onStorage);
    window.addEventListener("online", schedule);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      window.removeEventListener(BOOKMARKS_CHANGED_EVENT, schedule);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", schedule);
    };
  }, [active, api, debounceMs]);
}
