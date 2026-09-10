import { useEffect } from "react";
import type { EditorStoreApi } from "@/store/editor-store";

/** Save after 30 idle seconds, or 60 seconds of continuous changes. */
export function useAutosave(store: EditorStoreApi, save: () => Promise<boolean>, enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    let idle: ReturnType<typeof setTimeout> | undefined;
    let maximum: ReturnType<typeof setTimeout> | undefined;
    const clear = () => { clearTimeout(idle); clearTimeout(maximum); idle = maximum = undefined; };
    const run = () => { clear(); void save(); };
    const schedule = () => {
      const state = store.getState();
      if (state.saveStatus !== "dirty" || state.saveConflict || state.page?.loadWarning || state.persistedPage?.version === undefined) { clear(); return; }
      clearTimeout(idle);
      idle = setTimeout(run, 30_000);
      maximum ??= setTimeout(run, 60_000);
    };
    const unsubscribe = store.subscribe((state, previous) => {
      if (state.page !== previous.page || state.saveStatus !== previous.saveStatus || state.saveConflict !== previous.saveConflict) schedule();
    });
    schedule();
    return () => { unsubscribe(); clear(); };
  }, [store, save, enabled]);
}
