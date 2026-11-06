import { render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  APP_FOOTER_OFFSET_BOTTOM,
  APP_FOOTER_OFFSET_VAR,
  appFooterOffsetPadding,
  useAppFooterOffset,
  visibleFooterHeight,
} from "../app-footer-offset";

describe("visibleFooterHeight", () => {
  it("is the part of the footer inside the viewport", () => {
    expect(visibleFooterHeight({ top: 760, bottom: 844 }, 844)).toBe(84); // fully on screen at the bottom
    expect(visibleFooterHeight({ top: 800, bottom: 884 }, 844)).toBe(44); // half scrolled in
    expect(visibleFooterHeight({ top: 900, bottom: 984 }, 844)).toBe(0); // below the fold
    expect(visibleFooterHeight({ top: -100, bottom: -16 }, 844)).toBe(0); // scrolled past
  });
});

describe("card positioning helpers", () => {
  it("sit cards on the footer offset and drop the safe-area padding the footer already has", () => {
    expect(APP_FOOTER_OFFSET_BOTTOM).toBe(`var(${APP_FOOTER_OFFSET_VAR}, 0px)`);
    expect(appFooterOffsetPadding("12px")).toBe(
      `max(12px, calc(env(safe-area-inset-bottom, 0px) - var(${APP_FOOTER_OFFSET_VAR}, 0px)))`,
    );
  });
});

type Rect = { top: number; bottom: number };

function Footer({ rect }: { rect: Rect | (() => Rect) }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useAppFooterOffset(el);
  return (
    <footer
      ref={(node) => {
        if (node) {
          node.getBoundingClientRect = () => {
            const r = typeof rect === "function" ? rect() : rect;
            return { ...r, left: 0, right: 390, width: 390, height: r.bottom - r.top, x: 0, y: r.top, toJSON: () => ({}) };
          };
        }
        setEl(node);
      }}
    />
  );
}

/** Captures requestAnimationFrame callbacks so a test flushes the throttled frame itself. */
function manualFrames() {
  const queue: FrameRequestCallback[] = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
    queue.push(cb);
    return queue.length;
  });
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);
  return {
    pending: () => queue.length,
    flush: () => {
      for (const cb of queue.splice(0)) cb(0);
    },
  };
}

/** A ResizeObserver stand-in that records what it observes and lets the test fire it. */
function fakeResizeObserver() {
  const observed: Element[] = [];
  let fire: () => void = () => undefined;
  class FakeObserver {
    constructor(cb: () => void) {
      fire = cb;
    }
    observe(target: Element) {
      observed.push(target);
    }
    disconnect() {}
    unobserve() {}
  }
  vi.stubGlobal("ResizeObserver", FakeObserver);
  return { observed, fire: () => { fire(); } };
}

const offset = () => document.documentElement.style.getPropertyValue(APP_FOOTER_OFFSET_VAR);

describe("useAppFooterOffset", () => {
  afterEach(() => {
    document.documentElement.style.removeProperty(APP_FOOTER_OFFSET_VAR);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("publishes the footer's visible height on mount and removes it on unmount", () => {
    vi.stubGlobal("innerHeight", 844);
    const view = render(<Footer rect={{ top: 760, bottom: 844 }} />);
    expect(offset()).toBe("84px");
    view.unmount();
    expect(offset()).toBe("");
  });

  it("is 0 while the footer is below the fold, so the cards stay on the screen edge", () => {
    vi.stubGlobal("innerHeight", 844);
    render(<Footer rect={{ top: 1200, bottom: 1284 }} />);
    expect(offset()).toBe("0px");
  });

  it("re-measures on scroll, once per frame, and leaves an unchanged value alone (TEST-REGR-7)", () => {
    vi.stubGlobal("innerHeight", 844);
    const frames = manualFrames();
    let rect: Rect = { top: 1200, bottom: 1284 };
    render(<Footer rect={() => rect} />);
    expect(offset()).toBe("0px");

    rect = { top: 800, bottom: 884 };
    window.dispatchEvent(new Event("scroll"));
    window.dispatchEvent(new Event("scroll"));
    expect(frames.pending()).toBe(1); // throttled to one frame
    expect(offset()).toBe("0px"); // not before the frame
    frames.flush();
    expect(offset()).toBe("44px");

    // A scroll inside any scroller (captured) counts too.
    rect = { top: 760, bottom: 844 };
    document.body.dispatchEvent(new Event("scroll"));
    frames.flush();
    expect(offset()).toBe("84px");

    // The same value is not written again.
    const setProperty = vi.spyOn(document.documentElement.style, "setProperty");
    window.dispatchEvent(new Event("scroll"));
    frames.flush();
    expect(setProperty).not.toHaveBeenCalled();
  });

  it("re-measures on resize", () => {
    vi.stubGlobal("innerHeight", 844);
    const frames = manualFrames();
    render(<Footer rect={{ top: 760, bottom: 844 }} />);
    expect(offset()).toBe("84px");
    vi.stubGlobal("innerHeight", 800); // e.g. the browser's toolbar came back
    window.dispatchEvent(new Event("resize"));
    frames.flush();
    expect(offset()).toBe("40px");
  });

  it("observes the footer AND the page body, so content loading above the footer re-measures it (APP-CONSIST-13)", () => {
    vi.stubGlobal("innerHeight", 844);
    const frames = manualFrames();
    const resize = fakeResizeObserver();
    let rect: Rect = { top: 760, bottom: 844 };
    render(<Footer rect={() => rect} />);
    expect(resize.observed).toContain(document.body);
    expect(resize.observed.some((el) => el.tagName === "FOOTER")).toBe(true);
    rect = { top: 1100, bottom: 1184 }; // a hero image loaded and pushed the footer down
    resize.fire();
    frames.flush();
    expect(offset()).toBe("0px");
  });
});
