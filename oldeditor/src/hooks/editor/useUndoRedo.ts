import { useState, useCallback, useRef, useEffect } from "react";
import { toast } from "sonner";
import { Page } from "@/types/page";

export function useUndoRedo(setPageInternal: React.Dispatch<React.SetStateAction<Page | null>>) {
  // History state for undo/redo
  const [history, setHistory] = useState<Page[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  // Track which history index was last saved - used to determine unsaved changes
  const [savedHistoryIndex, setSavedHistoryIndex] = useState(-1);
  const isUndoRedoRef = useRef(false);
  const MAX_HISTORY = 30;

  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < history.length - 1;
  // True if current state differs from last saved state
  const hasUnsavedChanges = historyIndex !== savedHistoryIndex;

  // Mark current state as saved (call after successful save)
  const markSaved = useCallback(() => {
    setSavedHistoryIndex(historyIndex);
  }, [historyIndex]);

  // Reset history when loading a new page (e.g., page switch)
  const resetHistory = useCallback(() => {
    setHistory([]);
    setHistoryIndex(-1);
    setSavedHistoryIndex(-1);
  }, []);

  // Server sync setter: updates state and marks as clean (no undo step created)
  // Use for: initial load, page switch load, successful save result
  const setPageFromServer = useCallback((serverPage: Page) => {
    const cloned = JSON.parse(JSON.stringify(serverPage));
    setPageInternal(cloned);
    // Initialize history with server state as the clean baseline
    setHistory([cloned]);
    setHistoryIndex(0);
    setSavedHistoryIndex(0);
  }, [setPageInternal]);

  // Wrapper for setPage that tracks history
  const setPage = useCallback((newPage: Page | ((prev: Page | null) => Page)) => {
    if (isUndoRedoRef.current) {
      setPageInternal(newPage as Page);
      return;
    }
    
    setPageInternal((currentPage: Page | null) => {
      const updatedPage = typeof newPage === 'function' ? newPage(currentPage) : newPage;
      
      if (updatedPage && JSON.stringify(updatedPage) !== JSON.stringify(currentPage)) {
        setHistory(prev => {
          // Truncate any future history and add new state
          const newHistory = [...prev.slice(0, historyIndex + 1), JSON.parse(JSON.stringify(updatedPage))];
          // Limit history size
          if (newHistory.length > MAX_HISTORY) {
            newHistory.shift();
          }
          return newHistory;
        });
        setHistoryIndex(prev => Math.min(prev + 1, MAX_HISTORY - 1));
      }
      
      return updatedPage;
    });
  }, [historyIndex, setPageInternal]);

  const undo = useCallback(() => {
    if (canUndo) {
      isUndoRedoRef.current = true;
      const previousState = history[historyIndex - 1];
      setPageInternal(JSON.parse(JSON.stringify(previousState)));
      setHistoryIndex(historyIndex - 1);
      isUndoRedoRef.current = false;
      toast.info("Undone");
    }
  }, [canUndo, history, historyIndex, setPageInternal]);

  const redo = useCallback(() => {
    if (canRedo) {
      isUndoRedoRef.current = true;
      const nextState = history[historyIndex + 1];
      setPageInternal(JSON.parse(JSON.stringify(nextState)));
      setHistoryIndex(historyIndex + 1);
      isUndoRedoRef.current = false;
      toast.info("Redone");
    }
  }, [canRedo, history, historyIndex, setPageInternal]);

  // Keyboard shortcuts for undo/redo
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          redo();
        } else {
          e.preventDefault();
          undo();
        }
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 'y') {
        e.preventDefault();
        redo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undo, redo]);

  return {
    setPage,
    setPageFromServer,
    undo,
    redo,
    canUndo,
    canRedo,
    historyIndex,
    hasUnsavedChanges,
    markSaved,
    resetHistory,
  };
}
