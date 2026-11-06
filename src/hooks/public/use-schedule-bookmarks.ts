/**
 * @file use-schedule-bookmarks.ts
 * @description "My schedule" bookmarks for the public Schedule section: a set of
 * session ids kept in the visitor's localStorage, one key per schedule section.
 * Loaded after mount so the prerendered HTML and the first client render agree
 * (no hydration mismatch); storage failures (private mode, quota) degrade to an
 * in-memory set. Every change is announced (`notifyBookmarksChanged`) so the
 * Notifications plugin's bookmark sync can mirror it for session reminders; the
 * bookmarks themselves never depend on it. The set is read again when a sync brings
 * in another device's changes or an account signs out (`BOOKMARKS_REPLACED_EVENT`),
 * and when ANOTHER tab changes it (`storage` event). A toggle reads storage first and
 * changes only that one id (read-modify-write), so a stale in-memory set never
 * overwrites another tab's toggle, a merge result or a sign-out clear — which an
 * account's merge would otherwise take as removals on every device (ARCH-SCHED-2).
 * Export-safe.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { BOOKMARKS_REPLACED_EVENT, notifyBookmarksChanged, SCHEDULE_BOOKMARKS_PREFIX } from "@/lib/public/bookmark-sync";
import { readStorageResult, writeStorageString } from "@/lib/storage";

export function scheduleBookmarksKey(sectionId: string): string {
  return `${SCHEDULE_BOOKMARKS_PREFIX}${sectionId}`;
}

/** The stored set; null when storage cannot be used at all (the in-memory set then stands). */
function readStoredBookmarks(key: string): Set<string> | null {
  const read = readStorageResult(key);
  if (!read.ok) return null;
  try {
    const parsed: unknown = read.value ? JSON.parse(read.value) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

export function useScheduleBookmarks(sectionId: string) {
  const key = scheduleBookmarksKey(sectionId);
  const [bookmarked, setBookmarked] = useState<ReadonlySet<string>>(() => new Set());
  // The latest set, for a toggle while storage is unusable.
  const latest = useRef<ReadonlySet<string>>(bookmarked);

  useEffect(() => {
    const update = (next: ReadonlySet<string>) => {
      latest.current = next;
      setBookmarked(next);
    };
    const stored = readStoredBookmarks(key);
    // Nothing saved (the common case): skip the no-op update so hydration stays
    // a single render. A section's id never changes while it is mounted.
    if (stored && stored.size > 0) update(stored);
    const reload = () => {
      update(readStoredBookmarks(key) ?? new Set());
    };
    // Another tab changed this section's bookmarks, or cleared storage (key null).
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === key) reload();
    };
    window.addEventListener(BOOKMARKS_REPLACED_EVENT, reload);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(BOOKMARKS_REPLACED_EVENT, reload);
      window.removeEventListener("storage", onStorage);
    };
  }, [key]);

  const toggle = useCallback(
    (id: string) => {
      // Read-modify-write against storage (outside the state updater, which React may run twice).
      const next = new Set(readStoredBookmarks(key) ?? latest.current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      // Storage unavailable: keep the in-memory state for this visit.
      writeStorageString(key, JSON.stringify([...next]));
      latest.current = next;
      setBookmarked(next);
      // The sync debounces and then reads storage, so the write above has landed by then.
      notifyBookmarksChanged();
    },
    [key],
  );

  return { bookmarked, toggle };
}
