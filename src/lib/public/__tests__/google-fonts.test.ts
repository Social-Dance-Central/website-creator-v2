import { describe, it, expect } from "vitest";
import { googleFontsHref, sanitizeFontFamily, themeFontsToLoad } from "../google-fonts";

describe("google-fonts", () => {
  it("sanitizes free-typed family names", () => {
    expect(sanitizeFontFamily("  Exo   2 ")).toBe("Exo 2");
    expect(sanitizeFontFamily("Orbitron');}body{x:url(evil)")).toBe("Orbitronbodyxurlevil");
    expect(sanitizeFontFamily("Noto-Sans")).toBe("Noto-Sans");
  });

  it("skips the editor's preloaded defaults and dedupes", () => {
    expect(themeFontsToLoad("Outfit", "Inter")).toEqual([]);
    expect(themeFontsToLoad("Orbitron", "Exo 2")).toEqual(["Orbitron", "Exo 2"]);
    expect(themeFontsToLoad("Lato", "Lato")).toEqual(["Lato"]);
    expect(themeFontsToLoad(undefined, "Inter")).toEqual([]);
  });

  it("builds the css2 stylesheet URL", () => {
    expect(googleFontsHref([])).toBeNull();
    expect(googleFontsHref(["Orbitron", "Exo 2"])).toBe(
      "https://fonts.googleapis.com/css2?family=Orbitron:wght@400;500;600;700&family=Exo+2:wght@400;500;600;700&display=swap",
    );
  });
});
