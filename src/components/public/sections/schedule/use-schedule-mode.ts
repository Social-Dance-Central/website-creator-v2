/**
 * @file use-schedule-mode.ts
 * @description The Schedule section's view mode, owned by the section itself:
 * "all" (the full schedule), "mine" (only my bookmarked sessions — the eye / the
 * inline "My schedule" pill) or "edit" (tapping a card toggles its bookmark — the
 * header's bookmark button). One mode at a time, like the original app: turning
 * one on turns the other off. Export-safe.
 */
import { useCallback, useState } from "react";

export type ScheduleMode = "all" | "mine" | "edit";

export function useScheduleMode() {
  const [mode, setMode] = useState<ScheduleMode>("all");
  const toggleMine = useCallback(() => { setMode((m) => (m === "mine" ? "all" : "mine")); }, []);
  const toggleEdit = useCallback(() => { setMode((m) => (m === "edit" ? "all" : "edit")); }, []);
  return { mode, toggleMine, toggleEdit };
}
