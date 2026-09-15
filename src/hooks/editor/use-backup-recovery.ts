import { useState, useEffect, useCallback, useRef } from "react";
import { useStore } from "zustand";
import { getLatestBackup, clearBackups, isBackupNewer } from "@/lib/backup";
import type { BackupEntry } from "@/lib/backup";
import type { Page } from "@/types";
import type { EditorStoreApi } from "@/store/editor-store";
import { isCollabEditor } from "@/store/editor-store.shared";

export interface BackupRecoveryOptions {
  /** The surviving editor boundary already resolved startup recovery. */
  skipRecovery?: boolean;
  /** No recovery candidate exists, or the user restored/discarded it. */
  onResolved?: () => void;
}

export interface UseBackupRecoveryResult {
  showRecovery: boolean;
  backup: BackupEntry | null;
  handleRestore: () => void;
  handleDiscard: () => void;
}

export function useBackupRecovery(
  store: EditorStoreApi,
  { skipRecovery = false, onResolved }: BackupRecoveryOptions = {},
): UseBackupRecoveryResult {
  const pageId = useStore(store, (state) => state.page?.id);
  const [backup, setBackup] = useState<BackupEntry | null>(null);
  const checkedPageRef = useRef<string | null>(null);

  useEffect(() => {
    if (!pageId) {
      checkedPageRef.current = null;
      setBackup(null);
      return;
    }
    // COLLAB MODE (C4c): the server persists continuously, so the local backup /
    // startup-recovery flow is obsolete — never offer a candidate, and mark
    // startup recovery resolved so the shell doesn't preserve a stale backup.
    if (isCollabEditor(store)) {
      onResolved?.();
      return;
    }
    if (skipRecovery || checkedPageRef.current === pageId) return;
    checkedPageRef.current = pageId;
    const { page } = store.getState();
    if (!page) return;
    const found = getLatestBackup(pageId);
    // Preserve the live editor's recovery rule: every newer differing backup
    // is eligible, including edits less than 30 seconds after the saved page.
    if (!found || !isBackupNewer(found, page.updated_at ?? null)) {
      setBackup(null);
      onResolved?.();
      return;
    }

    // Skip if the backup content matches the saved version. Full backups compare
    // the whole page (palette/hero/SEO + sections); normalized legacy backups
    // carry only sections (no id), so compare just those.
    const isLegacy = (found.page as Partial<Page>).id === undefined;
    const matchesSaved = isLegacy
      ? JSON.stringify(found.page.sections ?? []) === JSON.stringify(page.sections ?? [])
      : JSON.stringify(found.page) === JSON.stringify(page);
    if (matchesSaved) {
      setBackup(null);
      onResolved?.();
      return;
    }

    setBackup(found);
  }, [store, pageId, skipRecovery, onResolved]);

  const handleRestore = useCallback(() => {
    if (!backup || skipRecovery) return;
    const { page, replacePage } = store.getState();
    if (!page || page.id !== backup.pageId) return;
    // Merge the snapshot onto the current page: a full backup restores
    // palette/hero/SEO + sections; a normalized legacy backup restores sections.
    // Keep the freshly-loaded row's optimistic-concurrency identity (version/
    // updated_at) — the backup can carry a stale version captured before a
    // later save bumped the DB row, and spreading that stale value here would
    // make every subsequent save fail with a version-conflict error forever.
    // Use replacePage, NOT setPage: setPage resets `persistedPage` — the save
    // RPC's deletion baseline (`p_deletions` diffs persistedPage against the
    // live page). If the restored backup dropped sections or page nodes the DB
    // still has, resetting persistedPage to this snapshot would make that diff
    // compute empty, so the next save never tombstones them and the "deleted"
    // content silently resurrects on reload. replacePage swaps `page` and
    // marks the store dirty without touching persistedPage.
    replacePage({ ...page, ...backup.page, version: page.version, updated_at: page.updated_at });
    setBackup(null);
    onResolved?.();
  }, [backup, store, skipRecovery, onResolved]);

  const handleDiscard = useCallback(() => {
    const { page } = store.getState();
    if (!backup || skipRecovery || page?.id !== backup.pageId) return;
    clearBackups(backup.pageId);
    setBackup(null);
    onResolved?.();
  }, [backup, store, skipRecovery, onResolved]);

  const candidate = !skipRecovery && backup?.pageId === pageId ? backup : null;
  return {
    showRecovery: candidate !== null,
    backup: candidate,
    handleRestore,
    handleDiscard,
  };
}
