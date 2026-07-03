import { describe, it, expect } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useVideoFallback } from "@/hooks/public/use-video-fallback";

describe("useVideoFallback: initial state", () => {
  it("returns failed=false when no failure has occurred", () => {
    const { result } = renderHook(() => useVideoFallback("https://cdn.test/v.mp4"));
    expect(result.current.failed).toBe(false);
  });

  it("returns failed=false when src is null", () => {
    const { result } = renderHook(() => useVideoFallback(null));
    expect(result.current.failed).toBe(false);
  });

  it("returns failed=false when src is undefined", () => {
    const { result } = renderHook(() => useVideoFallback(undefined));
    expect(result.current.failed).toBe(false);
  });
});

describe("useVideoFallback: onFail latch", () => {
  it("sets failed=true when onFail is called for the current src", () => {
    const { result } = renderHook(() => useVideoFallback("https://cdn.test/v.mp4"));

    act(() => {
      result.current.onFail();
    });

    expect(result.current.failed).toBe(true);
  });

  it("returns failed=false after src changes even if previous src failed", () => {
    let src = "https://cdn.test/v1.mp4";
    const { result, rerender } = renderHook(() => useVideoFallback(src));

    act(() => {
      result.current.onFail();
    });
    expect(result.current.failed).toBe(true);

    // Swap to a different URL
    src = "https://cdn.test/v2.mp4";
    rerender();

    expect(result.current.failed).toBe(false);
  });

  it("onFail callback is stable when src does not change", () => {
    const { result, rerender } = renderHook(() =>
      useVideoFallback("https://cdn.test/v.mp4"),
    );
    const firstOnFail = result.current.onFail;
    rerender();
    expect(result.current.onFail).toBe(firstOnFail);
  });

  it("onFail callback changes when src changes", () => {
    let src = "https://cdn.test/v1.mp4";
    const { result, rerender } = renderHook(() => useVideoFallback(src));
    const firstOnFail = result.current.onFail;

    src = "https://cdn.test/v2.mp4";
    rerender();

    expect(result.current.onFail).not.toBe(firstOnFail);
  });
});

describe("useVideoFallback: null/undefined src after failure", () => {
  it("failed stays false when src is null and onFail is called", () => {
    // onFail latches failedSrc to null; failed = !!src && failedSrc===src → false
    const { result } = renderHook(() => useVideoFallback(null));
    act(() => {
      result.current.onFail();
    });
    expect(result.current.failed).toBe(false);
  });
});
