import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route, useNavigate } from "react-router";
import { PageTransition } from "@/components/public/PageTransition";

function Harness({ durationMs }: { durationMs?: number }) {
  const navigate = useNavigate();
  return (
    <PageTransition durationMs={durationMs}>
      <button onClick={() => { void navigate("/other"); }}>go</button>
      <Routes>
        <Route path="/" element={<span>home</span>} />
        <Route path="/other" element={<span>other</span>} />
      </Routes>
    </PageTransition>
  );
}

// jsdom does not implement Element.animate; provide a spy so the component's
// `typeof el.animate === "function"` guard passes and we can observe calls.
const proto = Element.prototype as unknown as { animate?: unknown };
const originalAnimate = proto.animate;

describe("PageTransition", () => {
  let animateSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    animateSpy = vi.fn();
    proto.animate = animateSpy;
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
    });
  });

  afterEach(() => {
    proto.animate = originalAnimate;
    vi.restoreAllMocks();
  });

  it("does not animate the initial (prerendered) render", () => {
    render(<MemoryRouter initialEntries={["/"]}><Harness /></MemoryRouter>);
    expect(animateSpy).not.toHaveBeenCalled();
  });

  it("fades in on a client-side navigation (opacity 0 -> 1) over the default 800ms", () => {
    const { getByText } = render(<MemoryRouter initialEntries={["/"]}><Harness /></MemoryRouter>);
    fireEvent.click(getByText("go"));
    expect(animateSpy).toHaveBeenCalledTimes(1);
    const [keyframes, options] = animateSpy.mock.calls[0] as [unknown, { duration: number }];
    expect(keyframes).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(options.duration).toBe(800);
  });

  it("uses the provided durationMs (sharp = 400ms)", () => {
    const { getByText } = render(<MemoryRouter initialEntries={["/"]}><Harness durationMs={400} /></MemoryRouter>);
    fireEvent.click(getByText("go"));
    expect(animateSpy).toHaveBeenCalledTimes(1);
    const [, options] = animateSpy.mock.calls[0] as [unknown, { duration: number }];
    expect(options.duration).toBe(400);
  });

  it("does not fade when durationMs is 0 (none)", () => {
    const { getByText } = render(<MemoryRouter initialEntries={["/"]}><Harness durationMs={0} /></MemoryRouter>);
    fireEvent.click(getByText("go"));
    expect(animateSpy).not.toHaveBeenCalled();
  });

  it("respects prefers-reduced-motion (no fade)", () => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
    });
    const { getByText } = render(<MemoryRouter initialEntries={["/"]}><Harness /></MemoryRouter>);
    fireEvent.click(getByText("go"));
    expect(animateSpy).not.toHaveBeenCalled();
  });
});
