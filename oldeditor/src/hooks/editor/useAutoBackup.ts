/**
 * @file useAutoBackup.ts
 * @description Custom hook for automatic background backup of sections to localStorage
 */

import { useState, useEffect, useRef, useCallback } from "react";
import { saveBackup, getLatestBackup, type BackupEntry } from "@/lib/autoBackupStorage";
import type { Section } from "@/types/page";

export interface AutoBackupState {
  lastBackupTime: Date | null;
  isBackingUp: boolean;
  latestBackup: BackupEntry | null;
  triggerBackup: () => void;
}

interface UseAutoBackupOptions {
  debounceMs?: number;
  enabled?: boolean;
}

const DEFAULT_DEBOUNCE_MS = 2000; // 2 seconds

export function useAutoBackup(
  sections: Section[] | undefined,
  pageId: string | undefined,
  options: UseAutoBackupOptions = {}
): AutoBackupState {
  const { debounceMs = DEFAULT_DEBOUNCE_MS, enabled = true } = options;
  
  const [lastBackupTime, setLastBackupTime] = useState<Date | null>(null);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [latestBackup, setLatestBackup] = useState<BackupEntry | null>(null);
  
  const debounceTimerRef = useRef<number | null>(null);
  const previousSectionsRef = useRef<string>("");

  // Load existing backup on mount
  useEffect(() => {
    if (pageId) {
      const existing = getLatestBackup(pageId);
      if (existing) {
        setLatestBackup(existing);
        setLastBackupTime(new Date(existing.timestamp));
      }
    }
  }, [pageId]);

  // Debounced save effect
  useEffect(() => {
    if (!enabled || !pageId || !sections) return;

    const sectionsJson = JSON.stringify(sections);
    
    // Skip if sections haven't actually changed
    if (sectionsJson === previousSectionsRef.current) {
      setIsBackingUp(false);
      return;
    }

    // Clear any pending timer
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
    }

    // Set indicator that backup is pending
    setIsBackingUp(true);

    // Schedule backup
    debounceTimerRef.current = window.setTimeout(() => {
      const backup = saveBackup(pageId, sections);
      
      if (backup) {
        setLatestBackup(backup);
        setLastBackupTime(new Date(backup.timestamp));
        previousSectionsRef.current = sectionsJson;
      }
      
      setIsBackingUp(false);
    }, debounceMs);

    return () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, [sections, pageId, debounceMs, enabled]);

  const triggerBackup = useCallback(() => {
    if (!pageId || !sections) return;
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const backup = saveBackup(pageId, sections);
    if (backup) {
      setLatestBackup(backup);
      setLastBackupTime(new Date(backup.timestamp));
      previousSectionsRef.current = JSON.stringify(sections);
    }
    setIsBackingUp(false);
  }, [pageId, sections]);

  return {
    lastBackupTime,
    isBackingUp,
    latestBackup,
    triggerBackup,
  };
}

/**
 * Hook to check for recoverable backup on page load
 */
export function useBackupRecovery(
  pageId: string | undefined,
  pageUpdatedAt: string | null,
  currentSections?: Section[]
): {
  hasRecoverableBackup: boolean;
  recoverableBackup: BackupEntry | null;
  dismissRecovery: () => void;
} {
  const [recoverableBackup, setRecoverableBackup] = useState<BackupEntry | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!pageId || dismissed) return;

    const backup = getLatestBackup(pageId);
    
    if (backup) {
      // Check if backup is newer than database version
      const backupTime = new Date(backup.timestamp).getTime();
      const dbTime = pageUpdatedAt ? new Date(pageUpdatedAt).getTime() : 0;
      
      // Only show recovery if backup is significantly newer (30s buffer)
      // and sections actually differ
      if (backupTime > dbTime + 30000) {
        if (currentSections && JSON.stringify(backup.sections) === JSON.stringify(currentSections)) {
          return;
        }
        setRecoverableBackup(backup);
      }
    }
  }, [pageId, pageUpdatedAt, dismissed, currentSections]);

  const dismissRecovery = useCallback(() => {
    setDismissed(true);
    setRecoverableBackup(null);
  }, []);

  return {
    hasRecoverableBackup: !!recoverableBackup && !dismissed,
    recoverableBackup,
    dismissRecovery,
  };
}
