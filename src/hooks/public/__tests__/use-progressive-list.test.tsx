import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, act } from "@testing-library/react";
import { useProgressiveList } from "@/hooks/public/use-progressive-list";

// IntersectionObserver is not available in jsdom; provide a controllable mock so
// we can drive "sentinel scrolled into view" deterministically.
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

// Harness mirrors real usage: render a sentinel div while the window is partial.
function Harness({ total, initialBatch, batchStep }: { total: number; initialBatch?: number; batchStep?: number }) {
  const { visibleCount, sentinelRef } = useProgressiveList(total, { initialBatch, batchStep });
  return (
    <div>
      <span data-testid="count">{visibleCount}</span>
      {visibleCount < total && <div ref={sentinelRef} data-testid="sentinel" />}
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

describe("useProgressiveList — initial window", () => {
  it("starts at min(initialBatch, total) for a large list", () => {
    const { getByTestId } = render(<Harness total={1000} initialBatch={60} />);
    expect(getByTestId("count").textContent).toBe("60");
  });

  it("renders everything (and no sentinel) when total <= initialBatch", () => {
    const { getByTestId, queryByTestId } = render(<Harness total={5} initialBatch={60} />);
    expect(getByTestId("count").textContent).toBe("5");
    expect(queryByTestId("sentinel")).toBeNull();
    expect(mockObserve).not.toHaveBeenCalled();
  });
});

describe("useProgressiveList — progressive reveal", () => {
  it("observes the sentinel and reveals another batch when it intersects", () => {
    const { getByTestId } = render(<Harness total={1000} initialBatch={60} batchStep={60} />);
    expect(mockObserve).toHaveBeenCalled();
    act(() => { triggerIntersection(true); });
    expect(getByTestId("count").textContent).toBe("120");
  });

  it("does not grow while the sentinel is not intersecting", () => {
    const { getByTestId } = render(<Harness total={1000} initialBatch={60} batchStep={60} />);
    act(() => { triggerIntersection(false); });
    expect(getByTestId("count").textContent).toBe("60");
  });

  it("caps the count at total", () => {
    const { getByTestId } = render(<Harness total={100} initialBatch={60} batchStep={60} />);
    act(() => { triggerIntersection(true); });
    expect(getByTestId("count").textContent).toBe("100");
  });
});

describe("useProgressiveList — no IntersectionObserver", () => {
  it("renders everything when IntersectionObserver is unavailable", () => {
    Object.defineProperty(window, "IntersectionObserver", {
      value: undefined,
      configurable: true,
      writable: true,
    });
    const { getByTestId } = render(<Harness total={1000} initialBatch={60} />);
    expect(getByTestId("count").textContent).toBe("1000");
  });
});

describe("useProgressiveList — cleanup", () => {
  it("disconnects the observer on unmount", () => {
    const { unmount } = render(<Harness total={1000} initialBatch={60} />);
    unmount();
    expect(mockDisconnect).toHaveBeenCalled();
  });
});
