import { toCssColor } from "@shared/css-color";
import { toCSS, hslToHex, hexToHSLValues, isHexColor, normalizeToHSL, toHSLValues, sanitizeHex, withAlpha } from "@/lib/colors";

describe("toCSS", () => {
  it("returns hex colors unchanged", () => {
    expect(toCSS("#3B82F6")).toBe("#3B82F6");
  });

  it("wraps HSL string in hsl()", () => {
    expect(toCSS("222 47% 50%")).toBe("hsl(222 47% 50%)");
  });

  it("returns transparent for empty string", () => {
    expect(toCSS("")).toBe("transparent");
  });

  it("returns transparent for non-string", () => {
    expect(toCSS(null)).toBe("transparent");
    expect(toCSS(undefined)).toBe("transparent");
  });

  it("passes through rgb()/rgba()/hsl()/hsla() calls unchanged", () => {
    expect(toCSS("rgb(59, 130, 246)")).toBe("rgb(59, 130, 246)");
    expect(toCSS("rgba(59, 130, 246, 0.5)")).toBe("rgba(59, 130, 246, 0.5)");
    expect(toCSS("hsl(222, 47%, 50%)")).toBe("hsl(222, 47%, 50%)");
    expect(toCSS("hsla(222, 47%, 50%, 0.5)")).toBe("hsla(222, 47%, 50%, 0.5)");
  });

  it("passes through a named color unchanged", () => {
    expect(toCSS("tomato")).toBe("tomato");
  });

  it("falls back to transparent for an unsafe css function call", () => {
    expect(toCSS("url(javascript:alert(1))")).toBe("transparent");
    expect(toCSS("rgb(1,2,3); background: red")).toBe("transparent");
  });

  it("falls back to transparent for an invalid hex", () => {
    expect(toCSS("#12345")).toBe("transparent");
  });
});

describe("hslToHex / hexToHSLValues round-trip", () => {
  it("converts a known hex to HSL values", () => {
    const hsl = hexToHSLValues("#ff0000");
    expect(hsl).toBe("0 100% 50%");
  });

  it("converts HSL back to hex roughly", () => {
    const hex = hslToHex("0 100% 50%");
    expect(hex.toLowerCase()).toBe("#ff0000");
  });

  it("round-trips a neutral grey", () => {
    const hsl = hexToHSLValues("#808080");
    const hex = hslToHex(hsl);
    expect(hex.toLowerCase()).toBe("#808080");
  });
});

describe("isHexColor", () => {
  it("returns true for 6-digit hex", () => {
    expect(isHexColor("#3B82F6")).toBe(true);
  });

  it("returns true for 3-digit hex", () => {
    expect(isHexColor("#fff")).toBe(true);
  });

  it("returns false for HSL string", () => {
    expect(isHexColor("222 47% 50%")).toBe(false);
  });
});

describe("normalizeToHSL", () => {
  it("converts hex to HSL", () => {
    const result = normalizeToHSL("#ff0000", "0 0% 0%");
    expect(result).toBe("0 100% 50%");
  });

  it("returns value as-is when already HSL", () => {
    expect(normalizeToHSL("222 47% 50%", "0 0% 0%")).toBe("222 47% 50%");
  });

  it("returns fallback when undefined", () => {
    expect(normalizeToHSL(undefined, "0 0% 0%")).toBe("0 0% 0%");
  });
});

describe("sanitizeHex", () => {
  it("lowercases a valid 6-digit hex", () => {
    expect(sanitizeHex("#3B82F6")).toBe("#3b82f6");
  });

  it("expands a 3-digit hex to 6 digits", () => {
    expect(sanitizeHex("#f0a")).toBe("#ff00aa");
  });

  it("adds a missing leading hash", () => {
    expect(sanitizeHex("3b82f6")).toBe("#3b82f6");
  });

  it("trims surrounding whitespace", () => {
    expect(sanitizeHex("  #FFFFFF  ")).toBe("#ffffff");
  });

  it("returns null for empty string (so the swatch can fall back)", () => {
    expect(sanitizeHex("")).toBeNull();
  });

  it("returns null for undefined / null", () => {
    expect(sanitizeHex(undefined)).toBeNull();
    expect(sanitizeHex(null)).toBeNull();
  });

  it("returns null for a partial / invalid hex", () => {
    expect(sanitizeHex("#12")).toBeNull();
    expect(sanitizeHex("#12345")).toBeNull();
    expect(sanitizeHex("#nothex")).toBeNull();
  });

  it("returns null for an HSL token", () => {
    expect(sanitizeHex("222 47% 50%")).toBeNull();
  });
});

describe("withAlpha", () => {
  it("blends a bare HSL triplet toward transparent via color-mix (the case the hex-suffix idiom broke)", () => {
    expect(withAlpha("0 0% 100%", 94)).toBe("color-mix(in srgb, hsl(0 0% 100%) 94%, transparent)");
  });

  it("blends a hex color toward transparent via color-mix", () => {
    expect(withAlpha("#3B82F6", 20)).toBe("color-mix(in srgb, #3B82F6 20%, transparent)");
  });
});

describe("toHSLValues", () => {
  it("converts hex to HSL values", () => {
    expect(toHSLValues("#ff0000")).toBe("0 100% 50%");
  });

  it("returns HSL string unchanged", () => {
    expect(toHSLValues("222 47% 50%")).toBe("222 47% 50%");
  });

  it("returns undefined for undefined input", () => {
    expect(toHSLValues(undefined)).toBeUndefined();
  });
});

describe("toCSS is the shared sanitiser (server/shared/css-color.ts), not a copy", () => {
  // The export's <style> and the app identity use toCssColor; toCSS must be exactly that with "transparent".
  const CASES = [
    "#3B82F6", "#fff", "#11223344", "  #112233  ", "rgb(1, 2, 3)", "rgba(1 2 3 / 50%)", "HSL(210deg 50% 40%)",
    "rebeccapurple", "25 33% 95%",
    "#fff;}body{background:url(evil)}", "red;}", "url(https://evil.test/x.png)", "rgb(1,2,3);color:red", "rgb(url(x))",
    "hsl(1 2% 3%) )", "expression(alert(1))", "#12", "#12345", "red blue", "var(--x)", "calc(1px)", "rgb(1,2,a)", "", "   ",
  ];
  it.each(CASES)("agrees with toCssColor(value, 'transparent') on %j", (input) => {
    expect(toCSS(input)).toBe(toCssColor(input, "transparent"));
  });

  it("is transparent for non-strings", () => {
    for (const value of [undefined, null, 12, {}, []]) expect(toCSS(value)).toBe("transparent");
  });
});
