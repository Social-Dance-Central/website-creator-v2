/**
 * @file use-auto-backup.ts
 * @description Debounced localStorage auto-backup of the whole edited page, so
 * unsaved work survives a tab close. Subscribes to the editor store, skips page
 * loads/switches (they establish a baseline, they are not edits) and writes at
 * most one backup per `BACKUP_DEBOUNCE_MS` window. Paired with
 * `use-backup-recovery`, which offers the newest backup back on the next mount.
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { saveBackup, getLatestBackup } from "@/lib/backup";
import type { BackupEntry } from "@/lib/backup";
import type { EditorStoreApi } from "@/store/editor-store";
import { isCollabEditor } from "@/store/editor-store.shared";
import type { Page } from "@/types";
import { BACKUP_DEBOUNCE_MS } from "@/constants/limits";

export interface UseAutoBackupResult {
  lastBackupTime: Date | null;
  isBackingUp: boolean;
  triggerBackup: () => void;
}

export function useAutoBackup(
  store: EditorStoreApi,
  debounceMs = BACKUP_DEBOUNCE_MS,
): UseAutoBackupResult {
  const [lastBackupTime, setLastBackupTime] = useState<Date | null>(null);
  const [isBackingUp, setIsBackingUp] = useState(false);

  const debounceTimerRef = useRef<number | null>(null);
  // The last page we backed up (or the load baseline), held by REFERENCE.
  // Immer gives every edit a fresh page object, so identity is an exact
  // "did anything change?" test — and it keeps the hot subscription free of
  // serialization. The page is stringified only inside the debounced write.
  const previousPageRef = useRef<Page | null>(null);
  // The `page` identity last SEEN by the subscription, independent of
  // `previousPageRef` (the backup baseline). A status-only store write
  // (markDirty/markSaving) leaves `state.page`'s reference unchanged, so
  // comparing against this ref — not the baseline, which only advances once a
  // debounced write actually lands — lets us skip re-arming the debounce for
  // those writes instead of pushing the backup back indefinitely.
  const lastSeenPageRef = useRef<Page | null>(null);
  const currentPageIdRef = useRef<string | null>(null);

  // Load existing backup timestamp on mount
  useEffect(() => {
    // COLLAB MODE (C4c): the server persists continuously, so the obsolete local
    // backup is never written or read here.
    if (isCollabEditor(store)) return;
    const { page } = store.getState();
    if (!page?.id) return;
    const existing = getLatestBackup(page.id);
    if (existing) {
      setLastBackupTime(new Date(existing.timestamp));
    }
  }, [store]);

  // Watch sections and debounce backup
  useEffect(() => {
    // COLLAB MODE (C4c): no local backup — the server owns persistence. Don't
    // subscribe, so no backup is ever written.
    if (isCollabEditor(store)) return;
    // The editor can mount with a loaded page, including after an error retry.
    // Establish its baseline now so the first subsequent edit is backed up.
    const initialPage = store.getState().page;
    currentPageIdRef.current = initialPage?.id ?? null;
    previousPageRef.current = initialPage;
    lastSeenPageRef.current = initialPage;
    const unsubscribe = store.subscribe((state) => {
      const pageId = state.page?.id;
      const page = state.page;

      if (!pageId || !page) {
        setIsBackingUp(false);
        return;
      }

      // A newly loaded (or switched) page establishes the baseline. Loading a
      // page is not an edit, so don't write a backup for it — otherwise every
      // page open would create a backup newer than the saved version and the
      // recovery dialog would appear with zero real changes.
      if (pageId !== currentPageIdRef.current) {
        currentPageIdRef.current = pageId;
        previousPageRef.current = page;
        lastSeenPageRef.current = page;
        setIsBackingUp(false);
        return;
      }

      // Nothing about the page changed since we last looked (a status-only
      // write, e.g. markDirty/markSaving) — bail out WITHOUT touching the
      // debounce timer, so it isn't cleared-and-rescheduled by writes that
      // carry no new content to back up.
      if (page === lastSeenPageRef.current) {
        return;
      }
      lastSeenPageRef.current = page;

      if (page === previousPageRef.current) {
        setIsBackingUp(false);
        return;
      }

      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }

      setIsBackingUp(true);

      // Back up the WHOLE page (palette/hero/SEO/styles + sections), so changes
      // to any of them survive a tab close — not just section edits. The
      // serialization happens here, once per debounce window, not per keystroke.
      debounceTimerRef.current = window.setTimeout(() => {
        const backup: BackupEntry | null = saveBackup(pageId, page);
        if (backup) {
          setLastBackupTime(new Date(backup.timestamp));
        }
        // Advance the baseline even when the write FAILED (e.g. localStorage
        // quota exceeded). Otherwise every later edit re-attempts the same
        // failing setItem, re-logs, and re-toggles isBackingUp — a per-edit
        // re-render storm that has contributed to editor crashes. A genuine new
        // edit still produces a fresh page object and gets its own attempt.
        previousPageRef.current = page;
        setIsBackingUp(false);
        debounceTimerRef.current = null;
      }, debounceMs);
    });

    return () => {
      unsubscribe();
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, [store, debounceMs]);

  const triggerBackup = useCallback(() => {
    // COLLAB MODE (C4c): the local backup is retired — a manual flush is a no-op.
    if (isCollabEditor(store)) return;
    const { page } = store.getState();
    if (!page?.id) return;

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const backup = saveBackup(page.id, page);
    if (backup) {
      setLastBackupTime(new Date(backup.timestamp));
      previousPageRef.current = page;
      lastSeenPageRef.current = page;
    }
    setIsBackingUp(false);
  }, [store]);

  return { lastBackupTime, isBackingUp, triggerBackup };
}
