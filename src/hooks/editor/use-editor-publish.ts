import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useExport } from "@/hooks/editor/use-export";
import { getSupabaseClient } from "@/lib/supabase/client";
import { awaitWithSignal } from "@/lib/operation-timeout";
import {
  flushPageGithubRepository,
  getPageGithubRepository,
} from "@/lib/supabase/queries";
import { resolveCollabHttpUrl } from "@/lib/editor/yjs/collab-url";
import { YJS_EDITOR_ENABLED } from "@/lib/editor/yjs/flag";
import type { EditorStoreApi } from "@/store/editor-store";
import { getCollabStore, type CollabState } from "@/store/editor-store.shared";
import { useAuthStore } from "@/store/auth-store";

const COLLAB_PUBLISH_TIMEOUT_MS = 15_000;

/** Verify every live collaboration predicate required at an export boundary. */
function isCollabPublishReady(state: CollabState, authorityEpoch: number): boolean {
  return state.status === "synced"
    && state.synced
    && state.connection === "connected"
    && state.pendingChanges === 0
    && state.saveHealth === "ok"
    && state.authorityEpoch === authorityEpoch;
}

/**
 * C4b publish barrier (flag-ON): force the collab SERVER to flush the live
 * authoritative Y.Doc and project it → normalized rows BEFORE export reads them.
 * POSTs to the same-host `/api/flush` endpoint with the Supabase access token +
 * page id. Returns `true` only when the projection committed (HTTP 2xx). Any
 * missing token, network error, or non-2xx (auth/abort/projection-failure) ⇒
 * `false`, so the caller ABORTS publish and never exports stale/partial data.
 */
async function flushCollabProjection(
  pageId: string,
  authorityEpoch: number,
  signal: AbortSignal,
): Promise<boolean> {
  try {
    const { data } = await awaitWithSignal(
      getSupabaseClient().auth.getSession(),
      signal,
      "Collaboration authentication timed out",
    );
    const token = data.session?.access_token;
    if (!token) return false;
    // Path mirrors server/collab `FLUSH_PATH`; the client can't import server code.
    const params = new URLSearchParams({
      pageId,
      authorityEpoch: String(authorityEpoch),
    });
    const res = await fetch(`${resolveCollabHttpUrl()}/api/flush?${params.toString()}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Phase 2 Rollback ("discard unsaved changes"): POST the Supabase token + page id
 * to the collab `/api/rollback` endpoint. The server deactivates the live
 * authority (epoch bump), which evicts every connected client; the store's Phase 0
 * re-session then reconnects and re-hydrates the doc from the last saved draft.
 * Returns `true` only on a 2xx. Any missing token, network error, or non-2xx
 * (auth/epoch/deactivate failure) ⇒ `false`, so the caller surfaces an error and
 * does NOT assume the doc was reset.
 */
async function rollbackCollabDraft(
  pageId: string,
  authorityEpoch: number,
  signal: AbortSignal,
): Promise<boolean> {
  try {
    const { data } = await awaitWithSignal(
      getSupabaseClient().auth.getSession(),
      signal,
      "Collaboration authentication timed out",
    );
    const token = data.session?.access_token;
    if (!token) return false;
    // Path mirrors server/collab `ROLLBACK_PATH`; the client can't import server code.
    const params = new URLSearchParams({
      pageId,
      authorityEpoch: String(authorityEpoch),
    });
    const res = await fetch(`${resolveCollabHttpUrl()}/api/rollback?${params.toString()}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Phase 3 Restore ("restore to a published version"): POST the Supabase token +
 * page id + snapshot id to the collab `/api/restore` endpoint. The server
 * auto-snapshots the current draft, overwrites `pages_v2` from the chosen
 * snapshot, then deactivates the live authority (epoch bump) — which evicts every
 * connected client; the store's Phase 0 re-session reconnects and re-hydrates the
 * doc from the restored draft. Returns `true` only on a 2xx. Any missing token,
 * network error, or non-2xx ⇒ `false`, so the caller surfaces an error and does
 * NOT assume the page was restored.
 */
async function restoreCollabSnapshot(
  pageId: string,
  authorityEpoch: number,
  snapshotId: string,
  signal: AbortSignal,
): Promise<boolean> {
  try {
    const { data } = await awaitWithSignal(
      getSupabaseClient().auth.getSession(),
      signal,
      "Collaboration authentication timed out",
    );
    const token = data.session?.access_token;
    if (!token) return false;
    // Path mirrors server/collab `RESTORE_PATH`; the client can't import server code.
    const params = new URLSearchParams({
      pageId,
      authorityEpoch: String(authorityEpoch),
      snapshotId,
    });
    const res = await fetch(`${resolveCollabHttpUrl()}/api/restore?${params.toString()}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Save the current document before exporting, and surface the export outcome. */
export function useEditorPublish(store: EditorStoreApi, savePage: () => Promise<boolean>) {
  const { startExport, isExporting, status, result, isMonitoringPaused, error: exportError, checkAgain } = useExport();
  const [isSavingForPublish, setIsSavingForPublish] = useState(false);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isRollingBack, setIsRollingBack] = useState(false);
  const [isRestoring, setIsRestoring] = useState(false);
  const publishingRef = useRef(false);
  const savingDraftRef = useRef(false);
  const rollingBackRef = useRef(false);
  const restoringRef = useRef(false);
  // Present ONLY on the flag-ON Y.Doc store; `null` keeps the flag-off path
  // (save → export) byte-identical.
  const collab = YJS_EDITOR_ENABLED ? getCollabStore(store) : null;

  // Phase 1 explicit Save (collab mode): force the server to project the live
  // Y.Doc → pages_v2 via the SAME /api/flush endpoint publish uses. The server's
  // `draft-dirty:false` broadcast then clears the Save button. Gated on full sync
  // for the same reason publish is — a flush projects the server's in-memory doc,
  // which must already carry every local edit.
  const handleCollabSave = useCallback(async () => {
    if (!collab) return;
    const page = store.getState().page;
    if (!page?.id || savingDraftRef.current) return;
    const c = collab.getState();
    if (c.authorityEpoch === null || !isCollabPublishReady(c, c.authorityEpoch)) {
      toast.error("Still syncing — try again in a moment");
      return;
    }
    const authorityEpoch = c.authorityEpoch;
    savingDraftRef.current = true;
    setIsSavingDraft(true);
    try {
      const signal = AbortSignal.timeout(COLLAB_PUBLISH_TIMEOUT_MS);
      if (await flushCollabProjection(page.id, authorityEpoch, signal)) {
        toast.success("Saved");
      } else {
        toast.error("Couldn't save your changes", {
          description: "Please try again in a moment.",
        });
      }
    } finally {
      savingDraftRef.current = false;
      setIsSavingDraft(false);
    }
  }, [store, collab]);

  // Phase 2 explicit Rollback (collab mode): discard the shared Y.Doc's unsaved
  // edits back to the last saved draft (pages_v2) via /api/rollback. The server
  // deactivates the authority; the store's Phase 0 re-session reconnects and
  // rebuilds the doc from pages_v2 automatically — no manual reload here. Gated on
  // a live, synced connection (same predicates as Save) so the action is only
  // offered when the client's view of the shared doc is current.
  const handleCollabRollback = useCallback(async () => {
    if (!collab) return;
    const page = store.getState().page;
    if (!page?.id || rollingBackRef.current) return;
    const c = collab.getState();
    if (c.authorityEpoch === null || !isCollabPublishReady(c, c.authorityEpoch)) {
      toast.error("Still syncing — try again in a moment");
      return;
    }
    const authorityEpoch = c.authorityEpoch;
    rollingBackRef.current = true;
    setIsRollingBack(true);
    try {
      const signal = AbortSignal.timeout(COLLAB_PUBLISH_TIMEOUT_MS);
      if (await rollbackCollabDraft(page.id, authorityEpoch, signal)) {
        // The re-session (Phase 0) handles reconnect + doc rebuild from the last
        // saved draft; nothing to reload here.
        toast.success("Unsaved changes discarded");
      } else {
        toast.error("Couldn't discard your changes", {
          description: "Please try again in a moment.",
        });
      }
    } finally {
      rollingBackRef.current = false;
      setIsRollingBack(false);
    }
  }, [store, collab]);

  // Phase 3 explicit Restore (collab mode): restore the page to a past published
  // version via /api/restore. The server auto-snapshots the current draft first
  // (so restore is reversible), overwrites pages_v2 from the chosen snapshot, then
  // deactivates the authority; the store's Phase 0 re-session reconnects and
  // rebuilds the doc from the restored draft automatically. Gated on a live,
  // synced connection (same predicates as Save/Rollback). Returns true on success
  // so the caller (version-history UI) can refresh its list.
  const handleCollabRestore = useCallback(async (snapshotId: string): Promise<boolean> => {
    if (!collab) return false;
    const page = store.getState().page;
    if (!page?.id || restoringRef.current) return false;
    const c = collab.getState();
    if (c.authorityEpoch === null || !isCollabPublishReady(c, c.authorityEpoch)) {
      toast.error("Still syncing — try again in a moment");
      return false;
    }
    const authorityEpoch = c.authorityEpoch;
    restoringRef.current = true;
    setIsRestoring(true);
    try {
      const signal = AbortSignal.timeout(COLLAB_PUBLISH_TIMEOUT_MS);
      if (await restoreCollabSnapshot(page.id, authorityEpoch, snapshotId, signal)) {
        // The re-session (Phase 0) handles reconnect + doc rebuild from the
        // restored draft; nothing to reload here.
        toast.success("Restored to the selected version");
        return true;
      }
      toast.error("Couldn't restore that version", {
        description: "Please try again in a moment.",
      });
      return false;
    } finally {
      restoringRef.current = false;
      setIsRestoring(false);
    }
  }, [store, collab]);

  const handlePublish = useCallback(async () => {
    const page = store.getState().page;
    if (!page?.id || publishingRef.current || isExporting) return;
    publishingRef.current = true;
    setIsSavingForPublish(true);
    try {
      if (collab) {
        const signal = AbortSignal.timeout(COLLAB_PUBLISH_TIMEOUT_MS);
        // C4b barrier: (1) block until fully synced, (2) force-flush+project on
        // the server, (3) export only after the projection commits.
        //
        // "Fully synced" means more than the one-shot `status === "synced"`
        // (which is sticky after the first sync): the socket must be CONNECTED
        // and there must be NO unacknowledged local edits. Otherwise the server
        // flush would project its OWN in-memory doc, which lacks the client's
        // un-transmitted edits → a stale/partial export while offline.
        const c = collab.getState();
        if (c.authorityEpoch === null || !isCollabPublishReady(c, c.authorityEpoch)) {
          toast.error("Still syncing — try again in a moment");
          return;
        }
        const authorityEpoch = c.authorityEpoch;
        const stillPublishingSameSnapshot = (): boolean => (
          store.getState().page?.id === page.id
          && isCollabPublishReady(collab.getState(), authorityEpoch)
        );
        let targetRepo: string | undefined;
        try {
          const userId = useAuthStore.getState().user?.id;
          if (!userId) throw new Error("Not authenticated");
          await flushPageGithubRepository(userId, page.id, signal);
          targetRepo = (await getPageGithubRepository(userId, page.id, signal)).trim() || undefined;
        } catch (error) {
          toast.error("Couldn't save the repository setting", {
            description: error instanceof Error ? error.message : "Please try again.",
          });
          return;
        }
        // Repository RPCs are asynchronous. Remote collaboration updates may
        // legitimately re-materialize the Page object while this runs, so gate
        // on page identity + the live sync predicates instead of object identity.
        if (!stillPublishingSameSnapshot()) {
          toast.error("Still syncing — try again in a moment");
          return;
        }
        if (!await flushCollabProjection(page.id, authorityEpoch, signal)) {
          toast.error("Couldn't sync before publishing");
          return;
        }
        // A local/remote edit or reconnect can race the flush itself. Export
        // only if this page and authority generation are still fully synced.
        if (!stillPublishingSameSnapshot()) {
          toast.error("Still syncing — try again in a moment");
          return;
        }
        // Current servers resolve and revalidate the protected target themselves.
        // Forward the separately server-read value as a compatibility hint for
        // the previous server version during a rolling deployment.
        await startExport(page.id, targetRepo);
        return;
      }

      // FLAG-OFF path (unchanged): the worker reads persisted content. A save
      // superseded by newer edits returns false, so publishing cannot silently
      // omit those edits.
      if (!await savePage() || store.getState().page !== page) {
        toast.error("Publish failed", {
          description: "Couldn't save your latest changes. Please try again.",
        });
        return;
      }
      await startExport(page.id, page.github_repo_name?.trim() || undefined);
    } catch {
      toast.error("Publish failed", {
        description: "Something went wrong while publishing. Please try again.",
      });
    } finally {
      publishingRef.current = false;
      setIsSavingForPublish(false);
    }
  }, [store, savePage, startExport, isExporting, collab]);

  useEffect(() => {
    if (status === "done") {
      const downloadUrl = result?.downloadUrl;
      toast.success("Published successfully", {
        className: "chrome-publish-toast",
        description: "May take up to 2 min to go live.",
        ...(downloadUrl ? {
          action: {
            label: "Download .zip",
            onClick: () => { window.open(downloadUrl, "_blank", "noopener,noreferrer"); },
          },
        } : {}),
      });
    } else if (status === "failed") {
      toast.error("Publish failed", {
        description: exportError?.trim()
          || "Something went wrong while publishing. Please try again.",
      });
    }
  }, [status, result, exportError]);

  return {
    handlePublish,
    isPublishing: isSavingForPublish || isExporting,
    handleCollabSave,
    isSavingDraft,
    handleCollabRollback,
    isRollingBack,
    handleCollabRestore,
    isRestoring,
    isMonitoringPaused,
    exportError,
    checkAgain,
  };
}
