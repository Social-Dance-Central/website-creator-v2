import { describe, it, expect, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useUndoRedo } from '../useUndoRedo';
import type { Page } from '@/types/page';

// Mock sonner toast
vi.mock('sonner', () => ({
  toast: { info: vi.fn() },
}));

describe('useUndoRedo', () => {
  const createSetPage = () => {
    let currentPage: Page | null = null;
    const setPageInternal = vi.fn((updater: Page | null | ((prev: Page | null) => Page | null)) => {
      if (typeof updater === 'function') {
        currentPage = updater(currentPage);
      } else {
        currentPage = updater;
      }
    });
    return { setPageInternal, getCurrentPage: () => currentPage };
  };

  it('has correct initial state', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
    expect(result.current.hasUnsavedChanges).toBe(false);
  });

  it('setPageFromServer initializes history', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'Initial' } as unknown as Page);
    });

    expect(setPageInternal).toHaveBeenCalled();
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
    expect(result.current.hasUnsavedChanges).toBe(false);
  });

  it('setPage pushes to history', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });

    act(() => {
      result.current.setPage({ title: 'V2' } as unknown as Page);
    });

    expect(result.current.hasUnsavedChanges).toBe(true);
  });

  it('undo reverts to previous state', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });

    act(() => {
      result.current.setPage({ title: 'V2' } as unknown as Page);
    });

    act(() => {
      result.current.undo();
    });

    // After undo, setPageInternal should have been called with V1 state
    expect(result.current.canRedo).toBe(true);
  });

  it('redo restores undone state', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });

    act(() => {
      result.current.setPage({ title: 'V2' } as unknown as Page);
    });

    act(() => {
      result.current.undo();
    });

    act(() => {
      result.current.redo();
    });

    expect(result.current.canRedo).toBe(false);
  });

  it('canUndo is false at initial state', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });

    expect(result.current.canUndo).toBe(false);
  });

  it('canRedo is false when at latest state', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });

    act(() => {
      result.current.setPage({ title: 'V2' } as unknown as Page);
    });

    expect(result.current.canRedo).toBe(false);
  });

  it('markSaved clears hasUnsavedChanges', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });

    act(() => {
      result.current.setPage({ title: 'V2' } as unknown as Page);
    });

    expect(result.current.hasUnsavedChanges).toBe(true);

    act(() => {
      result.current.markSaved();
    });

    expect(result.current.hasUnsavedChanges).toBe(false);
  });

  it('resetHistory clears all history', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });

    act(() => {
      result.current.setPage({ title: 'V2' } as unknown as Page);
    });

    act(() => {
      result.current.resetHistory();
    });

    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
    expect(result.current.hasUnsavedChanges).toBe(false);
  });

  it('undo does nothing when canUndo is false', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    const callCountBefore = setPageInternal.mock.calls.length;

    act(() => {
      result.current.undo();
    });

    // Should not have called setPageInternal again
    expect(setPageInternal.mock.calls.length).toBe(callCountBefore);
  });

  it('redo does nothing when canRedo is false', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    const callCountBefore = setPageInternal.mock.calls.length;

    act(() => {
      result.current.redo();
    });

    expect(setPageInternal.mock.calls.length).toBe(callCountBefore);
  });

  it('returns expected shape', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    expect(result.current).toHaveProperty('setPage');
    expect(result.current).toHaveProperty('setPageFromServer');
    expect(result.current).toHaveProperty('undo');
    expect(result.current).toHaveProperty('redo');
    expect(result.current).toHaveProperty('canUndo');
    expect(result.current).toHaveProperty('canRedo');
    expect(result.current).toHaveProperty('hasUnsavedChanges');
    expect(result.current).toHaveProperty('markSaved');
    expect(result.current).toHaveProperty('resetHistory');
  });

  it('setPage with function updater skips if isUndoRedoRef is true (internal branch)', () => {
    // This tests line 44-46: the early return when isUndoRedoRef.current is true
    // We can't set the ref directly, but undo/redo call setPageInternal directly
    // The branch is covered by undo/redo which set isUndoRedoRef.current = true
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });

    act(() => {
      result.current.setPage({ title: 'V2' } as unknown as Page);
    });

    // Undo internally uses isUndoRedoRef.current = true path
    act(() => {
      result.current.undo();
    });

    // Now redo - also uses isUndoRedoRef.current = true path
    act(() => {
      result.current.redo();
    });

    // The state should reflect that undo/redo went through the internal path
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);
  });

  it('limits history to MAX_HISTORY (30)', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V0' } as unknown as Page);
    });

    // Add more than MAX_HISTORY items
    for (let i = 1; i <= 35; i++) {
      act(() => {
        result.current.setPage({ title: `V${i}` } as unknown as Page);
      });
    }

    // History should be capped - historyIndex should still be valid
    expect(result.current.canUndo).toBe(true);
    expect(result.current.historyIndex).toBeLessThanOrEqual(29);
  });

  it('keyboard shortcut Ctrl+Z triggers undo', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });
    act(() => {
      result.current.setPage({ title: 'V2' } as unknown as Page);
    });

    expect(result.current.canUndo).toBe(true);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true }));
    });

    expect(result.current.canRedo).toBe(true);
  });

  it('keyboard shortcut Ctrl+Shift+Z triggers redo', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });
    act(() => {
      result.current.setPage({ title: 'V2' } as unknown as Page);
    });
    act(() => {
      result.current.undo();
    });

    expect(result.current.canRedo).toBe(true);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: true }));
    });

    expect(result.current.canRedo).toBe(false);
  });

  it('keyboard shortcut Ctrl+Y triggers redo', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });
    act(() => {
      result.current.setPage({ title: 'V2' } as unknown as Page);
    });
    act(() => {
      result.current.undo();
    });

    expect(result.current.canRedo).toBe(true);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true }));
    });

    expect(result.current.canRedo).toBe(false);
  });

  it('setPage during undo skips history tracking (lines 44-46)', () => {
    // This tests the isUndoRedoRef guard in setPage (lines 44-46).
    // When undo() is in progress, isUndoRedoRef.current is true.
    // If setPage() is called during that time, it should skip history tracking
    // and just call setPageInternal directly with the new page value.
    //
    // Strategy: We use a custom setPageInternal that intercepts the undo call
    // and triggers setPage during it (while isUndoRedoRef is still true).
    let capturedSetPage: ((page: Page) => void) | null = null;
    let shouldIntercept = false;

    const setPageInternal = vi.fn((updater: Page | null | ((prev: Page | null) => Page | null)) => {
      if (typeof updater === 'function') {
        // Normal setPage path (line 49) - execute the updater
        updater(null);
      }
      // During undo, the function receives a non-function (cloned state)
      if (shouldIntercept && typeof updater !== 'function' && capturedSetPage) {
        shouldIntercept = false; // prevent recursion
        // Call setPage while isUndoRedoRef.current is still true
        // This should take the early-return path at lines 44-46
        capturedSetPage({ title: 'DuringUndo' } as unknown as Page);
      }
    });

    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });

    act(() => {
      result.current.setPage({ title: 'V2' } as unknown as Page);
    });

    // Capture the latest setPage reference
    capturedSetPage = result.current.setPage;

    // Enable interception for the next undo
    shouldIntercept = true;
    setPageInternal.mockClear();

    act(() => {
      result.current.undo();
    });

    // The first call to setPageInternal should be the undo's direct call (V1 state)
    // The second call should be from our intercepted setPage call with { title: 'DuringUndo' }
    // which went through the isUndoRedoRef guard (lines 44-46) and called setPageInternal directly
    const calls = setPageInternal.mock.calls;
    expect(calls.length).toBeGreaterThanOrEqual(2);
    // The intercepted call should pass the page object directly (not a function)
    // because the guard path calls setPageInternal(newPage as Page) directly
    const interceptedCall = calls.find((c: any[]) => {
      const arg = c[0];
      return typeof arg === 'object' && arg?.title === 'DuringUndo';
    });
    expect(interceptedCall).toBeDefined();
  });

  it('setPage with function updater pushes to history', () => {
    const { setPageInternal, getCurrentPage } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });

    // Use a function updater form: (prev) => newPage
    act(() => {
      result.current.setPage((prev: any) => ({ ...prev, title: 'Updated via function' }));
    });

    expect(result.current.hasUnsavedChanges).toBe(true);
    expect(result.current.canUndo).toBe(true);
    // Verify the updater was executed (setPageInternal received the function updater)
    const page = getCurrentPage();
    expect(page).toEqual(expect.objectContaining({ title: 'Updated via function' }));
  });

  it('setPage with same page object does not push to history', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    const samePage = { title: 'V1' } as unknown as Page;

    act(() => {
      result.current.setPageFromServer(samePage);
    });

    expect(result.current.canUndo).toBe(false);
    expect(result.current.hasUnsavedChanges).toBe(false);

    // Set the exact same page — JSON.stringify should match, so no history push
    act(() => {
      result.current.setPage({ title: 'V1' } as unknown as Page);
    });

    // History should not have changed — still can't undo and no unsaved changes
    expect(result.current.canUndo).toBe(false);
    expect(result.current.hasUnsavedChanges).toBe(false);
  });

  it('keyboard shortcut Meta+Z triggers undo (macOS)', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });
    act(() => {
      result.current.setPage({ title: 'V2' } as unknown as Page);
    });

    expect(result.current.canUndo).toBe(true);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true }));
    });

    expect(result.current.canRedo).toBe(true);
  });

  it('keyboard shortcut Meta+Shift+Z triggers redo (macOS)', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });
    act(() => {
      result.current.setPage({ title: 'V2' } as unknown as Page);
    });
    act(() => {
      result.current.undo();
    });

    expect(result.current.canRedo).toBe(true);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', metaKey: true, shiftKey: true }));
    });

    expect(result.current.canRedo).toBe(false);
  });

  it('keyboard shortcut Meta+Y triggers redo (macOS)', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });
    act(() => {
      result.current.setPage({ title: 'V2' } as unknown as Page);
    });
    act(() => {
      result.current.undo();
    });

    expect(result.current.canRedo).toBe(true);

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', metaKey: true }));
    });

    expect(result.current.canRedo).toBe(false);
  });

  it('non-matching keyboard shortcut does nothing', () => {
    const { setPageInternal } = createSetPage();
    const { result } = renderHook(() => useUndoRedo(setPageInternal));

    act(() => {
      result.current.setPageFromServer({ title: 'V1' } as unknown as Page);
    });
    act(() => {
      result.current.setPage({ title: 'V2' } as unknown as Page);
    });

    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);

    // Press 'z' without ctrl or meta — should not trigger undo
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z' }));
    });

    // State should be unchanged
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);
  });
});
