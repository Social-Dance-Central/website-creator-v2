import { describe, expect, it } from "vitest";
import { PASS_STRING_KEYS, tp } from "../ui-strings-pass";

const LANGS = ["es", "ca", "fr", "de", "it", "pt", "nl"];
const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("ui-strings-pass: tp()", () => {
  it("translates, interpolates and falls back to English", () => {
    expect(tp("passTitle", "es")).toBe("Tu pase del festival");
    expect(tp("passCode", "de", { ref: "K7Q-X3M9" })).toBe("Code K7Q-X3M9");
    expect(tp("passTitle", "xx")).toBe("Your festival pass");
    expect(tp("passTitle", "pt-BR")).toBe("O seu passe do festival");
  });

  it.each(PASS_STRING_KEYS)("%s exists in every app language with the same placeholders", (key) => {
    const en = tp(key, "en");
    for (const lang of LANGS) expect(placeholders(tp(key, lang)), `${key} ${lang}`).toEqual(placeholders(en));
  });
});
