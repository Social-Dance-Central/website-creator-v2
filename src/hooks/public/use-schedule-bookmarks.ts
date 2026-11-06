/**
 * @file use-schedule-bookmarks.ts
 * @description "My schedule" bookmarks for the public Schedule section: a set of
 * session ids kept in the visitor's localStorage, one key per schedule section.
 * Loaded after mount so the prerendered HTML and the first client render agree
 * (no hydration mismatch); storage failures (private mode, quota) degrade to an
 * in-memory set. Every change is announced (`notifyBookmarksChanged`) so the
 * Notifications plugin's bookmark sync can mirror it for session reminders; the
 * bookmarks themselves never depend on it. When a sync brings in another device's
 * changes, or an account signs out (`BOOKMARKS_REPLACED_EVENT`), the set is read
 * again. Export-safe.
 */
import { useCallback, useEffect, useState } from "react";
import { BOOKMARKS_REPLACED_EVENT, notifyBookmarksChanged, SCHEDULE_BOOKMARKS_PREFIX } from "@/lib/public/bookmark-sync";
import { readStorageString, writeStorageString } from "@/lib/storage";

export function scheduleBookmarksKey(sectionId: string): string {
  return `${SCHEDULE_BOOKMARKS_PREFIX}${sectionId}`;
}

function readBookmarks(key: string): Set<string> {
  try {
    const raw = readStorageString(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

export function useScheduleBookmarks(sectionId: string) {
  const key = scheduleBookmarksKey(sectionId);
  const [bookmarked, setBookmarked] = useState<ReadonlySet<string>>(() => new Set());

  useEffect(() => {
    const stored = readBookmarks(key);
    // Nothing saved (the common case): skip the no-op update so hydration stays
    // a single render. A section's id never changes while it is mounted.
    if (stored.size > 0) setBookmarked(stored);
    const reload = () => {
      setBookmarked(readBookmarks(key));
    };
    window.addEventListener(BOOKMARKS_REPLACED_EVENT, reload);
    return () => {
      window.removeEventListener(BOOKMARKS_REPLACED_EVENT, reload);
    };
  }, [key]);

  const toggle = useCallback(
    (id: string) => {
      setBookmarked((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        // Storage unavailable: keep the in-memory state for this visit.
        writeStorageString(key, JSON.stringify([...next]));
        return next;
      });
      // The sync debounces and then reads storage, so the write above has landed by then.
      notifyBookmarksChanged();
    },
    [key],
  );

  return { bookmarked, toggle };
}
