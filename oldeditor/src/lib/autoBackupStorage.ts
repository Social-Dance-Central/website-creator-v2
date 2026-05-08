/**
 * @file autoBackupStorage.ts
 * @description Utilities for managing section backups in localStorage
 */

import type { Section } from "@/types/page";

export interface BackupEntry {
  id: string;
  pageId: string;
  timestamp: string;
  sectionCount: number;
  sections: Section[];
}

const BACKUP_KEY_PREFIX = "sdc_backup";
const MAX_BACKUPS_PER_PAGE = 5;

/**
 * Generate storage key for a specific backup slot
 */
function getBackupKey(pageId: string, index: number): string {
  return `${BACKUP_KEY_PREFIX}_${pageId}_${index}`;
}

/**
 * Get the index key that tracks the current backup slot
 */
function getIndexKey(pageId: string): string {
  return `${BACKUP_KEY_PREFIX}_index_${pageId}`;
}

/**
 * Get the current backup index (which slot to write to next)
 */
function getCurrentIndex(pageId: string): number {
  try {
    const indexStr = localStorage.getItem(getIndexKey(pageId));
    return indexStr ? parseInt(indexStr, 10) : 0;
  } catch {
    return 0;
  }
}

/**
 * Save a backup to localStorage with rolling slots
 */
export function saveBackup(pageId: string, sections: Section[]): BackupEntry | null {
  try {
    const currentIndex = getCurrentIndex(pageId);
    const nextIndex = (currentIndex + 1) % MAX_BACKUPS_PER_PAGE;
    
    const backup: BackupEntry = {
      id: `backup_${Date.now()}`,
      pageId,
      timestamp: new Date().toISOString(),
      sectionCount: sections.length,
      sections: JSON.parse(JSON.stringify(sections)), // Deep clone
    };
    
    localStorage.setItem(getBackupKey(pageId, nextIndex), JSON.stringify(backup));
    localStorage.setItem(getIndexKey(pageId), String(nextIndex));
    
    return backup;
  } catch (error) {
    console.warn("Failed to save backup to localStorage:", error);
    return null;
  }
}

/**
 * Get the most recent backup for a page
 */
export function getLatestBackup(pageId: string): BackupEntry | null {
  try {
    const currentIndex = getCurrentIndex(pageId);
    
    // Try current index first, then work backwards
    for (let i = 0; i < MAX_BACKUPS_PER_PAGE; i++) {
      const checkIndex = (currentIndex - i + MAX_BACKUPS_PER_PAGE) % MAX_BACKUPS_PER_PAGE;
      const key = getBackupKey(pageId, checkIndex);
      const data = localStorage.getItem(key);
      
      if (data) {
        const backup = JSON.parse(data) as BackupEntry;
        if (backup.pageId === pageId) {
          return backup;
        }
      }
    }
    
    return null;
  } catch (error) {
    console.warn("Failed to get backup from localStorage:", error);
    return null;
  }
}

/**
 * Get all backups for a page, sorted by timestamp (newest first)
 */
export function getAllBackups(pageId: string): BackupEntry[] {
  const backups: BackupEntry[] = [];
  
  try {
    for (let i = 0; i < MAX_BACKUPS_PER_PAGE; i++) {
      const key = getBackupKey(pageId, i);
      const data = localStorage.getItem(key);
      
      if (data) {
        const backup = JSON.parse(data) as BackupEntry;
        if (backup.pageId === pageId) {
          backups.push(backup);
        }
      }
    }
    
    // Sort by timestamp descending (newest first)
    backups.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  } catch (error) {
    console.warn("Failed to get backups from localStorage:", error);
  }
  
  return backups;
}

/**
 * Clear all backups for a page
 */
export function clearBackups(pageId: string): void {
  try {
    for (let i = 0; i < MAX_BACKUPS_PER_PAGE; i++) {
      localStorage.removeItem(getBackupKey(pageId, i));
    }
    localStorage.removeItem(getIndexKey(pageId));
  } catch (error) {
    console.warn("Failed to clear backups from localStorage:", error);
  }
}

/**
 * Get approximate storage usage for backups
 */
export function getBackupStorageUsage(): { used: number; available: boolean } {
  try {
    let totalSize = 0;
    
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(BACKUP_KEY_PREFIX)) {
        const value = localStorage.getItem(key);
        if (value) {
          totalSize += key.length + value.length;
        }
      }
    }
    
    // Convert to KB
    const usedKB = Math.round(totalSize / 1024);
    
    return {
      used: usedKB,
      available: usedKB < 4000, // Warn if approaching 4MB
    };
  } catch {
    return { used: 0, available: true };
  }
}

/**
 * Check if a backup is newer than a given timestamp
 */
export function isBackupNewer(backup: BackupEntry, compareTime: string | null): boolean {
  if (!compareTime) return true;
  
  try {
    const backupTime = new Date(backup.timestamp).getTime();
    const dbTime = new Date(compareTime).getTime();
    return backupTime > dbTime;
  } catch /* v8 ignore next -- unreachable: new Date() and .getTime() never throw */ {
    return false;
  }
}
