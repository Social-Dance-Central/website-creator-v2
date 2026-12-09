/**
 * @file use-visibility-connector.ts
 * @description `useVisibilityConnector`: sends a Search & AI visibility check to Claude through
 * the editor's connector and brings the answer back, for the Analytics panel. It stores the check
 * (`requestVisibilityCheck`), then looks every few seconds for the answer while the panel is open,
 * and hands a new answer to `adopt` exactly once (also one that arrived while the editor was
 * closed). Storing a check does not start Claude: the person still asks Claude in a chat. So
 * while it waits the hook also says whether Claude has picked the check up yet (`pickedUpAt`,
 * stamped by the connector) and, after `ASK_HINT_MS` without that, that Claude has not asked for
 * it (`notAskedYet`), so the panel can say what to do instead of only "waiting". A run that starts
 * in Claude itself (the connector's `improve_website`) opens its own check, so the hook also looks
 * now and then while idle (`IDLE_POLL_MS`, and when the tab regains focus) and starts waiting when
 * it finds one Claude has picked up. Every await
 * re-checks that the panel is still there before touching state. Editor-only.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { VisibilityReport } from "@/lib/editor/seo/visibility-report";
import { fetchVisibilityCheck, requestVisibilityCheck, type StoredCheck } from "@/lib/editor/seo/visibility-connector";
import { loadAdoptedAnswer, storeAdoptedAnswer } from "@/lib/editor/seo/visibility-storage";

/** How often the panel looks for Claude's answer while it waits. */
export const ANSWER_POLL_MS = 5_000;

/** How long a stored check may go without Claude asking for it before the panel offers help. */
export const ASK_HINT_MS = 120_000;

/** How often the open panel looks for a run that was started in Claude. */
export const IDLE_POLL_MS = 15_000;

/** A run Claude picked up longer ago than this without an answer did not finish (a closed chat, a limit). */
export const RUN_MAX_MS = 30 * 60_000;

export type ConnectorState = "idle" | "sending" | "waiting";

export interface VisibilityConnector {
  state: ConnectorState;
  /** True when the last send could not be stored. */
  failed: boolean;
  /** While waiting: when Claude was handed the check, or null while nobody has asked Claude yet. */
  pickedUpAt: string | null;
  /** While waiting: true once Claude has gone `ASK_HINT_MS` without asking for the check. */
  notAskedYet: boolean;
  /** While waiting: true when Claude picked the check up over `RUN_MAX_MS` ago and never answered. */
  stalled: boolean;
  /** Store a check; `prompt` must name `requestId` (see `requestVisibilityCheck`). */
  send: (site: string, prompt: string, requestId: string) => Promise<void>;
  /** Stop looking for the answer (the check stays on the server; a later answer is still taken over). */
  stop: () => void;
}

export function useVisibilityConnector(pageId: string, adopt: (report: VisibilityReport) => void): VisibilityConnector {
  const [state, setState] = useState<ConnectorState>("idle");
  const [failed, setFailed] = useState(false);
  const [pickedUpAt, setPickedUpAt] = useState<string | null>(null);
  const [stalled, setStalled] = useState(false);
  const [hintDue, setHintDue] = useState(false);
  // The request the person stopped waiting for: looking around while idle must not resume it.
  const stoppedRequest = useRef<string | null>(null);
  // When the check now waiting was asked for (the database's clock once a poll brings it).
  const [askedAt, setAskedAt] = useState<string | null>(null);
  const adoptRef = useRef(adopt);
  useEffect(() => { adoptRef.current = adopt; }, [adopt]);

  /** Read the stored check, note whether Claude has it, and take over its answer if this browser has not yet. */
  const sync = useCallback(async (isCurrent: () => boolean): Promise<StoredCheck | null> => {
    const check = await fetchVisibilityCheck(pageId);
    if (!isCurrent() || !check) return null;
    if (check.waiting) {
      setPickedUpAt(check.pickedUpAt);
      setStalled(check.pickedUpAt !== null && Date.now() - Date.parse(check.pickedUpAt) > RUN_MAX_MS);
      setAskedAt(check.requestedAt);
    }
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

  // While idle: look for a run that was started in Claude, on a slow clock and when the person comes back from Claude.
  useEffect(() => {
    if (state !== "idle") return;
    let current = true;
    const look = () => {
      void sync(() => current)
        .then((check) => {
          if (current && check?.waiting && check.pickedUpAt !== null && check.requestedAt !== stoppedRequest.current) setState("waiting");
        })
        .catch(() => undefined);
    };
    window.addEventListener("focus", look);
    const timer = setInterval(look, IDLE_POLL_MS);
    return () => {
      current = false;
      window.removeEventListener("focus", look);
      clearInterval(timer);
    };
  }, [state, sync]);

  // The hint falls due `ASK_HINT_MS` after the check was asked for; it only shows while Claude still has not picked it up.
  useEffect(() => {
    if (askedAt === null) return;
    const left = Math.max(0, Date.parse(askedAt) + ASK_HINT_MS - Date.now());
    const timer = setTimeout(() => { setHintDue(true); }, left);
    return () => {
      clearTimeout(timer);
      setHintDue(false);
    };
  }, [askedAt]);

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
      if (mounted.current) {
        setPickedUpAt(null);
        setStalled(false);
        // This browser's clock until the next poll brings the database's.
        setAskedAt(new Date().toISOString());
        setState("waiting");
      }
    } catch {
      if (mounted.current) {
        setFailed(true);
        setState("idle");
      }
    }
  }, [pageId]);

  const stop = useCallback(() => {
    stoppedRequest.current = askedAt;
    setState("idle");
  }, [askedAt]);

  const waiting = state === "waiting";
  return {
    state,
    failed,
    pickedUpAt: waiting ? pickedUpAt : null,
    stalled: waiting && stalled,
    notAskedYet: waiting && pickedUpAt === null && hintDue,
    send,
    stop,
  };
}
