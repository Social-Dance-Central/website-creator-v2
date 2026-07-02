import { describe, it, expect } from "vitest";
import { SUPPORTED_LANGUAGES, getLanguageByCode } from "@/lib/public/languages";

describe("SUPPORTED_LANGUAGES", () => {
  it("contains at least one entry", () => {
    expect(SUPPORTED_LANGUAGES.length).toBeGreaterThan(0);
  });

  it("every language has required fields: code, name, nativeName, flag", () => {
    for (const lang of SUPPORTED_LANGUAGES) {
      expect(lang.code).toBeTruthy();
      expect(lang.name).toBeTruthy();
      expect(lang.nativeName).toBeTruthy();
      expect(lang.flag).toBeTruthy();
    }
  });

  it("includes English with code 'en'", () => {
    const english = SUPPORTED_LANGUAGES.find((l) => l.code === "en");
    expect(english).toBeDefined();
    expect(english!.name).toBe("English");
  });

  it("includes Spanish with code 'es'", () => {
    const spanish = SUPPORTED_LANGUAGES.find((l) => l.code === "es");
    expect(spanish).toBeDefined();
    expect(spanish!.name).toBe("Spanish");
  });

  it("contains no duplicate codes", () => {
    const codes = SUPPORTED_LANGUAGES.map((l) => l.code);
    const uniqueCodes = new Set(codes);
    expect(uniqueCodes.size).toBe(codes.length);
  });

  it("Catalan has a flagImage (sub-national language)", () => {
    const catalan = SUPPORTED_LANGUAGES.find((l) => l.code === "ca");
    expect(catalan).toBeDefined();
    expect(catalan!.flagImage).toBeTruthy();
  });
});

describe("getLanguageByCode", () => {
  it("returns the matching language for a known code", () => {
    const lang = getLanguageByCode("fr");
    expect(lang).toBeDefined();
    expect(lang!.code).toBe("fr");
    expect(lang!.name).toBe("French");
  });

  it("returns undefined for an unknown code", () => {
    expect(getLanguageByCode("xx")).toBeUndefined();
  });

  it("returns undefined for an empty string", () => {
    expect(getLanguageByCode("")).toBeUndefined();
  });

  it("is case-sensitive and does not match uppercase code", () => {
    expect(getLanguageByCode("EN")).toBeUndefined();
  });

  it("returns the correct language for 'de'", () => {
    const lang = getLanguageByCode("de");
    expect(lang!.name).toBe("German");
  });
});
