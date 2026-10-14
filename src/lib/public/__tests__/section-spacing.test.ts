import { describe, it, expect } from "vitest";
import {
  bottomPadClass,
  topPadClass,
  fullWidthInsetClass,
  selfPaddedBottomPadClass,
  isSvgDivider,
} from "@/lib/public/section-spacing";

describe("bottomPadClass", () => {
  it("reproduces the historical standard spacing for the default (undefined) value", () => {
    expect(bottomPadClass(undefined)).toBe("pb-8 sm:pb-12 md:pb-16");
    expect(bottomPadClass("default")).toBe("pb-8 sm:pb-12 md:pb-16");
  });

  it("reproduces the historical grid spacing for the grid variant default", () => {
    expect(bottomPadClass(undefined, "grid")).toBe("pb-8 md:pb-12");
    expect(bottomPadClass("default", "grid")).toBe("pb-8 md:pb-12");
  });

  it("collapses the bottom padding to zero for minimal (regardless of variant)", () => {
    expect(bottomPadClass("minimal")).toBe("pb-0");
    expect(bottomPadClass("minimal", "grid")).toBe("pb-0");
  });

  it("opens a big bottom gap for large (same scale in both variants)", () => {
    expect(bottomPadClass("large")).toBe("pb-16 sm:pb-24 md:pb-28");
    expect(bottomPadClass("large", "grid")).toBe("pb-16 sm:pb-24 md:pb-28");
  });
});

describe("topPadClass", () => {
  it("reproduces the historical top padding when not collapsing", () => {
    expect(topPadClass(false)).toBe("pt-8 sm:pt-12 md:pt-16");
    expect(topPadClass(false, "grid")).toBe("pt-8 md:pt-12");
  });

  it("collapses the top padding to zero when the previous section chose minimal", () => {
    expect(topPadClass(true)).toBe("pt-0");
    expect(topPadClass(true, "grid")).toBe("pt-0");
  });

  it("uses a compact inset (not 0, not the full default) for a first boxed block under the navbar", () => {
    expect(topPadClass(false, "standard", true)).toBe("pt-4 sm:pt-6 md:pt-8");
    expect(topPadClass(false, "grid", true)).toBe("pt-4 sm:pt-6 md:pt-8");
  });

  it("lets a collapse win over compact", () => {
    expect(topPadClass(true, "standard", true)).toBe("pt-0");
  });
});

describe("bottomPadClass — boxed (card / card-grid row)", () => {
  it("keeps a compact inset instead of 0 for minimal, so the card never touches the next band", () => {
    expect(bottomPadClass("minimal", "standard", true)).toBe("pb-4 sm:pb-6 md:pb-8");
    expect(bottomPadClass("minimal", "grid", true)).toBe("pb-4 sm:pb-6 md:pb-8");
  });

  it("leaves default and large unchanged", () => {
    expect(bottomPadClass(undefined, "standard", true)).toBe(bottomPadClass(undefined));
    expect(bottomPadClass("large", "grid", true)).toBe(bottomPadClass("large", "grid"));
  });
});

describe("selfPaddedBottomPadClass", () => {
  it("adds no wrapper padding for minimal/default (the hero pads itself)", () => {
    expect(selfPaddedBottomPadClass(undefined)).toBe("pb-0");
    expect(selfPaddedBottomPadClass("default")).toBe("pb-0");
    expect(selfPaddedBottomPadClass("minimal")).toBe("pb-0");
  });

  it("still opens the big gap for an explicit large", () => {
    expect(selfPaddedBottomPadClass("large")).toBe(bottomPadClass("large"));
  });
});

describe("isSvgDivider", () => {
  it("is true only for the in-flow SVG shapes", () => {
    for (const t of ["wave", "slant", "curve", "triangle"]) expect(isSvgDivider(t)).toBe(true);
    for (const t of ["glow", "shadow", "none", undefined, "bogus"]) expect(isSvgDivider(t)).toBe(false);
  });
});

describe("fullWidthInsetClass", () => {
  it("returns no padding (edge-to-edge) only for an explicit none", () => {
    expect(fullWidthInsetClass("none")).toBe("");
  });

  it("defaults to the small inset for an absent/undefined value", () => {
    expect(fullWidthInsetClass(undefined)).toBe("px-4 sm:px-8 md:px-12");
  });

  it("returns the small inset scale", () => {
    expect(fullWidthInsetClass("small")).toBe("px-4 sm:px-8 md:px-12");
  });

  it("returns the large inset scale (still under a card's side padding)", () => {
    expect(fullWidthInsetClass("large")).toBe("px-6 sm:px-16 md:px-32");
  });
});
