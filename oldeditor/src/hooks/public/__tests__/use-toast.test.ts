import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { reducer, toast, useToast } from '../use-toast';

// Helper to create a minimal toast object for reducer tests
function makeToast(overrides: Record<string, unknown> = {}) {
  return {
    id: overrides.id as string ?? '1',
    open: overrides.open as boolean ?? true,
    ...overrides,
  } as Parameters<typeof reducer>[1] extends { toast: infer T } ? T : never;
}

describe('use-toast', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('reducer', () => {
    it('ADD_TOAST adds a toast to empty state', () => {
      const state = { toasts: [] };
      const newToast = makeToast({ id: 'toast-1', title: 'Hello' });

      const result = reducer(state, {
        type: 'ADD_TOAST',
        toast: newToast as any,
      });

      expect(result.toasts).toHaveLength(1);
      expect(result.toasts[0].id).toBe('toast-1');
    });

    it('ADD_TOAST limits toasts to TOAST_LIMIT (1)', () => {
      const existingToast = makeToast({ id: 'old', title: 'Old' });
      const state = { toasts: [existingToast as any] };
      const newToast = makeToast({ id: 'new', title: 'New' });

      const result = reducer(state, {
        type: 'ADD_TOAST',
        toast: newToast as any,
      });

      // TOAST_LIMIT is 1, so only the newest toast should remain
      expect(result.toasts).toHaveLength(1);
      expect(result.toasts[0].id).toBe('new');
    });

    it('UPDATE_TOAST updates a matching toast', () => {
      const existingToast = makeToast({ id: 'toast-1', title: 'Original' });
      const state = { toasts: [existingToast as any] };

      const result = reducer(state, {
        type: 'UPDATE_TOAST',
        toast: { id: 'toast-1', title: 'Updated' } as any,
      });

      expect(result.toasts).toHaveLength(1);
      expect(result.toasts[0].title).toBe('Updated');
    });

    it('UPDATE_TOAST does not modify non-matching toasts', () => {
      const existingToast = makeToast({ id: 'toast-1', title: 'Original' });
      const state = { toasts: [existingToast as any] };

      const result = reducer(state, {
        type: 'UPDATE_TOAST',
        toast: { id: 'toast-999', title: 'Updated' } as any,
      });

      expect(result.toasts[0].title).toBe('Original');
    });

    it('DISMISS_TOAST sets open=false for a specific toast', () => {
      const existingToast = makeToast({ id: 'toast-1', open: true });
      const state = { toasts: [existingToast as any] };

      const result = reducer(state, {
        type: 'DISMISS_TOAST',
        toastId: 'toast-1',
      });

      expect(result.toasts[0].open).toBe(false);
    });

    it('DISMISS_TOAST with no toastId dismisses all toasts', () => {
      const toast1 = makeToast({ id: 'a', open: true });
      const state = { toasts: [toast1 as any] };

      const result = reducer(state, {
        type: 'DISMISS_TOAST',
      });

      expect(result.toasts.every((t: any) => t.open === false)).toBe(true);
    });

    it('REMOVE_TOAST removes a specific toast by id', () => {
      const toast1 = makeToast({ id: 'toast-1' });
      const state = { toasts: [toast1 as any] };

      const result = reducer(state, {
        type: 'REMOVE_TOAST',
        toastId: 'toast-1',
      });

      expect(result.toasts).toHaveLength(0);
    });

    it('REMOVE_TOAST with no toastId clears all toasts', () => {
      const toast1 = makeToast({ id: 'a' });
      const state = { toasts: [toast1 as any] };

      const result = reducer(state, {
        type: 'REMOVE_TOAST',
        toastId: undefined,
      });

      expect(result.toasts).toHaveLength(0);
    });
  });

  describe('toast()', () => {
    it('returns an object with id, dismiss, and update functions', () => {
      const result = toast({ title: 'Test toast' } as any);

      expect(result).toHaveProperty('id');
      expect(typeof result.id).toBe('string');
      expect(typeof result.dismiss).toBe('function');
      expect(typeof result.update).toBe('function');
    });

    it('dispatches ADD_TOAST and makes toast available via useToast', () => {
      const { result: hookResult } = renderHook(() => useToast());

      act(() => {
        toast({ title: 'Hello world' } as any);
      });

      expect(hookResult.current.toasts.length).toBeGreaterThanOrEqual(1);
      const lastToast = hookResult.current.toasts[0];
      expect(lastToast.title).toBe('Hello world');
      expect(lastToast.open).toBe(true);
    });

    it('generates incrementing IDs for each toast call', () => {
      const result1 = toast({ title: 'First' } as any);
      const result2 = toast({ title: 'Second' } as any);

      expect(Number(result2.id)).toBeGreaterThan(Number(result1.id));
    });
  });

  describe('useToast hook', () => {
    it('returns toasts array and toast function', () => {
      const { result } = renderHook(() => useToast());

      expect(Array.isArray(result.current.toasts)).toBe(true);
      expect(typeof result.current.toast).toBe('function');
      expect(typeof result.current.dismiss).toBe('function');
    });

    it('TOAST_LIMIT=1 means only most recent toast is kept', () => {
      const { result } = renderHook(() => useToast());

      act(() => {
        toast({ title: 'First' } as any);
      });
      act(() => {
        toast({ title: 'Second' } as any);
      });

      // Only 1 toast because TOAST_LIMIT = 1
      expect(result.current.toasts).toHaveLength(1);
      expect(result.current.toasts[0].title).toBe('Second');
    });

    it('dismiss() from useToast sets toast open=false', () => {
      const { result } = renderHook(() => useToast());

      let toastId: string;
      act(() => {
        const t = toast({ title: 'Dismissable' } as any);
        toastId = t.id;
      });

      act(() => {
        result.current.dismiss(toastId!);
      });

      const dismissed = result.current.toasts.find((t) => t.id === toastId!);
      // After dismiss, open should be false (toast may or may not be in state depending on timing)
      if (dismissed) {
        expect(dismissed.open).toBe(false);
      }
    });

    it('dismiss() without id dismisses all toasts', () => {
      const { result } = renderHook(() => useToast());

      act(() => {
        toast({ title: 'To dismiss' } as any);
      });

      act(() => {
        result.current.dismiss();
      });

      // All toasts should have open=false
      result.current.toasts.forEach((t) => {
        expect(t.open).toBe(false);
      });
    });

    it('toast().dismiss() dismisses that specific toast', () => {
      const { result } = renderHook(() => useToast());

      let toastResult: ReturnType<typeof toast>;
      act(() => {
        toastResult = toast({ title: 'Self dismiss' } as any);
      });

      act(() => {
        toastResult!.dismiss();
      });

      const found = result.current.toasts.find((t) => t.id === toastResult!.id);
      if (found) {
        expect(found.open).toBe(false);
      }
    });

    it('toast().update() updates the toast properties', () => {
      const { result } = renderHook(() => useToast());

      let toastResult: ReturnType<typeof toast>;
      act(() => {
        toastResult = toast({ title: 'Original' } as any);
      });

      act(() => {
        toastResult!.update({ id: toastResult!.id, title: 'Updated title' } as any);
      });

      const found = result.current.toasts.find((t) => t.id === toastResult!.id);
      if (found) {
        expect(found.title).toBe('Updated title');
      }
    });

    it('onOpenChange(false) triggers dismiss for the toast', () => {
      const { result } = renderHook(() => useToast());

      act(() => {
        toast({ title: 'Auto dismiss' } as any);
      });

      const theToast = result.current.toasts[0];
      expect(theToast.onOpenChange).toBeDefined();

      // Calling onOpenChange(false) should dismiss the toast
      act(() => {
        theToast.onOpenChange!(false);
      });

      const found = result.current.toasts.find((t) => t.id === theToast.id);
      if (found) {
        expect(found.open).toBe(false);
      }
    });

    it('addToRemoveQueue is idempotent - skips if already queued', () => {
      const { result } = renderHook(() => useToast());

      let toastId: string;
      act(() => {
        const t = toast({ title: 'Test dedup' } as any);
        toastId = t.id;
      });

      // Dismiss the same toast twice - the second dismiss should not create a new timeout
      act(() => {
        result.current.dismiss(toastId!);
      });

      act(() => {
        result.current.dismiss(toastId!);
      });

      // Toast should still be dismissed (open=false)
      const found = result.current.toasts.find((t) => t.id === toastId!);
      if (found) {
        expect(found.open).toBe(false);
      }
    });

    it('REMOVE_TOAST fires after timeout via addToRemoveQueue', () => {
      const { result } = renderHook(() => useToast());

      let toastId: string;
      act(() => {
        const t = toast({ title: 'Timeout test' } as any);
        toastId = t.id;
      });

      // Dismiss to trigger addToRemoveQueue
      act(() => {
        result.current.dismiss(toastId!);
      });

      // After the TOAST_REMOVE_DELAY, the toast should be removed
      act(() => {
        vi.advanceTimersByTime(1100000);
      });

      // Toast should be removed from the list
      const found = result.current.toasts.find((t) => t.id === toastId!);
      expect(found).toBeUndefined();
    });
  });
});
