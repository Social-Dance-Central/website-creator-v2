import { describe, it, expect } from "vitest";
import { getBackgroundStyle } from "@/components/public/SectionWrapper";

describe("getBackgroundStyle — gradient", () => {
  it("falls back to the theme gradient vars when both stops are unset (no black)", () => {
    const style = getBackgroundStyle("gradient", undefined, undefined, undefined);
    expect(style.background).toBe("linear-gradient(135deg, var(--primary), var(--gradient-end))");
    // Regression: the old code emitted "transparent, transparent" (renders black).
    expect(style.background).not.toContain("transparent");
  });

  it("falls back per-stop when only one stop is set", () => {
    expect(getBackgroundStyle("gradient", undefined, "#ff0000", undefined).background).toBe(
      "linear-gradient(135deg, #ff0000, var(--gradient-end))",
    );
    expect(getBackgroundStyle("gradient", undefined, undefined, "#00ff00").background).toBe(
      "linear-gradient(135deg, var(--primary), #00ff00)",
    );
  });

  it("uses the explicit hex colors when both stops are set", () => {
    expect(getBackgroundStyle("gradient", undefined, "#ff0000", "#0000ff").background).toBe(
      "linear-gradient(135deg, #ff0000, #0000ff)",
    );
  });

  it("wraps bare HSL triplet stops in hsl()", () => {
    expect(getBackgroundStyle("gradient", undefined, "222 47% 50%", "#0000ff").background).toBe(
      "linear-gradient(135deg, hsl(222 47% 50%), #0000ff)",
    );
  });
});

describe("getBackgroundStyle — image", () => {
  it("returns no inline style — the image is now a <BackgroundMedia> cover layer", () => {
    // The old path stacked a black overlay + a center-cropped url() background;
    // that mechanism is gone, so the image case yields an empty style object.
    expect(getBackgroundStyle("image", undefined, undefined, undefined)).toEqual({});
  });
});
