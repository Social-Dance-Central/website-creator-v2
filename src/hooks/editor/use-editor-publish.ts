import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { i18nextEditor } from "@/i18n/i18n";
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

/** Budget for the small repository RPCs that run before the flush. */
const COLLAB_REPOSITORY_TIMEOUT_MS = 15_000;
/**
 * Budget for the server flush itself. The collab server runs the full-page read
 * (`get_full_page_service`) + `save_full_page_service` write under its own 30 s
 * operation deadline, with a separate 30 s deadline for persisting the binary, so
 * the client must outlast those or it aborts a flush the server is about to
 * commit. On large pages (thousands of gallery entries) the read alone exceeded
 * the previous shared 15 s budget, which made publish fail deterministically.
 */
const COLLAB_FLUSH_TIMEOUT_MS = 60_000;

/** Why {@link flushCollabProjection} did not get a committed projection. */
type FlushFailure =
  | { kind: "no-token" }
  | { kind: "timed-out" }
  | { kind: "network" }
  | { kind: "rejected"; status: number; reason: string };
type FlushOutcome = { ok: true } | ({ ok: false } & FlushFailure);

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
 * page id. Returns `{ ok: true }` only when the projection committed (HTTP 2xx).
 * Any missing token, timeout, network error, or non-2xx (auth/abort/projection
 * failure) ⇒ `{ ok: false, kind }` so the caller ABORTS publish, never exports
 * stale/partial data, and can tell the user WHY (the previous boolean hid it).
 */
async function flushCollabProjection(
  pageId: string,
  authorityEpoch: number,
  signal: AbortSignal,
): Promise<FlushOutcome> {
  let token: string | undefined;
  try {
    const { data } = await awaitWithSignal(
      getSupabaseClient().auth.getSession(),
      signal,
      "Collaboration authentication timed out",
    );
    token = data.session?.access_token;
  } catch {
    return { ok: false, kind: signal.aborted ? "timed-out" : "no-token" };
  }
  if (!token) return { ok: false, kind: "no-token" };
  // Path mirrors server/collab `FLUSH_PATH`; the client can't import server code.
  const params = new URLSearchParams({
    pageId,
    authorityEpoch: String(authorityEpoch),
  });
  let res: Response;
  try {
    res = await fetch(`${resolveCollabHttpUrl()}/api/flush?${params.toString()}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });
  } catch {
    return { ok: false, kind: signal.aborted ? "timed-out" : "network" };
  }
  if (res.ok) return { ok: true };
  // The server answers `{ ok: false, reason }` (e.g. "stale-generation",
  // "save-failed"); fall back to the status text for non-JSON bodies.
  let reason = "";
  try {
    const body = (await res.json()) as { reason?: unknown };
    if (typeof body.reason === "string") reason = body.reason;
  } catch {
    // Non-JSON error body (proxy / gateway page).
  }
  return { ok: false, kind: "rejected", status: res.status, reason: reason || res.statusText || "unknown" };
}

/** Human-readable toast description for a failed publish flush. */
function describeFlushFailure(failure: FlushFailure): string {
  switch (failure.kind) {
    case "no-token":
      return i18nextEditor.t("Your session couldn't be verified. Reload the editor and sign in again.");
    case "timed-out":
      return i18nextEditor.t(
        "The collaboration server took more than {{seconds}} s to flush this page. Wait a moment and try again.",
        { seconds: Math.round(COLLAB_FLUSH_TIMEOUT_MS / 1000) },
      );
    case "network":
      return i18nextEditor.t("Couldn't reach the collaboration server. Check your connection and try again.");
    case "rejected":
      return i18nextEditor.t(
        "The collaboration server rejected the flush ({{status}}: {{reason}}).",
        { status: failure.status, reason: failure.reason },
      );
  }
}

/** Save the current document before exporting, and surface the export outcome. */
export function useEditorPublish(store: EditorStoreApi, savePage: () => Promise<boolean>) {
  const { startExport, isExporting, status, result, isMonitoringPaused, error: exportError, checkAgain } = useExport();
  const [isSavingForPublish, setIsSavingForPublish] = useState(false);
  const publishingRef = useRef(false);
  // Present ONLY on the flag-ON Y.Doc store; `null` keeps the flag-off path
  // (save → export) byte-identical.
  const collab = YJS_EDITOR_ENABLED ? getCollabStore(store) : null;

  const handlePublish = useCallback(async () => {
    const page = store.getState().page;
    if (!page?.id || publishingRef.current || isExporting) return;
    publishingRef.current = true;
    setIsSavingForPublish(true);
    try {
      if (collab) {
        const signal = AbortSignal.timeout(COLLAB_REPOSITORY_TIMEOUT_MS);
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
          toast.error(i18nextEditor.t("Still syncing — try again in a moment"));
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
          if (!userId) throw new Error(i18nextEditor.t("Not authenticated"));
          await flushPageGithubRepository(userId, page.id, signal);
          targetRepo = (await getPageGithubRepository(userId, page.id, signal)).trim() || undefined;
        } catch (error) {
          toast.error(i18nextEditor.t("Couldn't save the repository setting"), {
            description: error instanceof Error ? error.message : i18nextEditor.t("Please try again."),
          });
          return;
        }
        // Repository RPCs are asynchronous. Remote collaboration updates may
        // legitimately re-materialize the Page object while this runs, so gate
        // on page identity + the live sync predicates instead of object identity.
        if (!stillPublishingSameSnapshot()) {
          toast.error(i18nextEditor.t("Still syncing — try again in a moment"));
          return;
        }
        // The flush gets its OWN budget: the repository RPCs above must not eat
        // into the time the server needs to read + project a large page.
        const flushed = await flushCollabProjection(
          page.id,
          authorityEpoch,
          AbortSignal.timeout(COLLAB_FLUSH_TIMEOUT_MS),
        );
        if (!flushed.ok) {
          toast.error(i18nextEditor.t("Couldn't sync before publishing"), {
            description: describeFlushFailure(flushed),
          });
          return;
        }
        // A local/remote edit or reconnect can race the flush itself. Export
        // only if this page and authority generation are still fully synced.
        if (!stillPublishingSameSnapshot()) {
          toast.error(i18nextEditor.t("Still syncing — try again in a moment"));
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
        toast.error(i18nextEditor.t("Publish failed"), {
          description: i18nextEditor.t("Couldn't save your latest changes. Please try again."),
        });
        return;
      }
      await startExport(page.id, page.github_repo_name?.trim() || undefined);
    } catch {
      toast.error(i18nextEditor.t("Publish failed"), {
        description: i18nextEditor.t("Something went wrong while publishing. Please try again."),
      });
    } finally {
      publishingRef.current = false;
      setIsSavingForPublish(false);
    }
  }, [store, savePage, startExport, isExporting, collab]);

  useEffect(() => {
    if (status === "done") {
      toast.success(i18nextEditor.t("Published successfully"), {
        className: "chrome-publish-toast",
        description: i18nextEditor.t("May take up to 2 min to go live."),
      });
    } else if (status === "failed") {
      toast.error(i18nextEditor.t("Publish failed"), {
        description: exportError?.trim()
          || i18nextEditor.t("Something went wrong while publishing. Please try again."),
      });
    }
  }, [status, result, exportError]);

  return { handlePublish, isPublishing: isSavingForPublish || isExporting, isMonitoringPaused, exportError, checkAgain };
}
