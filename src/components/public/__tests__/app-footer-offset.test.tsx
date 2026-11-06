import { render } from "@testing-library/react";
import { useRef } from "react";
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

function Footer({ rect }: { rect: { top: number; bottom: number } }) {
  const ref = useRef<HTMLElement>(null);
  useAppFooterOffset(ref);
  return (
    <footer
      ref={(el) => {
        ref.current = el;
        if (el) el.getBoundingClientRect = () => ({ ...rect, left: 0, right: 390, width: 390, height: rect.bottom - rect.top, x: 0, y: rect.top, toJSON: () => ({}) });
      }}
    />
  );
}

describe("useAppFooterOffset", () => {
  afterEach(() => { document.documentElement.style.removeProperty(APP_FOOTER_OFFSET_VAR); });

  it("publishes the footer's visible height on mount and removes it on unmount", () => {
    vi.stubGlobal("innerHeight", 844);
    const view = render(<Footer rect={{ top: 760, bottom: 844 }} />);
    expect(document.documentElement.style.getPropertyValue(APP_FOOTER_OFFSET_VAR)).toBe("84px");
    view.unmount();
    expect(document.documentElement.style.getPropertyValue(APP_FOOTER_OFFSET_VAR)).toBe("");
    vi.unstubAllGlobals();
  });

  it("is 0 while the footer is below the fold, so the cards stay on the screen edge", () => {
    vi.stubGlobal("innerHeight", 844);
    render(<Footer rect={{ top: 1200, bottom: 1284 }} />);
    expect(document.documentElement.style.getPropertyValue(APP_FOOTER_OFFSET_VAR)).toBe("0px");
    vi.unstubAllGlobals();
  });
});
