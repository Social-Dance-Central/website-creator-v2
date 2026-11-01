/**
 * @file use-schedule-tutorial.ts
 * @description First-visit "Plan your schedule!" tutorial state for the Schedule
 * section: opened after mount (never during render), once per visitor. The
 * dismissal is remembered in localStorage; when that fails (private mode) a
 * module flag stops it nagging again this session. Export-safe.
 */
import { useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { SCHEDULE_TUTORIAL_KEY } from "./ScheduleTutorial";
import { readStorageResult, writeStorageString } from "@/lib/storage";

/** Set when the dismissal could not be stored (private mode): don't nag again this session. */
let tutorialDismissedInSession = false;

function tutorialSeen(): boolean {
  if (tutorialDismissedInSession) return true;
  // Unusable storage (private mode, blocked) counts as seen: never nag a visitor we cannot remember.
  const stored = readStorageResult(SCHEDULE_TUTORIAL_KEY);
  return !stored.ok || stored.value !== null;
}

/** Resolves the popup container (the page's themed root) from `rootRef` right before opening. */
export function useScheduleTutorial(
  enabled: boolean,
  rootRef: RefObject<HTMLElement | null>,
  setPopupContainer: Dispatch<SetStateAction<HTMLElement | undefined>>,
) {
  const [tutorialOpen, setTutorialOpen] = useState(false);
  useEffect(() => {
    if (!enabled || tutorialSeen()) return;
    setPopupContainer(rootRef.current?.closest<HTMLElement>("[data-theme-root]") ?? undefined);
    setTutorialOpen(true);
  }, [enabled, rootRef, setPopupContainer]);
  const closeTutorial = () => {
    setTutorialOpen(false);
    if (!writeStorageString(SCHEDULE_TUTORIAL_KEY, "1")) tutorialDismissedInSession = true;
  };
  return { tutorialOpen, closeTutorial };
}
