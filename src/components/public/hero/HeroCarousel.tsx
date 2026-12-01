/**
 * @file HeroCarousel.tsx
 * @description The page hero's poster carousel (`hero_background_type: "carousel"`).
 *
 * Each slide is a poster that already carries its own title/dates/venue, so it is
 * shown WHOLE (never cropped) and always edge to edge: full width, natural height,
 * with no height cap (a cap letterboxed wide screens with empty side bands). The
 * slides are stacked in one CSS grid cell, so the block takes the height of the
 * tallest poster with no JS measuring (prerender-safe), and only the opacity of the
 * active slide changes (a crossfade).
 *
 * Moves on its own every {@link HERO_CAROUSEL_INTERVAL_MS}, and pauses while the
 * pointer is over it, while a control inside it has focus, and while the tab is
 * hidden. It never moves on its own when the visitor asks for reduced motion.
 * Arrows, dots and a horizontal swipe change the slide by hand. A single poster
 * renders as a plain image with no controls.
 */

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CdnPicture } from "@/components/public/CdnPicture";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t, tf } from "@/lib/public/ui-strings";
import type { HeroSlide } from "@/types";

/** Time each poster stays up before the carousel moves on. */
export const HERO_CAROUSEL_INTERVAL_MS = 6000;

/** Horizontal travel (px) that counts as a swipe. */
const SWIPE_PX = 40;

/** Candidate widths for a full-width poster, snapped onto the variant ladder. */
const SLIDE_WIDTHS = [800, 1200, 1600, 2048, 2560];

/** The slides that can render (an image URL is set). */
export function usableHeroSlides(slides: readonly HeroSlide[] | undefined): HeroSlide[] {
  return (slides ?? []).filter((slide) => typeof slide.image === "string" && slide.image.trim() !== "");
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

interface HeroCarouselProps {
  slides: HeroSlide[];
  /** Alt text for a poster that has none (the page title). */
  fallbackAlt: string;
}

export function HeroCarousel({ slides, fallbackAlt }: HeroCarouselProps) {
  const lang = usePublicLanguageCode();
  const count = slides.length;
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const swipeStartX = useRef<number | null>(null);

  // Slides removed in the editor: keep the index in range.
  const active = count > 0 ? index % count : 0;

  const go = useCallback((next: number) => {
    if (count === 0) return;
    setIndex(((next % count) + count) % count);
  }, [count]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const update = () => { setHidden(document.visibilityState === "hidden"); };
    document.addEventListener("visibilitychange", update);
    return () => { document.removeEventListener("visibilitychange", update); };
  }, []);

  const paused = hovered || focused || hidden;
  useEffect(() => {
    if (count < 2 || paused || prefersReducedMotion()) return;
    // Re-armed on every slide change, so a manual change gives the new slide its full time.
    const timer = window.setTimeout(() => { go(active + 1); }, HERO_CAROUSEL_INTERVAL_MS);
    return () => { window.clearTimeout(timer); };
  }, [active, count, paused, go]);

  if (count === 0) return null;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    swipeStartX.current = e.clientX;
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const start = swipeStartX.current;
    swipeStartX.current = null;
    if (start === null) return;
    const dx = e.clientX - start;
    if (Math.abs(dx) < SWIPE_PX) return;
    go(dx < 0 ? active + 1 : active - 1);
  };

  const multi = count > 1;

  return (
    <div
      className="relative w-full"
      role={multi ? "region" : undefined}
      aria-roledescription={multi ? "carousel" : undefined}
      aria-label={multi ? fallbackAlt : undefined}
      onMouseEnter={() => { setHovered(true); }}
      onMouseLeave={() => { setHovered(false); }}
      onFocus={() => { setFocused(true); }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
    >
      <div
        className="relative grid w-full touch-pan-y select-none"
        onPointerDown={multi ? onPointerDown : undefined}
        onPointerUp={multi ? onPointerUp : undefined}
        onPointerCancel={() => { swipeStartX.current = null; }}
      >
        {slides.map((slide, i) => {
          const isActive = i === active;
          return (
            <div
              key={slide.id}
              data-testid="hero-carousel-slide"
              data-active={isActive ? "true" : "false"}
              role={multi ? "group" : undefined}
              aria-roledescription={multi ? "slide" : undefined}
              aria-label={multi ? tf("chromeGalleryCounter", lang, { current: i + 1, total: count }) : undefined}
              aria-hidden={isActive ? undefined : true}
              className={`[grid-area:1/1] flex items-center justify-center transition-opacity duration-700 ease-in-out motion-reduce:transition-none ${isActive ? "opacity-100" : "pointer-events-none opacity-0"}`}
            >
              <CdnPicture
                url={slide.image}
                widths={SLIDE_WIDTHS}
                displayWidth={2048}
                sizes="100vw"
                alt={slide.alt?.trim() || fallbackAlt}
                loading={i === 0 ? "eager" : "lazy"}
                fetchPriority={i === 0 ? "high" : undefined}
                decoding="async"
                draggable={false}
                className="block h-auto w-full"
              />
            </div>
          );
        })}

        {multi && (
          <>
            <button
              type="button"
              onClick={() => { go(active - 1); }}
              aria-label={t("chromeGalleryPrevious", lang)}
              className="absolute left-2 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:left-4"
            >
              <ChevronLeft className="h-6 w-6" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => { go(active + 1); }}
              aria-label={t("chromeGalleryNext", lang)}
              className="absolute right-2 top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:right-4"
            >
              <ChevronRight className="h-6 w-6" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {multi && (
        <div className="mt-4 flex justify-center gap-1">
          {slides.map((slide, i) => (
            <button
              key={slide.id}
              type="button"
              onClick={() => { go(i); }}
              aria-label={tf("chromeGalleryCounter", lang, { current: i + 1, total: count })}
              aria-current={i === active ? "true" : undefined}
              className="group flex h-8 w-8 items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              <span
                className={`block h-2.5 rounded-full transition-all duration-300 ${i === active ? "w-6 bg-white" : "w-2.5 bg-white/45 group-hover:bg-white/75"} shadow-[0_0_0_1px_rgba(0,0,0,0.3)]`}
              />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
