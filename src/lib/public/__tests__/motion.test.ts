import { afterEach, describe, expect, it, vi } from "vitest";
import { isKeyboardFocus, prefersReducedMotion } from "../motion";

function viewWith(matches: boolean) {
  const matchMedia = vi.fn().mockReturnValue({ matches });
  return { view: { matchMedia } as unknown as Window, matchMedia };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("prefersReducedMotion", () => {
  it("asks the given window", () => {
    const { view, matchMedia } = viewWith(true);
    expect(prefersReducedMotion(view)).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith("(prefers-reduced-motion: reduce)");
    expect(prefersReducedMotion(viewWith(false).view)).toBe(false);
  });

  it("is false where matchMedia does not exist (prerender, old browsers)", () => {
    expect(prefersReducedMotion({} as Window)).toBe(false);
  });

  it("falls back to the global window", () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      writable: true,
      value: vi.fn().mockReturnValue({ matches: true }),
    });
    expect(prefersReducedMotion()).toBe(true);
    expect(prefersReducedMotion(null)).toBe(true);
  });
});

describe("isKeyboardFocus", () => {
  it("is true for :focus-visible only", () => {
    const button = document.createElement("button");
    vi.spyOn(button, "matches").mockImplementation((selector) => selector === ":focus-visible");
    expect(isKeyboardFocus(button)).toBe(true);
    vi.spyOn(button, "matches").mockReturnValue(false);
    expect(isKeyboardFocus(button)).toBe(false);
  });

  it("works for an element of another document (the editor's preview iframe)", () => {
    // Such an element is not an `instanceof` this window's Element.
    const foreign = { matches: (selector: string) => selector === ":focus-visible" };
    expect(isKeyboardFocus(foreign as unknown as EventTarget)).toBe(true);
  });

  it("is false for something that is not an element", () => {
    expect(isKeyboardFocus(null)).toBe(false);
    expect(isKeyboardFocus(window)).toBe(false);
  });

  it("stays on the safe side where :focus-visible is not supported", () => {
    const button = document.createElement("button");
    vi.spyOn(button, "matches").mockImplementation(() => {
      throw new SyntaxError("unsupported selector");
    });
    expect(isKeyboardFocus(button)).toBe(true);
  });
});
