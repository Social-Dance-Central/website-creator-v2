import type { Page, Section } from "@/types";
import { logger } from "@/lib/logger";
import { MAX_BACKUPS_PER_PAGE } from "@/constants/limits";
import { readStorageString, removeStorageItem, writeStorageString } from "@/lib/storage";

export interface BackupEntry {
  id: string;
  pageId: string;
  timestamp: string;
  sectionCount: number;
  /**
   * Full page snapshot (palette, hero, SEO, styles AND sections). Backing up the
   * whole page means palette/hero/SEO edits survive a tab close, not just section
   * edits.
   */
  page: Page;
}

/**
 * The raw shape read back from localStorage. Pre-migration backups only stored
 * `sections` (no full `page`); current backups store `page`. `normalizeBackup`
 * collapses both into a guaranteed `page`.
 */
type StoredBackup = Omit<BackupEntry, "page"> & {
  page?: Page;
  /** Legacy section-only field (pre-migration backups). */
  sections?: Section[];
};

/**
 * Older backups only stored `sections` (no full `page`). Normalize them on read
 * so every BackupEntry exposes a `page` — restore then merges it onto the
 * current page, recovering just the sections as before.
 */
function normalizeBackup(raw: StoredBackup): BackupEntry {
  if (raw.page) return { ...raw, page: raw.page };
  return { ...raw, page: { sections: raw.sections ?? [] } as Page };
}

const BACKUP_KEY_PREFIX = "sdc_backup";

function getBackupKey(pageId: string, index: number): string {
  return `${BACKUP_KEY_PREFIX}_${pageId}_${String(index)}`;
}

function getIndexKey(pageId: string): string {
  return `${BACKUP_KEY_PREFIX}_index_${pageId}`;
}

function getCurrentIndex(pageId: string): number {
  const indexStr = readStorageString(getIndexKey(pageId));
  return indexStr ? parseInt(indexStr, 10) : 0;
}

export function saveBackup(pageId: string, page: Page): BackupEntry | null {
  try {
    const currentIndex = getCurrentIndex(pageId);
    const nextIndex = (currentIndex + 1) % MAX_BACKUPS_PER_PAGE;

    // Strip the optimistic-concurrency identity before persisting: the live
    // store's page.version/updated_at can lag behind the DB row (markSaved
    // only updates persistedPage, not the live page), so a backup must never
    // carry a value that could later be spread over a freshly-loaded page and
    // make every subsequent save fail with a stale-version conflict.
    const clonedPage = structuredClone(page);
    delete clonedPage.version;
    delete clonedPage.updated_at;

    const backup: BackupEntry = {
      id: `backup_${String(Date.now())}`,
      pageId,
      timestamp: new Date().toISOString(),
      sectionCount: page.sections?.length ?? 0,
      page: clonedPage,
    };

    const stored =
      writeStorageString(getBackupKey(pageId, nextIndex), JSON.stringify(backup))
      && writeStorageString(getIndexKey(pageId), String(nextIndex));
    if (!stored) {
      logger.warn("Failed to save backup", { error: "storage unavailable or full" });
      return null;
    }

    return backup;
  } catch (error) {
    logger.warn("Failed to save backup", { error: error instanceof Error ? error.message : "unknown" });
    return null;
  }
}

export function getLatestBackup(pageId: string): BackupEntry | null {
  try {
    const currentIndex = getCurrentIndex(pageId);

    for (let i = 0; i < MAX_BACKUPS_PER_PAGE; i++) {
      const checkIndex = (currentIndex - i + MAX_BACKUPS_PER_PAGE) % MAX_BACKUPS_PER_PAGE;
      const data = readStorageString(getBackupKey(pageId, checkIndex));

      if (data) {
        const backup = JSON.parse(data) as StoredBackup;
        if (backup.pageId === pageId) return normalizeBackup(backup);
      }
    }

    return null;
  } catch (error) {
    logger.warn("Failed to get backup", { error: error instanceof Error ? error.message : "unknown" });
    return null;
  }
}

export function getAllBackups(pageId: string): BackupEntry[] {
  const backups: BackupEntry[] = [];

  try {
    for (let i = 0; i < MAX_BACKUPS_PER_PAGE; i++) {
      const data = readStorageString(getBackupKey(pageId, i));
      if (data) {
        const backup = JSON.parse(data) as StoredBackup;
        if (backup.pageId === pageId) backups.push(normalizeBackup(backup));
      }
    }
    backups.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  } catch (error) {
    logger.warn("Failed to get backups", { error: error instanceof Error ? error.message : "unknown" });
  }

  return backups;
}

export function clearBackups(pageId: string): void {
  // Best effort: removeStorageItem swallows storage errors.
  for (let i = 0; i < MAX_BACKUPS_PER_PAGE; i++) {
    removeStorageItem(getBackupKey(pageId, i));
  }
  removeStorageItem(getIndexKey(pageId));
}

export function isBackupNewer(backup: BackupEntry, compareTime: string | null): boolean {
  if (!compareTime) return true;
  const backupTime = new Date(backup.timestamp).getTime();
  const dbTime = new Date(compareTime).getTime();
  return backupTime > dbTime;
}
