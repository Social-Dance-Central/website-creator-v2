/**
 * useMediaQuery tests: jsdom fallback, initial match, and live updates.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useMediaQuery } from "../use-media-query";

const realMatchMedia = window.matchMedia;
afterEach(() => { window.matchMedia = realMatchMedia; });

/** A controllable matchMedia whose `change` listeners can be fired. */
function fakeMatchMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<() => void>();
  window.matchMedia = ((query: string) => ({
    get matches() { return matches; },
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: (_: string, cb: () => void) => { listeners.add(cb); },
    removeEventListener: (_: string, cb: () => void) => { listeners.delete(cb); },
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia;
  return {
    set(next: boolean) { matches = next; listeners.forEach((cb) => { cb(); }); },
    listenerCount: () => listeners.size,
  };
}

describe("useMediaQuery", () => {
  it("returns the fallback where matchMedia is missing (jsdom)", () => {
    // @ts-expect-error — simulate an environment without matchMedia
    window.matchMedia = undefined;
    expect(renderHook(() => useMediaQuery("(min-width: 1024px)", true)).result.current).toBe(true);
    expect(renderHook(() => useMediaQuery("(min-width: 1024px)")).result.current).toBe(false);
  });

  it("reflects the query and follows changes", () => {
    const mm = fakeMatchMedia(false);
    const { result, unmount } = renderHook(() => useMediaQuery("(min-width: 1024px)", true));
    expect(result.current).toBe(false);
    act(() => { mm.set(true); });
    expect(result.current).toBe(true);
    unmount();
    expect(mm.listenerCount()).toBe(0);
  });
});
