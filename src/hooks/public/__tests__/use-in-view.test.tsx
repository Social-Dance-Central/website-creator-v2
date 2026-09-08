import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, act } from "@testing-library/react";
import { useInView } from "@/hooks/public/use-in-view";

// IntersectionObserver is not available in jsdom; provide a controllable mock so
// we can drive "element scrolled into view" deterministically.
type IOCallback = (entries: IntersectionObserverEntry[]) => void;

let observerCallback: IOCallback | null = null;
let observedElements: Element[] = [];

const mockObserve = vi.fn((el: Element) => { observedElements.push(el); });
const mockDisconnect = vi.fn(() => { observedElements = []; });

class MockIntersectionObserver {
  constructor(cb: IOCallback) { observerCallback = cb; }
  observe = mockObserve;
  unobserve = vi.fn();
  disconnect = mockDisconnect;
}

function triggerIntersection(isIntersecting: boolean) {
  const el = observedElements[observedElements.length - 1] ?? document.createElement("div");
  observerCallback?.([
    { isIntersecting, target: el, intersectionRatio: isIntersecting ? 1 : 0 } as IntersectionObserverEntry,
  ]);
}

function Harness({ disabled }: { disabled?: boolean } = {}) {
  const { ref, inView } = useInView({ disabled });
  return (
    <div>
      <span data-testid="in-view">{String(inView)}</span>
      <div ref={ref} data-testid="target" />
    </div>
  );
}

beforeEach(() => {
  observerCallback = null;
  observedElements = [];
  mockObserve.mockClear();
  mockDisconnect.mockClear();
  Object.defineProperty(window, "IntersectionObserver", {
    value: MockIntersectionObserver,
    configurable: true,
    writable: true,
  });
});

afterEach(() => { vi.restoreAllMocks(); });

describe("useInView — with IntersectionObserver", () => {
  it("starts out-of-view and observes the target", () => {
    const { getByTestId } = render(<Harness />);
    expect(getByTestId("in-view").textContent).toBe("false");
    expect(mockObserve).toHaveBeenCalled();
  });

  it("flips to in-view (once) when the target intersects, then disconnects", () => {
    const { getByTestId } = render(<Harness />);
    act(() => { triggerIntersection(true); });
    expect(getByTestId("in-view").textContent).toBe("true");
    expect(mockDisconnect).toHaveBeenCalled();
  });

  it("stays out-of-view while the target is not intersecting", () => {
    const { getByTestId } = render(<Harness />);
    act(() => { triggerIntersection(false); });
    expect(getByTestId("in-view").textContent).toBe("false");
  });

  it("does not observe when disabled", () => {
    const { getByTestId } = render(<Harness disabled />);
    expect(getByTestId("in-view").textContent).toBe("false");
    expect(mockObserve).not.toHaveBeenCalled();
  });
});

describe("useInView — no IntersectionObserver", () => {
  it("falls back to in-view immediately when IntersectionObserver is unavailable", () => {
    Object.defineProperty(window, "IntersectionObserver", {
      value: undefined,
      configurable: true,
      writable: true,
    });
    const { getByTestId } = render(<Harness />);
    expect(getByTestId("in-view").textContent).toBe("true");
  });
});

describe("useInView — cleanup", () => {
  it("disconnects the observer on unmount", () => {
    const { unmount } = render(<Harness />);
    unmount();
    expect(mockDisconnect).toHaveBeenCalled();
  });
});
