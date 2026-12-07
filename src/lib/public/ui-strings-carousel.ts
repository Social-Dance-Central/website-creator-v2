/**
 * @file ui-strings-carousel.ts
 * @description Built-in translations for the Image carousel section: the name of its
 * region and the button that stops / restarts its movement. Kept OUT of the shared table
 * behind ./ui-strings.ts on purpose: that table ships in every site's startup bundle,
 * while these strings load only with the carousel's own chunk. Read them through `ct()`.
 * (The arrows and the photo counter reuse the gallery strings of the shared table.)
 *
 * Covers en, es, ca, fr, de, it, pt, nl like ./ui-strings-store.ts; every other
 * language falls back to English.
 */
import { pickLocalized } from "@shared/localized";

const CAROUSEL_UI_STRINGS = {
  carouselRegion: {
    en: "Image carousel", es: "Carrusel de imágenes", ca: "Carrusel d'imatges", fr: "Carrousel d'images",
    de: "Bilderkarussell", it: "Carosello di immagini", pt: "Carrossel de imagens", nl: "Afbeeldingencarrousel",
  },
  carouselPause: {
    en: "Pause the carousel", es: "Pausar el carrusel", ca: "Posa en pausa el carrusel", fr: "Mettre le carrousel en pause",
    de: "Karussell anhalten", it: "Metti in pausa il carosello", pt: "Pausar o carrossel", nl: "Carrousel pauzeren",
  },
  carouselPlay: {
    en: "Play the carousel", es: "Reanudar el carrusel", ca: "Reprèn el carrusel", fr: "Relancer le carrousel",
    de: "Karussell fortsetzen", it: "Riprendi il carosello", pt: "Retomar o carrossel", nl: "Carrousel hervatten",
  },
} as const;

export type CarouselUiStringKey = keyof typeof CAROUSEL_UI_STRINGS;

/** A carousel string in the page language (English fallback). */
export function ct(key: CarouselUiStringKey, lang: string | undefined): string {
  return pickLocalized(CAROUSEL_UI_STRINGS[key], lang);
}
