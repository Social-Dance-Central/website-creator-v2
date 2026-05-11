import { useEffect } from "react";
import type { EditorStoreApi } from "@/store/editor-store";

export function useBeforeUnload(store: EditorStoreApi): void {
  useEffect(() => {
    function handleBeforeUnload(e: BeforeUnloadEvent): void {
      e.preventDefault();
    }

    const unsubscribe = store.subscribe((state) => {
      if (state.saveStatus === "dirty") {
        window.addEventListener("beforeunload", handleBeforeUnload);
      } else {
        window.removeEventListener("beforeunload", handleBeforeUnload);
      }
    });

    // Check initial state
    if (store.getState().saveStatus === "dirty") {
      window.addEventListener("beforeunload", handleBeforeUnload);
    }

    return () => {
      unsubscribe();
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [store]);
}
