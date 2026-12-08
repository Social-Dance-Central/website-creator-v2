/**
 * @file use-visibility-connector.ts
 * @description `useVisibilityConnector`: sends a Search & AI visibility check to Claude through
 * the editor's connector and brings the answer back, for the Analytics panel. It stores the check
 * (`requestVisibilityCheck`), then looks every few seconds for the answer while the panel is open,
 * and hands a new answer to `adopt` exactly once (also one that arrived while the editor was
 * closed). Every await re-checks that the panel is still there before touching state. Editor-only.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { VisibilityReport } from "@/lib/editor/seo/visibility-report";
import { fetchVisibilityCheck, requestVisibilityCheck, type StoredCheck } from "@/lib/editor/seo/visibility-connector";
import { loadAdoptedAnswer, storeAdoptedAnswer } from "@/lib/editor/seo/visibility-storage";

/** How often the panel looks for Claude's answer while it waits. */
export const ANSWER_POLL_MS = 5_000;

export type ConnectorState = "idle" | "sending" | "waiting";

export interface VisibilityConnector {
  state: ConnectorState;
  /** True when the last send could not be stored. */
  failed: boolean;
  /** Store a check; `prompt` must name `requestId` (see `requestVisibilityCheck`). */
  send: (site: string, prompt: string, requestId: string) => Promise<void>;
  /** Stop looking for the answer (the check stays on the server; a later answer is still taken over). */
  stop: () => void;
}

export function useVisibilityConnector(pageId: string, adopt: (report: VisibilityReport) => void): VisibilityConnector {
  const [state, setState] = useState<ConnectorState>("idle");
  const [failed, setFailed] = useState(false);
  const adoptRef = useRef(adopt);
  useEffect(() => { adoptRef.current = adopt; }, [adopt]);

  /** Read the stored check and take over its answer if this browser has not yet. */
  const sync = useCallback(async (isCurrent: () => boolean): Promise<StoredCheck | null> => {
    const check = await fetchVisibilityCheck(pageId);
    if (!isCurrent() || !check) return null;
    if (check.report && check.answeredAt && !check.waiting && check.answeredAt !== loadAdoptedAnswer(pageId)) {
      storeAdoptedAnswer(pageId, check.answeredAt);
      adoptRef.current(check.report);
    }
    return check;
  }, [pageId]);

  // On opening the panel: pick up an answer that arrived meanwhile, and resume waiting for one.
  useEffect(() => {
    let current = true;
    void sync(() => current)
      .then((check) => { if (current && check?.waiting) setState((now) => (now === "idle" ? "waiting" : now)); })
      .catch(() => undefined);
    return () => { current = false; };
  }, [sync]);

  useEffect(() => {
    if (state !== "waiting") return;
    let current = true;
    const timer = setInterval(() => {
      void sync(() => current)
        .then((check) => { if (current && check && !check.waiting) setState("idle"); })
        .catch(() => undefined);
    }, ANSWER_POLL_MS);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [state, sync]);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const send = useCallback(async (site: string, prompt: string, requestId: string): Promise<void> => {
    setFailed(false);
    setState("sending");
    try {
      await requestVisibilityCheck(pageId, site, prompt, requestId);
      if (mounted.current) setState("waiting");
    } catch {
      if (mounted.current) {
        setFailed(true);
        setState("idle");
      }
    }
  }, [pageId]);

  const stop = useCallback(() => { setState("idle"); }, []);

  return { state, failed, send, stop };
}
