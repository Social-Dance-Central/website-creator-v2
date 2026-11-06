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
 * (`reconcileBookmarks`); an account merges (`mergeBookmarks`). Every sync runs on
 * calls PINNED to the identity it started with (`AttendeeApi.pin()`): a sign-in,
 * sign-out or another tab's switch mid-sync makes its next call throw, so a mirror
 * never deletes an account's rows, a merge never adds to a fresh anonymous user,
 * and nothing is written back into storage a sign-out cleared (ARCH-SCHED-1/-3,
 * SEC-APP-5). The mirror only runs for an anonymous session (the `account` prop
 * may trail a sign-in by one render). A failed sync is never retried in a loop: the
 * next change, start or reconnect repeats it. It runs in the background and never
 * blocks the schedule. Switching notifications off removes an anonymous device's
 * synced copy (reminders no longer need it), never an account's (its other devices
 * still use it); while inactive nothing leaves the device. Export-safe.
 */
import { useEffect, useRef } from "react";
import {
  BOOKMARKS_CHANGED_EVENT,
  SCHEDULE_BOOKMARKS_PREFIX,
  collectLocalBookmarkKeys,
  mergeBookmarks,
  reconcileBookmarks,
  type AccountBookmarkSyncApi,
} from "@/lib/public/bookmark-sync";
import { browserStorage } from "@/lib/storage";

export const BOOKMARK_SYNC_DEBOUNCE_MS = 1500;

/** Bookmark calls bound to one identity (see AttendeeApi.pin). */
export interface PinnedBookmarkApi extends AccountBookmarkSyncApi {
  readonly userId: string;
  readonly anonymous: boolean;
  clearBookmarks(): Promise<void>;
}

/** What the sync needs of the attendee client (sharedAttendeeApi). */
export interface BookmarkSyncClient {
  /** Signs in anonymously when there is no session yet (the mirror may be the first call). */
  ensureSession(): Promise<unknown>;
  /** Calls pinned to the identity signed in now; null when there is none. */
  pin(): PinnedBookmarkApi | null;
}

export interface UseBookmarkSyncOptions {
  api: BookmarkSyncClient;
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
      // Only an active → inactive switch (notifications turned off) clears the copy, and only an anonymous one.
      if (mirroring.current) {
        mirroring.current = false;
        const pinned = api.pin();
        if (pinned?.anonymous) void pinned.clearBookmarks().catch(() => undefined);
      }
      return;
    }
    mirroring.current = account === null;
    let cancelled = false;
    let running = false;
    let again = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const syncOnce = async (): Promise<void> => {
      if (account === null) {
        await api.ensureSession();
        const pinned = api.pin();
        // An account is signed in (the prop trails it by a render): mirroring would delete its other devices' bookmarks.
        if (!pinned?.anonymous || cancelled) return;
        await reconcileBookmarks(pinned, collectLocalBookmarkKeys(browserStorage()));
        return;
      }
      const pinned = api.pin();
      if (pinned?.userId !== account || cancelled) return;
      await mergeBookmarks(pinned, browserStorage(), account);
    };

    const run = async (): Promise<void> => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        await syncOnce();
      } catch {
        // Offline, the project refused, or the identity changed mid-sync: the next change, start or reconnect retries.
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
