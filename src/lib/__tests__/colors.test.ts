import { toCSS, hslToHex, hexToHSLValues, isHexColor, normalizeToHSL, toHSLValues } from "@/lib/colors";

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
