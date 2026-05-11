import { useState, useEffect, useCallback } from "react";
import { getLatestBackup, clearBackups } from "@/lib/backup";
import type { BackupEntry } from "@/lib/backup";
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

    // Skip if backup sections match current sections exactly
    const currentSectionsJson = JSON.stringify(page.sections ?? []);
    const backupSectionsJson = JSON.stringify(found.sections);
    if (backupSectionsJson === currentSectionsJson) return;

    setBackup(found);
  }, [store, dismissed]);

  const handleRestore = useCallback(() => {
    if (!backup) return;
    const { page, setPage } = store.getState();
    if (!page) return;
    setPage({ ...page, sections: backup.sections });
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
