import { useEffect } from "react";
import type { EditorStoreApi } from "@/store/editor-store";
import { useUIStore } from "@/store/ui-store";

export interface UseKeyboardShortcutsOptions {
  onSave: () => void;
}

// True when the event originated inside an editable element (contenteditable,
// <input>, <textarea>) — used to withhold the global undo/redo ONLY, so a
// focused field's own undo history isn't fought by the page-level one.
function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA")
  );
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

      if ((e.key === "z" || e.key === "y") && isEditableTarget(e.target)) {
        // Defense-in-depth: an in-field editor (RichTextEditor, plain <input>/
        // <textarea>, …) owns its own undo/redo while focused. Most stop
        // propagation themselves, but this guard also covers the plain-Input
        // case (page title / SEO fields / footer labels) where the browser's
        // native undo bubbles here with no stopPropagation to catch.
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
