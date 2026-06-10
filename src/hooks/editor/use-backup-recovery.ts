import { useState, useEffect, useCallback } from "react";
import { getLatestBackup, clearBackups } from "@/lib/backup";
import type { BackupEntry } from "@/lib/backup";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store/editor-store";

const BACKUP_BUFFER_MS = 30_000;

export interface UseBackupRecoveryResult {
  showRecovery: boolean;
  backup: BackupEntry | null;
  handleRestore: () => void;
  handleDiscard: () => void;
}

export function useBackupRecovery(store: EditorStoreApi): UseBackupRecoveryResult {
  const [backup, setBackup] = useState<BackupEntry | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const { page } = store.getState();
    if (!page?.id || dismissed) return;

    const found = getLatestBackup(page.id);
    if (!found) return;

    const backupTime = new Date(found.timestamp).getTime();
    const dbTime = page.updated_at ? new Date(page.updated_at).getTime() : 0;

    if (backupTime <= dbTime + BACKUP_BUFFER_MS) return;

    // Skip if the backup content matches the saved version. Full backups compare
    // the whole page (palette/hero/SEO + sections); normalized legacy backups
    // carry only sections (no id), so compare just those.
    const isLegacy = (found.page as Partial<Page>).id === undefined;
    const matchesSaved = isLegacy
      ? JSON.stringify(found.page.sections ?? []) === JSON.stringify(page.sections ?? [])
      : JSON.stringify(found.page) === JSON.stringify(page);
    if (matchesSaved) return;

    setBackup(found);
  }, [store, dismissed]);

  const handleRestore = useCallback(() => {
    if (!backup) return;
    const { page, setPage } = store.getState();
    if (!page) return;
    // Merge the snapshot onto the current page: a full backup restores
    // palette/hero/SEO + sections; a normalized legacy backup restores sections.
    setPage({ ...page, ...backup.page });
    setDismissed(true);
    setBackup(null);
  }, [backup, store]);

  const handleDiscard = useCallback(() => {
    const { page } = store.getState();
    if (page?.id) {
      clearBackups(page.id);
    }
    setDismissed(true);
    setBackup(null);
  }, [store]);

  return {
    showRecovery: backup !== null && !dismissed,
    backup,
    handleRestore,
    handleDiscard,
  };
}
