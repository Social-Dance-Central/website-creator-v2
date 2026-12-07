import { describe, expect, it } from "vitest";
import { ct } from "../ui-strings-carousel";

describe("ui-strings-carousel", () => {
  it("returns the string in the page language", () => {
    expect(ct("carouselRegion", "es")).toBe("Carrusel de imágenes");
    expect(ct("carouselPause", "nl")).toBe("Carrousel pauzeren");
    expect(ct("carouselPlay", "fr")).toBe("Relancer le carrousel");
  });

  it("falls back to the base language, then to English", () => {
    expect(ct("carouselPause", "pt-BR")).toBe("Pausar o carrossel");
    expect(ct("carouselPause", "ja")).toBe("Pause the carousel");
    expect(ct("carouselRegion", undefined)).toBe("Image carousel");
  });
});
