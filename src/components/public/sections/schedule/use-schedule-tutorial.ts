/**
 * @file use-schedule-tutorial.ts
 * @description First-visit "Plan your schedule!" tutorial state for the Schedule
 * section: opened after mount (never during render), once per visitor. The
 * dismissal is remembered in localStorage; when that fails (private mode) a
 * module flag stops it nagging again this session. Export-safe.
 */
import { useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { SCHEDULE_TUTORIAL_KEY } from "./ScheduleTutorial";

/** Set when the dismissal could not be stored (private mode): don't nag again this session. */
let tutorialDismissedInSession = false;

function tutorialSeen(): boolean {
  if (tutorialDismissedInSession) return true;
  try {
    return localStorage.getItem(SCHEDULE_TUTORIAL_KEY) !== null;
  } catch {
    return true;
  }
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
    try {
      localStorage.setItem(SCHEDULE_TUTORIAL_KEY, "1");
    } catch {
      tutorialDismissedInSession = true;
    }
  };
  return { tutorialOpen, closeTutorial };
}
