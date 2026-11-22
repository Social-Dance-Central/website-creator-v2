import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import {
  useScrollReveal,
  __setScrollRevealSettledForTests,
} from "@/hooks/public/use-scroll-reveal";

// IntersectionObserver is not available in jsdom; we provide a controllable mock.
type IOCallback = (entries: IntersectionObserverEntry[]) => void;

let observerCallback: IOCallback | null = null;
let observedElements: Element[] = [];

const mockObserve = vi.fn((el: Element) => { observedElements.push(el); });
const mockUnobserve = vi.fn((el: Element) => { observedElements = observedElements.filter((e) => e !== el); });
const mockDisconnect = vi.fn(() => { observedElements = []; });

class MockIntersectionObserver {
  constructor(cb: IOCallback) {
    observerCallback = cb;
  }
  observe = mockObserve;
  unobserve = mockUnobserve;
  disconnect = mockDisconnect;
}

function triggerIntersection(el: Element, isIntersecting: boolean) {
  observerCallback?.([
    {
      isIntersecting,
      target: el,
      boundingClientRect: {} as DOMRectReadOnly,
      intersectionRatio: isIntersecting ? 1 : 0,
      intersectionRect: {} as DOMRectReadOnly,
      rootBounds: null,
      time: 0,
    } as IntersectionObserverEntry,
  ]);
}

beforeEach(() => {
  observerCallback = null;
  observedElements = [];
  mockObserve.mockClear();
  mockUnobserve.mockClear();
  mockDisconnect.mockClear();
  // Install mock — override the global
  Object.defineProperty(window, "IntersectionObserver", {
    value: MockIntersectionObserver,
    configurable: true,
    writable: true,
  });
  // Ensure prefers-reduced-motion is false by default
  Object.defineProperty(window, "matchMedia", {
    value: vi.fn().mockReturnValue({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
    configurable: true,
    writable: true,
  });
  // Default to first-load mode (deterministic; suppresses the rAF scheduler).
  __setScrollRevealSettledForTests(false);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useScrollReveal — returned values", () => {
  it("returns a ref callback and className='scroll-reveal' when not disabled", () => {
    const { result } = renderHook(() => useScrollReveal());
    expect(typeof result.current.ref).toBe("function");
    expect(result.current.className).toBe("scroll-reveal");
  });

  it("returns className='' when disabled", () => {
    const { result } = renderHook(() => useScrollReveal({ disabled: true }));
    expect(result.current.className).toBe("");
  });
});

describe("useScrollReveal — IntersectionObserver usage", () => {
  it("does not observe when disabled=true", () => {
    const { result } = renderHook(() => useScrollReveal({ disabled: true }));
    const div = document.createElement("div");
    act(() => { result.current.ref(div); });
    expect(mockObserve).not.toHaveBeenCalled();
  });

  it("observes the element via IntersectionObserver when not disabled", () => {
    const { result } = renderHook(() => useScrollReveal());
    const div = document.createElement("div");
    act(() => { result.current.ref(div); });
    expect(mockObserve).toHaveBeenCalledWith(div);
  });

  it("adds is-visible class when element intersects", () => {
    const { result } = renderHook(() => useScrollReveal());
    const div = document.createElement("div");
    act(() => { result.current.ref(div); });
    act(() => { triggerIntersection(div, true); });
    expect(div.classList.contains("is-visible")).toBe(true);
  });

  it("unobserves the element after it becomes visible (run-once)", () => {
    const { result } = renderHook(() => useScrollReveal());
    const div = document.createElement("div");
    act(() => { result.current.ref(div); });
    act(() => { triggerIntersection(div, true); });
    expect(mockUnobserve).toHaveBeenCalledWith(div);
  });

  it("does not add is-visible when element is not yet intersecting", () => {
    const { result } = renderHook(() => useScrollReveal());
    const div = document.createElement("div");
    act(() => { result.current.ref(div); });
    act(() => { triggerIntersection(div, false); });
    expect(div.classList.contains("is-visible")).toBe(false);
  });

  it("disconnects observer on unmount", () => {
    const { result, unmount } = renderHook(() => useScrollReveal());
    const div = document.createElement("div");
    act(() => { result.current.ref(div); });
    unmount();
    expect(mockDisconnect).toHaveBeenCalled();
  });
});

describe("useScrollReveal — above-the-fold reveal", () => {
  it("animates (is-visible, NOT instant) an in-viewport element on the FIRST page load", () => {
    // Desktop bug regression guard: above-the-fold content must still play its
    // entrance animation on the initial load, not be frozen with reveal-instant.
    __setScrollRevealSettledForTests(false);
    const { result } = renderHook(() => useScrollReveal());
    const div = document.createElement("div");
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    div.getBoundingClientRect = () =>
      ({ top: 10, bottom: 200, left: 0, right: 0, width: 0, height: 190, x: 0, y: 10, toJSON: () => ({}) }) as DOMRect;
    act(() => { result.current.ref(div); });
    expect(div.classList.contains("is-visible")).toBe(true);
    expect(div.classList.contains("reveal-instant")).toBe(false);
    expect(mockObserve).not.toHaveBeenCalled();
  });

  it("reveals an in-viewport element instantly (no fade) after a SPA navigation", () => {
    __setScrollRevealSettledForTests(true);
    const { result } = renderHook(() => useScrollReveal());
    const div = document.createElement("div");
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    div.getBoundingClientRect = () =>
      ({ top: 10, bottom: 200, left: 0, right: 0, width: 0, height: 190, x: 0, y: 10, toJSON: () => ({}) }) as DOMRect;
    act(() => { result.current.ref(div); });
    expect(div.classList.contains("is-visible")).toBe(true);
    expect(div.classList.contains("reveal-instant")).toBe(true);
    expect(mockObserve).not.toHaveBeenCalled();
  });

  it("still observes (animates) an element below the fold at mount", () => {
    const { result } = renderHook(() => useScrollReveal());
    const div = document.createElement("div");
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
    div.getBoundingClientRect = () =>
      ({ top: 1200, bottom: 1400, left: 0, right: 0, width: 0, height: 200, x: 0, y: 1200, toJSON: () => ({}) }) as DOMRect;
    act(() => { result.current.ref(div); });
    expect(div.classList.contains("reveal-instant")).toBe(false);
    expect(mockObserve).toHaveBeenCalledWith(div);
  });
});

describe("useScrollReveal — reduced motion", () => {
  it("immediately adds is-visible when prefersReducedMotion is true", () => {
    Object.defineProperty(window, "matchMedia", {
      value: vi.fn().mockReturnValue({
        matches: true,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
      configurable: true,
      writable: true,
    });

    const { result } = renderHook(() => useScrollReveal());
    const div = document.createElement("div");
    act(() => { result.current.ref(div); });
    expect(div.classList.contains("is-visible")).toBe(true);
    expect(mockObserve).not.toHaveBeenCalled();
  });
});

describe("useScrollReveal — null ref", () => {
  it("handles null node gracefully (no errors)", () => {
    const { result } = renderHook(() => useScrollReveal());
    expect(() => {
      act(() => { result.current.ref(null); });
    }).not.toThrow();
  });
});
