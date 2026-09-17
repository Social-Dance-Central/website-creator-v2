import { useEffect } from "react";
import type { EditorStoreApi } from "@/store/editor-store";

export function useBeforeUnload(store: EditorStoreApi): void {
  useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent): void {
      e.preventDefault();
      // Legacy browsers (and some WebViews) require a non-empty returnValue to
      // trigger the confirmation prompt at all — preventDefault() alone doesn't
      // suffice everywhere. Deprecated in the spec but still honored, so keep it.
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- intentional legacy-browser fallback
      e.returnValue = "";
    }

    const unsubscribe = store.subscribe((state) => {
      if (state.saveStatus !== "clean") {
        window.addEventListener("beforeunload", handleBeforeUnload);
      } else {
        window.removeEventListener("beforeunload", handleBeforeUnload);
      }
    });

    // Check initial state
    if (store.getState().saveStatus !== "clean") {
      window.addEventListener("beforeunload", handleBeforeUnload);
    }

    return () => {
      unsubscribe();
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [store]);
}
