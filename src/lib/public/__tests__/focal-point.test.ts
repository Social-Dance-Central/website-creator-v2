import { describe, it, expect } from "vitest";
import {
  focalToObjectPosition,
  normalizeFocal,
  clampFocal,
  CENTER_OBJECT_POSITION,
} from "@/lib/public/focal-point";

describe("focalToObjectPosition", () => {
  it("falls back to center when the focal is missing", () => {
    expect(focalToObjectPosition(undefined)).toBe("50% 50%");
    expect(focalToObjectPosition(null)).toBe("50% 50%");
    expect(CENTER_OBJECT_POSITION).toBe("50% 50%");
  });

  it("maps the corners to 0% / 100%", () => {
    expect(focalToObjectPosition({ x: 0, y: 0 })).toBe("0% 0%");
    expect(focalToObjectPosition({ x: 1, y: 1 })).toBe("100% 100%");
  });

  it("renders an off-center focal as percentages", () => {
    expect(focalToObjectPosition({ x: 0.25, y: 0.4 })).toBe("25% 40%");
  });

  it("clamps out-of-range values into 0–1", () => {
    expect(focalToObjectPosition({ x: -1, y: 2 })).toBe("0% 100%");
  });

  it("keeps at most two decimals (no float noise)", () => {
    expect(focalToObjectPosition({ x: 1 / 3, y: 2 / 3 })).toBe("33.33% 66.67%");
  });

  it("falls back to center for malformed shapes", () => {
    expect(focalToObjectPosition({ x: "a", y: 0.5 })).toBe("50% 50%");
    expect(focalToObjectPosition({ x: Number.NaN, y: 0.5 })).toBe("50% 50%");
    expect(focalToObjectPosition({})).toBe("50% 50%");
    expect(focalToObjectPosition("center")).toBe("50% 50%");
  });
});

describe("normalizeFocal", () => {
  it("returns a clamped point for valid input", () => {
    expect(normalizeFocal({ x: 0.2, y: 0.8 })).toEqual({ x: 0.2, y: 0.8 });
    expect(normalizeFocal({ x: -0.5, y: 5 })).toEqual({ x: 0, y: 1 });
  });

  it("returns undefined for missing/malformed input", () => {
    expect(normalizeFocal(undefined)).toBeUndefined();
    expect(normalizeFocal({ x: 0.5 })).toBeUndefined();
    expect(normalizeFocal({ x: Number.NaN, y: 0.5 })).toBeUndefined();
  });
});

describe("clampFocal", () => {
  it("clamps both axes into 0–1", () => {
    expect(clampFocal({ x: 1.5, y: -0.2 })).toEqual({ x: 1, y: 0 });
    expect(clampFocal({ x: 0.3, y: 0.7 })).toEqual({ x: 0.3, y: 0.7 });
  });
});
