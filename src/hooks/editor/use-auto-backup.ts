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
  const previousSectionsRef = useRef<string>("");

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
    const unsubscribe = store.subscribe((state) => {
      const pageId = state.page?.id;
      const sections = state.page?.sections;

      if (!pageId || !sections) {
        setIsBackingUp(false);
        return;
      }

      const sectionsJson = JSON.stringify(sections);

      if (sectionsJson === previousSectionsRef.current) {
        setIsBackingUp(false);
        return;
      }

      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }

      setIsBackingUp(true);

      debounceTimerRef.current = window.setTimeout(() => {
        const backup: BackupEntry | null = saveBackup(pageId, sections);
        if (backup) {
          setLastBackupTime(new Date(backup.timestamp));
          previousSectionsRef.current = sectionsJson;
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
    if (!page?.id || !page.sections) return;

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }

    const backup = saveBackup(page.id, page.sections);
    if (backup) {
      setLastBackupTime(new Date(backup.timestamp));
      previousSectionsRef.current = JSON.stringify(page.sections);
    }
    setIsBackingUp(false);
  }, [store]);

  return { lastBackupTime, isBackingUp, triggerBackup };
}
