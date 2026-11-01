import { useEffect } from "react";
import type { EditorStoreApi } from "@/store/editor-store";
import { getCollabStore, hasUnsyncedCollabChanges, isCollabEditor } from "@/store/editor-store.shared";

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

    function setGuardActive(active: boolean): void {
      if (active) {
        window.addEventListener("beforeunload", handleBeforeUnload);
      } else {
        window.removeEventListener("beforeunload", handleBeforeUnload);
      }
    }

    const collabStore = isCollabEditor(store) ? getCollabStore(store) : null;
    const unsubscribe = collabStore
      ? collabStore.subscribe((state) => { setGuardActive(hasUnsyncedCollabChanges(state)); })
      : store.subscribe((state) => { setGuardActive(state.saveStatus !== "clean"); });

    // Check initial state
    setGuardActive(collabStore
      ? hasUnsyncedCollabChanges(collabStore.getState())
      : store.getState().saveStatus !== "clean");

    return () => {
      unsubscribe();
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [store]);
}
