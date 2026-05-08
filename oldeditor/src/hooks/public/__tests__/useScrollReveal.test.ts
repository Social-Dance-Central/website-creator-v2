import { renderHook, act } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { useScrollReveal } from "../useScrollReveal";

describe("useScrollReveal", () => {
  let observeCallbacks: Map<Element, IntersectionObserverCallback>;
  let observeMock: ReturnType<typeof vi.fn>;
  let unobserveMock: ReturnType<typeof vi.fn>;
  let disconnectMock: ReturnType<typeof vi.fn>;
  let lastThreshold: number | number[] | undefined;
  let originalIO: typeof IntersectionObserver;

  beforeEach(() => {
    observeCallbacks = new Map();
    observeMock = vi.fn();
    unobserveMock = vi.fn();
    disconnectMock = vi.fn();
    lastThreshold = undefined;
    originalIO = window.IntersectionObserver;

    // Use a proper class so `new IntersectionObserver(...)` works
    class MockIO {
      constructor(
        public callback: IntersectionObserverCallback,
        options?: IntersectionObserverInit,
      ) {
        lastThreshold = options?.threshold;
      }
      observe(el: Element) {
        observeCallbacks.set(el, this.callback);
        observeMock(el);
      }
      unobserve = unobserveMock;
      disconnect = disconnectMock;
      root = null;
      rootMargin = "";
      thresholds: number[] = [];
      takeRecords() { return []; }
    }

    window.IntersectionObserver = MockIO as unknown as typeof IntersectionObserver;
  });

  afterEach(() => {
    window.IntersectionObserver = originalIO;
  });

  it("returns scroll-reveal className when enabled", () => {
    const { result } = renderHook(() => useScrollReveal());
    expect(result.current.className).toBe("scroll-reveal");
  });

  it("returns empty className when disabled", () => {
    const { result } = renderHook(() => useScrollReveal({ disabled: true }));
    expect(result.current.className).toBe("");
  });

  it("creates observer and observes element on ref callback", () => {
    const { result } = renderHook(() => useScrollReveal());
    const el = document.createElement("div");

    act(() => {
      result.current.ref(el);
    });

    expect(observeMock).toHaveBeenCalledWith(el);
  });

  it("does not observe when disabled (preview mode)", () => {
    const { result } = renderHook(() => useScrollReveal({ disabled: true }));
    const el = document.createElement("div");

    act(() => {
      result.current.ref(el);
    });

    expect(observeMock).not.toHaveBeenCalled();
  });

  it("adds is-visible class when entry is intersecting", () => {
    const { result } = renderHook(() => useScrollReveal());
    const el = document.createElement("div");

    act(() => {
      result.current.ref(el);
    });

    const callback = observeCallbacks.get(el)!;
    expect(callback).toBeDefined();

    act(() => {
      callback(
        [{ target: el, isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });

    expect(el.classList.contains("is-visible")).toBe(true);
  });

  it("unobserves after reveal (run-once behavior)", () => {
    const { result } = renderHook(() => useScrollReveal());
    const el = document.createElement("div");

    act(() => {
      result.current.ref(el);
    });

    const callback = observeCallbacks.get(el)!;

    act(() => {
      callback(
        [{ target: el, isIntersecting: true } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });

    expect(unobserveMock).toHaveBeenCalledWith(el);
  });

  it("does not add is-visible when entry is not intersecting", () => {
    const { result } = renderHook(() => useScrollReveal());
    const el = document.createElement("div");

    act(() => {
      result.current.ref(el);
    });

    const callback = observeCallbacks.get(el)!;

    act(() => {
      callback(
        [{ target: el, isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    });

    expect(el.classList.contains("is-visible")).toBe(false);
  });

  it("handles prefers-reduced-motion by showing immediately", () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));

    const { result } = renderHook(() => useScrollReveal());
    const el = document.createElement("div");

    act(() => {
      result.current.ref(el);
    });

    expect(el.classList.contains("is-visible")).toBe(true);
    expect(observeMock).not.toHaveBeenCalled();

    window.matchMedia = originalMatchMedia;
  });

  it("handles missing IntersectionObserver by showing immediately", () => {
    // Set to undefined instead of deleting (property defined via Object.defineProperty)
    (window as any).IntersectionObserver = undefined;

    const { result } = renderHook(() => useScrollReveal());
    const el = document.createElement("div");

    act(() => {
      result.current.ref(el);
    });

    expect(el.classList.contains("is-visible")).toBe(true);
  });

  it("disconnects observer on unmount", () => {
    const { result, unmount } = renderHook(() => useScrollReveal());
    const el = document.createElement("div");

    act(() => {
      result.current.ref(el);
    });

    unmount();

    expect(disconnectMock).toHaveBeenCalled();
  });

  it("uses threshold 0 by default so tall mobile sections always trigger", () => {
    const { result } = renderHook(() => useScrollReveal());
    const el = document.createElement("div");

    act(() => {
      result.current.ref(el);
    });

    expect(lastThreshold).toBe(0);
  });

  it("respects explicit threshold override", () => {
    const { result } = renderHook(() => useScrollReveal({ threshold: 0.5 }));
    const el = document.createElement("div");

    act(() => {
      result.current.ref(el);
    });

    expect(lastThreshold).toBe(0.5);
  });

  it("force-reveals via fallback timer when observer never fires", () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => useScrollReveal({ fallbackMs: 1000 }));
      const el = document.createElement("div");

      act(() => {
        result.current.ref(el);
      });

      expect(el.classList.contains("is-visible")).toBe(false);

      act(() => {
        vi.advanceTimersByTime(1000);
      });

      expect(el.classList.contains("is-visible")).toBe(true);
      expect(disconnectMock).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("clears fallback timer once the observer fires", () => {
    vi.useFakeTimers();
    try {
      const { result } = renderHook(() => useScrollReveal({ fallbackMs: 1000 }));
      const el = document.createElement("div");

      act(() => {
        result.current.ref(el);
      });

      const callback = observeCallbacks.get(el)!;

      // Observer fires before fallback — element should be revealed via observer path.
      act(() => {
        callback(
          [{ target: el, isIntersecting: true } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        );
      });

      expect(el.classList.contains("is-visible")).toBe(true);
      expect(unobserveMock).toHaveBeenCalledWith(el);

      // Reset so we can assert the fallback did NOT double-run.
      el.classList.remove("is-visible");

      act(() => {
        vi.advanceTimersByTime(5000);
      });

      expect(el.classList.contains("is-visible")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
