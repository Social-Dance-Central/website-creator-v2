import { describe, expect, it } from "vitest";
import { contrastRatio, parseRgb, readableTextOn } from "../color-contrast";

describe("contrastRatio / parseRgb", () => {
  it("reads hex and rgb() and gives WCAG ratios", () => {
    expect(parseRgb("#fff")).toEqual([255, 255, 255]);
    expect(parseRgb("rgb(249, 115, 22)")).toEqual([249, 115, 22]);
    expect(parseRgb("hsl(0 0% 0%)")).toBeNull();
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 0);
    expect(contrastRatio("#F97316", "#FFFFFF")).toBeCloseTo(2.8, 1);
    expect(contrastRatio("bogus", "#fff")).toBe(0);
  });
});

describe("readableTextOn", () => {
  it("keeps the theme's button text while it reads", () => {
    expect(readableTextOn("#22C55E", "#052E16", ["#052E16", "#F0FDF4"])).toBe("#052E16");
  });

  it("switches to the palette's colour that reads (Sunset: dark brown on orange, not white)", () => {
    expect(readableTextOn("rgb(249, 115, 22)", "rgb(255, 255, 255)", ["rgb(69, 26, 3)", "rgb(255, 251, 235)"])).toBe("rgb(69, 26, 3)");
  });

  it("falls back to near-black when no palette colour reads (Light Mode's blue)", () => {
    expect(readableTextOn("#3B82F6", "#FFFFFF", ["#1F2937", "#FFFFFF"])).toBe("#111111");
  });

  it("does not switch for a marginal gain (Dark Mode's white on violet)", () => {
    expect(readableTextOn("#8B5CF6", "#FFFFFF", ["#F1F5F9", "#0F172A"])).toBe("#FFFFFF");
  });

  it("gives up on colours it can't read", () => {
    expect(readableTextOn("hsl(0 0% 0%)", "#fff", [])).toBeNull();
  });
});
