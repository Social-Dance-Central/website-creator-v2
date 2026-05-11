import { useEffect } from "react";
import type { EditorStoreApi } from "@/store/editor-store";
import { useUIStore } from "@/store/ui-store";

export interface UseKeyboardShortcutsOptions {
  onSave: () => void;
}

export function useKeyboardShortcuts(
  store: EditorStoreApi,
  options: UseKeyboardShortcutsOptions,
): void {
  const { onSave } = options;

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent): void {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod) {
        if (e.key === "Escape") {
          const { isFullScreenPreview, toggleFullScreenPreview } = useUIStore.getState();
          if (isFullScreenPreview) {
            toggleFullScreenPreview();
          }
        }
        return;
      }

      if (e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        store.temporal.getState().undo();
        return;
      }

      if ((e.key === "z" && e.shiftKey) || e.key === "y") {
        e.preventDefault();
        store.temporal.getState().redo();
        return;
      }

      if (e.key === "s") {
        e.preventDefault();
        onSave();
        return;
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [store, onSave]);
}
