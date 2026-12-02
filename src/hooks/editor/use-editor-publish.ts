import { useCallback, useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { toast } from "sonner";
import { i18nextEditor } from "@/i18n/i18n";
import { useExport } from "@/hooks/editor/use-export";
import { useFestivalOrganizer, type FestivalOrganizer } from "@/hooks/editor/use-festival-organizer";
import { organizerErrorMessage } from "@/lib/editor/organizer-errors";
import { collectPollOptionSyncs } from "@/lib/editor/poll-options-sync";
import { collectSurveySyncs } from "@/lib/editor/survey-sync";
import { duplicateBackendIds } from "@/lib/editor/section-backend-ids";
import { getSupabaseClient } from "@/lib/supabase/client";
import { awaitWithSignal } from "@/lib/operation-timeout";
import {
  flushPageGithubRepository,
  getPageGithubRepository,
} from "@/lib/supabase/queries";
import { resolveCollabHttpUrl } from "@/lib/editor/yjs/collab-url";
import type { EditorStoreApi } from "@/store/editor-store";
import { isCollabPublishReady } from "@/store/editor-store.shared";
import { useAuthStore } from "@/store/auth-store";
import { useUIStore } from "@/store/ui-store";
import type { Section } from "@/types";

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

/**
 * C4b publish barrier: force the collab SERVER to flush the live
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

/** The festival organizer client and session when the export ends (both null when signed out). */
type Organizer = Pick<FestivalOrganizer, "api" | "session">;

/** What one publish job pushes to the festival backend once its export is done. */
interface PublishedSnapshot {
  /** Deep copies of the page's poll and survey sections as they were published. */
  sections: Section[];
}

/** Deep copies of the sections the post-publish syncs read, so later edits can't reach them. */
function snapshotBackendSections(sections: readonly Section[] | undefined): Section[] {
  return JSON.parse(JSON.stringify(
    (sections ?? []).filter((s) => s.type === "poll" || s.type === "survey"),
  )) as Section[];
}

/**
 * Refuses (with an error toast naming the sections) when two sections of `type` share one
 * backend id: syncing both would make one silently replace the other in the backend.
 */
function refuseSharedIds(sections: readonly Section[], type: "poll" | "survey"): boolean {
  const shared = duplicateBackendIds(sections, type);
  if (shared.length === 0) return false;
  const names = shared.map((s) => s.labels.map((label) => `“${label}”`).join(" + ")).join("; ");
  if (type === "poll") {
    toast.error(i18nextEditor.t("Points pool not activated: two questions share one id"), {
      description: i18nextEditor.t(
        "{{sections}}. Open one of them, choose “Give this question its own id”, then publish again.",
        { sections: names },
      ),
    });
  } else {
    toast.error(i18nextEditor.t("Survey not activated: two surveys share one id"), {
      description: i18nextEditor.t(
        "{{sections}}. Open one of them, choose “Give this survey its own id”, then publish again.",
        { sections: names },
      ),
    });
  }
  return true;
}

/**
 * After a successful publish, pushes each published points-pool section's option weights and
 * question settings (kind, free-text points, explanation) to the festival backend, where the
 * server enforces them. Refused when two pools share an id; skipped with a note when no
 * organizer is signed in to the festival (same gate as announcements/live scores).
 */
async function syncPollPoints(sections: readonly Section[], { api, session }: Organizer): Promise<void> {
  const polls = collectPollOptionSyncs(sections);
  if (polls.length === 0) return;
  if (refuseSharedIds(sections, "poll")) return;
  if (!api || !session) {
    toast.message(i18nextEditor.t("Points pool not activated"), {
      description: i18nextEditor.t(
        "Sign in to the festival under Notifications, then publish again, so the point values go live.",
      ),
    });
    return;
  }
  try {
    for (const poll of polls) {
      await api.savePollOptions(poll.pollId, poll.options);
      await api.savePollQuestion(poll.pollId, {
        kind: poll.kind,
        points: poll.textPoints,
        explanation: poll.explanation,
      });
    }
    toast.success(i18nextEditor.t("Points pool activated"), {
      description: i18nextEditor.t("The point values are live."),
    });
  } catch (err) {
    toast.error(i18nextEditor.t("Couldn't activate the points pool"), {
      description: organizerErrorMessage(err, i18nextEditor.t("Please try publishing again.")),
    });
  }
}

/**
 * After a successful publish, pushes each published survey's settings (points, open) and
 * definition to the festival backend: submit_survey enforces them and the admin report reads
 * the definition. Same id refusal and organizer-session gate as the points pool.
 */
async function syncSurveys(sections: readonly Section[], { api, session }: Organizer): Promise<void> {
  const surveys = collectSurveySyncs(sections);
  if (surveys.length === 0) return;
  if (refuseSharedIds(sections, "survey")) return;
  if (!api || !session) {
    toast.message(i18nextEditor.t("Survey not activated"), {
      description: i18nextEditor.t(
        "Sign in to the festival under Notifications, then publish again, so the survey accepts answers.",
      ),
    });
    return;
  }
  try {
    for (const survey of surveys) {
      await api.saveSurvey(survey.surveyId, survey);
    }
    toast.success(i18nextEditor.t("Survey activated"), {
      description: i18nextEditor.t("The survey is live in the app."),
    });
  } catch (err) {
    toast.error(i18nextEditor.t("Couldn't activate the survey"), {
      description: organizerErrorMessage(err, i18nextEditor.t("Please try publishing again.")),
    });
  }
}

/** Sync + flush the live document before exporting, and surface the export outcome. */
export function useEditorPublish(store: EditorStoreApi) {
  const { startExport, isExporting, status, jobId, isMonitoringPaused, error: exportError, checkAgain } = useExport();
  const [isSavingForPublish, setIsSavingForPublish] = useState(false);
  const publishingRef = useRef(false);
  /** The running publish job's snapshot, set just before its export starts (see the outcome effect). */
  const pendingPublishRef = useRef<PublishedSnapshot | null>(null);
  const collab = store.collab;
  // The festival organizer client, for pushing points-pool weights to the backend on
  // publish. `api`/`session` are null until an organizer signs in to the festival (the
  // Notifications panel) — the sync then skips gracefully with a note. Kept in a ref read
  // when the export ends, so a session change is never a reason to run the outcome again.
  const page = useStore(store, (s) => s.page);
  const { api: organizerApi, session: organizerSession } = useFestivalOrganizer(page ?? {});
  const organizerRef = useRef<Organizer>({ api: organizerApi, session: organizerSession });
  useEffect(() => {
    organizerRef.current = { api: organizerApi, session: organizerSession };
  }, [organizerApi, organizerSession]);

  const handlePublish = useCallback(async () => {
    const page = store.getState().page;
    if (!page?.id || publishingRef.current || isExporting) return;
    publishingRef.current = true;
    setIsSavingForPublish(true);
    try {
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
      // What the post-publish syncs push: the poll/survey sections the flush just projected
      // (this client was fully synced with no pending edits), copied now so edits made
      // during the export never reach the festival backend before they are published.
      pendingPublishRef.current = { sections: snapshotBackendSections(store.getState().page?.sections) };
      // Current servers resolve and revalidate the protected target themselves.
      // Forward the separately server-read value as a compatibility hint for
      // the previous server version during a rolling deployment.
      await startExport(page.id, targetRepo);
    } catch {
      pendingPublishRef.current = null;
      toast.error(i18nextEditor.t("Publish failed"), {
        description: i18nextEditor.t("Something went wrong while publishing. Please try again."),
      });
    } finally {
      publishingRef.current = false;
      setIsSavingForPublish(false);
    }
  }, [store, startExport, isExporting, collab]);

  // The export outcome (toast + festival-backend syncs) is handled ONCE per publish job: this
  // ref holds the job's published snapshot from `handlePublish` until its export ends, then
  // the effect below takes it. A later re-render — a sign-in under Notifications, the hourly
  // organizer token refresh, a refresh the sync itself causes — finds it empty and does
  // nothing, so it can neither repeat "Published successfully" nor push unpublished edits.
  // `jobId` is a dependency so a job that reaches `done` straight after the previous one did
  // (no in-between render) is still handled.
  useEffect(() => {
    if (status !== "done" && status !== "failed") return;
    const published = pendingPublishRef.current;
    if (!published) return;
    pendingPublishRef.current = null;
    if (status === "done") {
      // The site now carries every blog change (BlogPanel's "publish to update" note).
      useUIStore.getState().setBlogChangedSincePublish(false);
      toast.success(i18nextEditor.t("Published successfully"), {
        className: "chrome-publish-toast",
        description: i18nextEditor.t("May take up to 2 min to go live."),
      });
      // The organizer session is read now (not captured at publish), so signing in while
      // the export runs still activates the pools.
      void syncPollPoints(published.sections, organizerRef.current);
      void syncSurveys(published.sections, organizerRef.current);
    } else {
      toast.error(i18nextEditor.t("Publish failed"), {
        description: exportError?.trim()
          || i18nextEditor.t("Something went wrong while publishing. Please try again."),
      });
    }
  }, [status, exportError, jobId]);

  return { handlePublish, isPublishing: isSavingForPublish || isExporting, isMonitoringPaused, exportError, checkAgain };
}
