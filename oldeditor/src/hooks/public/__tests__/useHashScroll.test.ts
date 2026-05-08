import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useHashScroll } from '../useHashScroll';

describe('useHashScroll', () => {
  let originalHash: string;

  beforeEach(() => {
    originalHash = window.location.hash;
  });

  afterEach(() => {
    window.location.hash = originalHash;
  });

  it('scrolls to element matching hash when ready', () => {
    const el = document.createElement('div');
    el.id = 'test-section';
    el.scrollIntoView = vi.fn();
    document.body.appendChild(el);

    window.location.hash = '#test-section';
    renderHook(() => useHashScroll(true));

    expect(el.scrollIntoView).toHaveBeenCalledWith({ behavior: 'instant', block: 'start' });
    document.body.removeChild(el);
  });

  it('does nothing when hash is empty', () => {
    window.location.hash = '';
    const { result } = renderHook(() => useHashScroll(true));
    // No error thrown — hook completes cleanly
    expect(result.current).toBeUndefined();
  });

  it('does nothing when hash is just "#"', () => {
    window.location.hash = '#';
    const { result } = renderHook(() => useHashScroll(true));
    expect(result.current).toBeUndefined();
  });

  it('does nothing when element is not found', () => {
    window.location.hash = '#nonexistent-element';
    const { result } = renderHook(() => useHashScroll(true));
    expect(result.current).toBeUndefined();
  });

  it('does nothing when ready is false', () => {
    const el = document.createElement('div');
    el.id = 'wait-section';
    el.scrollIntoView = vi.fn();
    document.body.appendChild(el);

    window.location.hash = '#wait-section';
    renderHook(() => useHashScroll(false));

    expect(el.scrollIntoView).not.toHaveBeenCalled();
    document.body.removeChild(el);
  });

  it('does not scroll twice when re-rendered', () => {
    const el = document.createElement('div');
    el.id = 'once-section';
    el.scrollIntoView = vi.fn();
    document.body.appendChild(el);

    window.location.hash = '#once-section';
    const { rerender } = renderHook(() => useHashScroll(true));

    expect(el.scrollIntoView).toHaveBeenCalledTimes(1);

    // Re-render — should not scroll again
    rerender();
    expect(el.scrollIntoView).toHaveBeenCalledTimes(1);

    document.body.removeChild(el);
  });

  it('scrolls when ready transitions from false to true', () => {
    const el = document.createElement('div');
    el.id = 'delayed-section';
    el.scrollIntoView = vi.fn();
    document.body.appendChild(el);

    window.location.hash = '#delayed-section';
    const { rerender } = renderHook(
      ({ ready }) => useHashScroll(ready),
      { initialProps: { ready: false } }
    );

    expect(el.scrollIntoView).not.toHaveBeenCalled();

    // Now set ready to true
    rerender({ ready: true });
    expect(el.scrollIntoView).toHaveBeenCalledTimes(1);

    document.body.removeChild(el);
  });
});
