import { describe, it, expect } from "vitest";
import { isDarkColor, resolveFooterTextColors } from "@/lib/public/color-contrast";

// ── isDarkColor ───────────────────────────────────────────────────────────

describe("isDarkColor", () => {
  it("reads a dark hex as dark", () => {
    expect(isDarkColor("#0f172a")).toBe(true);
  });

  it("reads a light hex as light", () => {
    expect(isDarkColor("#ffffff")).toBe(false);
  });

  it("expands a 3-digit hex before checking luminance", () => {
    expect(isDarkColor("#000")).toBe(true);
    expect(isDarkColor("#fff")).toBe(false);
  });

  it("reads an hsl() string by its lightness channel", () => {
    expect(isDarkColor("hsl(222 90% 10%)")).toBe(true);
    expect(isDarkColor("hsl(222 90% 90%)")).toBe(false);
  });

  it("falls back to false (light) for an unrecognized format", () => {
    expect(isDarkColor("not-a-color")).toBe(false);
    expect(isDarkColor("")).toBe(false);
  });
});

// ── resolveFooterTextColors ───────────────────────────────────────────────

describe("resolveFooterTextColors", () => {
  it("produces a valid color-mix() iconBg for an uncustomized bare-HSL default (M-1)", () => {
    // `toCSS("222 90% 53%")` (an uncustomized SDC default token) resolves to
    // "hsl(222 90% 53%)"; the old `${x}26` hex-alpha suffix produced the
    // invalid `"hsl(222 90% 53%)26"`, silently dropping the icon background.
    const colors = resolveFooterTextColors({
      footerBg: "#ffffff",
      text: "#111111",
      secondaryText: "#666666",
      link: "#2563eb",
      primary: "hsl(222 90% 53%)",
    });
    expect(colors.iconBg).toBe("color-mix(in srgb, hsl(222 90% 53%) 15%, transparent)");
  });

  it("wraps an explicit hex override in the same color-mix() form", () => {
    const colors = resolveFooterTextColors({
      footerBg: "#ffffff",
      override: "#ff0000",
      text: "#111111",
      secondaryText: "#666666",
      link: "#2563eb",
      primary: "#000000",
    });
    expect(colors.iconBg).toBe("color-mix(in srgb, #ff0000 15%, transparent)");
  });

  it("uses translucent white for iconBg on a dark footer background", () => {
    const colors = resolveFooterTextColors({
      footerBg: "#0f172a",
      text: "#111111",
      secondaryText: "#666666",
      link: "#2563eb",
      primary: "#000000",
    });
    expect(colors.iconBg).toBe("rgba(255,255,255,0.14)");
  });

  it("lets an explicit override win for heading/body/link/icon on a light background", () => {
    const colors = resolveFooterTextColors({
      footerBg: "#ffffff",
      override: "#ff00ff",
      text: "#111111",
      secondaryText: "#666666",
      link: "#2563eb",
      primary: "#000000",
    });
    expect(colors.heading).toBe("#ff00ff");
    expect(colors.body).toBe("#ff00ff");
    expect(colors.link).toBe("#ff00ff");
    expect(colors.icon).toBe("#ff00ff");
  });

  it("falls back to theme tokens on a light background with no override", () => {
    const colors = resolveFooterTextColors({
      footerBg: "#ffffff",
      text: "#111111",
      secondaryText: "#666666",
      link: "#2563eb",
      primary: "#000000",
    });
    expect(colors.heading).toBe("#111111");
    expect(colors.body).toBe("#666666");
    expect(colors.link).toBe("#2563eb");
    expect(colors.icon).toBe("#000000");
  });
});
