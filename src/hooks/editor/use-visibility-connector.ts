/**
 * @file use-visibility-connector.ts
 * @description `useVisibilityConnector`: follows the runs Claude makes through the editor's
 * connector, for the Analytics panel. A run starts in Claude (the connector's `improve_website` or
 * `measure_website`), never here, so while nothing is going on the hook looks now and then, and
 * when the tab regains focus, for one this person started. While one is going it looks every few
 * seconds, and it hands a new result to `adopt` exactly once (also one that arrived while the
 * editor was closed). Every await re-checks that the panel is still there before touching state.
 * Editor-only.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { RUN_MAX_MS } from "@shared/visibility-steps";
import type { VisibilityReport } from "@/lib/editor/seo/visibility-report";
import { fetchVisibilityCheck } from "@/lib/editor/seo/visibility-connector";
import { loadAdoptedAnswer, storeAdoptedAnswer } from "@/lib/editor/seo/visibility-storage";

/** How often the panel looks for Claude's result while a run is going. */
export const ANSWER_POLL_MS = 5_000;

/** How often the open panel looks for a run that was started in Claude. */
export const IDLE_POLL_MS = 15_000;

export interface VisibilityConnector {
  /** When Claude started the run now going; null while none is. */
  startedAt: string | null;
  /** True when that run started over `RUN_MAX_MS` ago and never finished. */
  stalled: boolean;
  /** Stop waiting for the run (it stays on the server; a later result is still taken over). */
  stop: () => void;
}

interface Run {
  requestedAt: string;
  startedAt: string;
  stalled: boolean;
}

export function useVisibilityConnector(pageId: string, adopt: (report: VisibilityReport) => void): VisibilityConnector {
  const [run, setRun] = useState<Run | null>(null);
  // The run the person stopped waiting for: looking around must not bring it back.
  const stopped = useRef<string | null>(null);
  const adoptRef = useRef(adopt);
  useEffect(() => { adoptRef.current = adopt; }, [adopt]);

  /** Read the page's last run: note whether it is still going, and take over its result if this browser has not yet. */
  const sync = useCallback(async (isCurrent: () => boolean): Promise<void> => {
    const check = await fetchVisibilityCheck(pageId);
    if (!isCurrent()) return;
    const { waiting = false, pickedUpAt = null, requestedAt = "" } = check ?? {};
    if (waiting && pickedUpAt !== null && requestedAt !== stopped.current) {
      const stalled = Date.now() - Date.parse(pickedUpAt) > RUN_MAX_MS;
      // The same object while nothing changed, so a look does not redraw the panel.
      setRun((now) => (now?.requestedAt === requestedAt && now.startedAt === pickedUpAt && now.stalled === stalled
        ? now
        : { requestedAt, startedAt: pickedUpAt, stalled }));
    } else {
      setRun(null);
    }
    if (check?.report && check.answeredAt && !waiting && check.answeredAt !== loadAdoptedAnswer(pageId)) {
      storeAdoptedAnswer(pageId, check.answeredAt);
      adoptRef.current(check.report);
    }
  }, [pageId]);

  const going = run !== null;
  useEffect(() => {
    let current = true;
    // A look that fails (offline, signed out) changes nothing; the next one tries again.
    const look = () => { void sync(() => current).catch(() => undefined); };
    look();
    window.addEventListener("focus", look);
    const timer = setInterval(look, going ? ANSWER_POLL_MS : IDLE_POLL_MS);
    return () => {
      current = false;
      window.removeEventListener("focus", look);
      clearInterval(timer);
    };
  }, [going, sync]);

  const requestedAt = run?.requestedAt ?? null;
  const stop = useCallback(() => {
    stopped.current = requestedAt;
    setRun(null);
  }, [requestedAt]);

  return { startedAt: run?.startedAt ?? null, stalled: run?.stalled ?? false, stop };
}
