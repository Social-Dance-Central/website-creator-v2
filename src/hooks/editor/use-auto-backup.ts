import { useState, useEffect, useRef, useCallback } from "react";
import { saveBackup, getLatestBackup } from "@/lib/backup";
import type { BackupEntry } from "@/lib/backup";
import type { EditorStoreApi } from "@/store/editor-store";

const DEFAULT_DEBOUNCE_MS = 2000;

export interface UseAutoBackupResult {
  lastBackupTime: Date | null;
  isBackingUp: boolean;
  triggerBackup: () => void;
}

export function useAutoBackup(
  store: EditorStoreApi,
  debounceMs = DEFAULT_DEBOUNCE_MS,
): UseAutoBackupResult {
  const [lastBackupTime, setLastBackupTime] = useState<Date | null>(null);
  const [isBackingUp, setIsBackingUp] = useState(false);

  const debounceTimerRef = useRef<number | null>(null);
  const previousPageRef = useRef<string>("");
  const currentPageIdRef = useRef<string | null>(null);

  // Load existing backup timestamp on mount
  useEffect(() => {
    const { page } = store.getState();
    if (!page?.id) return;
    const existing = getLatestBackup(page.id);
    if (existing) {
      setLastBackupTime(new Date(existing.timestamp));
    }
  }, [store]);

  // Watch sections and debounce backup
  useEffect(() => {
    // The editor can mount with a loaded page, including after an error retry.
    // Establish its baseline now so the first subsequent edit is backed up.
    const initialPage = store.getState().page;
    currentPageIdRef.current = initialPage?.id ?? null;
    previousPageRef.current = initialPage ? JSON.stringify(initialPage) : "";
    const unsubscribe = store.subscribe((state) => {
      const pageId = state.page?.id;
      const page = state.page;

      if (!pageId || !page) {
        setIsBackingUp(false);
        return;
      }

      // Back up the WHOLE page (palette/hero/SEO/styles + sections), so changes
      // to any of them survive a tab close — not just section edits.
      const pageJson = JSON.stringify(page);

      // A newly loaded (or switched) page establishes the baseline. Loading a
      // page is not an edit, so don't write a backup for it — otherwise every
      // page open would create a backup newer than the saved version and the
      // recovery dialog would appear with zero real changes.
      if (pageId !== currentPageIdRef.current) {
        currentPageIdRef.current = pageId;
        previousPageRef.current = pageJson;
        setIsBackingUp(false);
        return;
      }

      if (pageJson === previousPageRef.current) {
        setIsBackingUp(false);
        return;
      }

      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }

      setIsBackingUp(true);

      debounceTimerRef.current = window.setTimeout(() => {
        const backup: BackupEntry | null = saveBackup(pageId, page);
        if (backup) {
          setLastBackupTime(new Date(backup.timestamp));
          previousPageRef.current = pageJson;
        }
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
    const { page } = store.getState();
    if (!page?.id) return;

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const backup = saveBackup(page.id, page);
    if (backup) {
      setLastBackupTime(new Date(backup.timestamp));
      previousPageRef.current = JSON.stringify(page);
    }
    setIsBackingUp(false);
  }, [store]);

  return { lastBackupTime, isBackingUp, triggerBackup };
}
