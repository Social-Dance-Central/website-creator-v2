/**
 * @file useDiscardEscapeHatch.ts
 * @description Surfaces the "discard unsaved changes" escape hatch only after the
 * collab save health has been failing (`saveHealth === "error"`) CONTINUOUSLY for
 * {@link DISCARD_ESCAPE_HATCH_DELAY_MS}. A wedged save keeps the bad local edits
 * trapped in the offline cache with no user-facing recovery; after the grace
 * window this hook flips a banner on so the user can escape (see
 * `EditorLayout` + `CollabState.discardUnsyncedChanges`).
 *
 * The collab slice resets `saveHealth` to `"ok"` on every (re)connect, so a plain
 * React timer that starts on the error transition and cancels the moment health
 * recovers matches the intended "failing for >60s" semantics without any new
 * store field. Only the boolean lives in state — the deadline is a ref, so the
 * hook doesn't re-render every tick.
 */

import { useEffect, useRef, useState } from "react";
import type { SaveHealth } from "@/store/editor-store.shared";

/** Grace period a save must stay failing before the escape hatch appears. */
export const DISCARD_ESCAPE_HATCH_DELAY_MS = 60_000;

/**
 * @param saveHealth Current collab persist/projection health. `undefined` when
 *   the collab slice has not reported (never surfaces the hatch).
 * @returns Whether to show the discard escape hatch.
 */
export function useDiscardEscapeHatch(saveHealth: SaveHealth | undefined): boolean {
  const [show, setShow] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (saveHealth === "error") {
      // Start the grace timer once; keep it running across re-renders while the
      // error persists. Don't reset it just because the component re-rendered.
      if (timerRef.current === null && !show) {
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          setShow(true);
        }, DISCARD_ESCAPE_HATCH_DELAY_MS);
      }
    } else {
      // Recovered (or not yet reporting): cancel the pending timer and hide the hatch,
      // so a later failure restarts the full grace window from zero.
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (show) setShow(false);
    }
    return () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [saveHealth, show]);

  return show;
}
