/**
 * @file HeroCarousel.tsx
 * @description The page hero's image carousel (`hero_background_type: "carousel"`):
 * the images rotate as the hero BACKGROUND, and the hero's normal layout (logo,
 * title, tagline, info, buttons — each still behind its own show/hide toggle) sits
 * on top of them, exactly as over a single background image.
 *
 * Sizing: the hero spans the full width and is as tall as the FIRST image at that
 * width, so a poster shows whole, edge to edge. An invisible in-flow copy of the
 * first image (same srcset as the visible layer, so the browser fetches it once)
 * sets that height inside a one-cell CSS grid; the layout shares the cell and can
 * still grow it when its content is taller (e.g. a long title on a phone), in which
 * case the images cover-crop like any hero background. No JS measuring, so the
 * prerendered HTML already has the right height.
 *
 * Motion: crossfades every {@link HERO_CAROUSEL_INTERVAL_MS}; pauses while KEYBOARD
 * focus is inside the hero and while the tab is hidden. No hover pause: the hero
 * fills most of the screen, so the pointer is nearly always over it and a hover pause
 * froze the carousel for desktop visitors. Mouse clicks don't pause either (a clicked
 * arrow keeps focus, which would otherwise stop it until the visitor clicked elsewhere);
 * never moves on its own with prefers-reduced-motion. Arrows (from the md breakpoint;
 * on phones they would sit on the hero's buttons), dots and a horizontal swipe change
 * the image by hand. A single image renders with no controls.
 */

import { useCallback, useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { BackgroundMedia } from "@/components/public/BackgroundMedia";
import { CdnPicture } from "@/components/public/CdnPicture";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t, tf } from "@/lib/public/ui-strings";
import type { HeroSlide } from "@/types";

/** Time each image stays up before the carousel moves on. */
export const HERO_CAROUSEL_INTERVAL_MS = 6000;

/** Horizontal travel (px) that counts as a swipe. */
const SWIPE_PX = 40;

/** Same candidate widths as the single-image hero background (HeroBackground). */
const HERO_WIDTHS = [1200, 1600, 2048, 2560];

/** The slides that can render (an image URL is set). */
export function usableHeroSlides(slides: readonly HeroSlide[] | undefined): HeroSlide[] {
  return (slides ?? []).filter((slide) => typeof slide.image === "string" && slide.image.trim() !== "");
}

/** Focus that came from the keyboard (`:focus-visible`), not from a mouse click/tap. */
function isKeyboardFocus(el: EventTarget): boolean {
  if (!(el instanceof Element)) return false;
  try {
    return el.matches(":focus-visible");
  } catch {
    return true; // No :focus-visible support: keep the conservative pause.
  }
}

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

interface HeroCarouselProps {
  slides: HeroSlide[];
  /** Accessible name for the carousel and for an image with no description. */
  fallbackAlt: string;
  /** Hero overlay over the images (0–100), as for a single background image. */
  overlayOpacity: number;
  overlayColor: string;
  /** Hero background blur in px. */
  blur: number;
  /** Renders the hero layout with the given background node (images + controls). */
  children: (backgroundNode: ReactNode) => ReactNode;
}

export function HeroCarousel({
  slides,
  fallbackAlt,
  overlayOpacity,
  overlayColor,
  blur,
  children,
}: HeroCarouselProps) {
  const lang = usePublicLanguageCode();
  const count = slides.length;
  const [index, setIndex] = useState(0);
  const [focused, setFocused] = useState(false);
  const [hidden, setHidden] = useState(false);
  const swipeStartX = useRef<number | null>(null);

  // Images removed in the editor: keep the index in range.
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

  const paused = focused || hidden;
  useEffect(() => {
    if (count < 2 || paused || prefersReducedMotion()) return;
    // Re-armed on every change, so a manual change gives the new image its full time.
    const timer = window.setTimeout(() => { go(active + 1); }, HERO_CAROUSEL_INTERVAL_MS);
    return () => { window.clearTimeout(timer); };
  }, [active, count, paused, go]);

  const first = slides[0];
  if (!first) return null;

  const multi = count > 1;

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

  const backgroundNode = (
    <>
      {slides.map((slide, i) => {
        const isActive = i === active;
        return (
          <div
            key={slide.id}
            data-testid="hero-carousel-slide"
            data-active={isActive ? "true" : "false"}
            role={isActive ? "img" : undefined}
            aria-label={isActive ? (slide.alt?.trim() || fallbackAlt) : undefined}
            aria-hidden={isActive ? undefined : true}
            className={`absolute inset-0 transition-opacity duration-700 ease-in-out motion-reduce:transition-none ${isActive ? "opacity-100" : "opacity-0"}`}
          >
            <BackgroundMedia
              image={slide.image}
              overlayOpacity={overlayOpacity}
              overlayColor={overlayColor}
              blur={blur}
              zoom={blur > 0}
              widths={HERO_WIDTHS}
              displayWidth={2560}
              sizes="100vw"
              eager={i === 0}
              placeholderColor="#1a0a2e"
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
            className="absolute left-2 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:left-4 md:flex"
          >
            <ChevronLeft className="h-6 w-6" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => { go(active + 1); }}
            aria-label={t("chromeGalleryNext", lang)}
            className="absolute right-2 top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:right-4 md:flex"
          >
            <ChevronRight className="h-6 w-6" aria-hidden="true" />
          </button>
          {/* Bottom-right, clear of the hero's centred scroll arrow. */}
          <div className="absolute bottom-2 right-2 z-20 flex gap-1 md:right-4">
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
                  className={`block h-2.5 rounded-full shadow-[0_0_0_1px_rgba(0,0,0,0.3)] transition-all duration-300 ${i === active ? "w-6 bg-white" : "w-2.5 bg-white/45 group-hover:bg-white/75"}`}
                />
              </button>
            ))}
          </div>
        </>
      )}
    </>
  );

  return (
    <div
      className="relative grid w-full touch-pan-y"
      data-testid="hero-carousel"
      role={multi ? "region" : undefined}
      aria-roledescription={multi ? "carousel" : undefined}
      aria-label={multi ? fallbackAlt : undefined}
      onFocus={(e) => { if (isKeyboardFocus(e.target)) setFocused(true); }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
      onPointerDown={multi ? onPointerDown : undefined}
      onPointerUp={multi ? onPointerUp : undefined}
      onPointerCancel={() => { swipeStartX.current = null; }}
    >
      {/* Height setter: the first image at full width, invisible. */}
      <div className="invisible pointer-events-none [grid-area:1/1]" aria-hidden="true" data-testid="hero-carousel-sizer">
        <CdnPicture
          url={first.image}
          widths={HERO_WIDTHS}
          displayWidth={2560}
          sizes="100vw"
          alt=""
          loading="eager"
          decoding="async"
          className="block h-auto w-full"
        />
      </div>
      <div className="relative flex min-w-0 flex-col [grid-area:1/1]">
        {children(backgroundNode)}
      </div>
    </div>
  );
}
