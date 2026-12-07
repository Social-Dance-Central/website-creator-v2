/**
 * @file ImageCarouselSection.tsx
 * @description The Image carousel section: a strip of photos or posters that moves
 * sideways and never ends, modelled on a dance school's poster strip (a Wix Pro Gallery
 * in its "Slider" layout).
 *
 * LOOK. All photos share one height (set per section for desktop and for phones, and
 * never taller than the screen under the navbar). With fit "whole" each photo is as wide
 * as its own shape, so a poster is never cropped; with fit "tiles" every photo is an
 * equal cropped tile. A photo is never wider than the strip itself.
 *
 * MOVEMENT (`use-carousel-motion.ts`). "steps": every `interval` seconds the next photo
 * slides to the middle. "continuous": the strip glides at a constant speed (one photo
 * per `interval` seconds on average). Either way to the left or to the right, with
 * previous / next arrows, drag and swipe. It holds still while the tab is hidden, the
 * strip is off screen, keyboard focus is inside, the viewer is open, the visitor pressed
 * Pause, or (optional) a mouse is over it; it never moves on its own with
 * prefers-reduced-motion. No hover pause by default: a tall strip is nearly always under
 * the pointer, and a hover pause made the hero carousel look frozen.
 *
 * CLICK. A photo with a link is a real `<a>` (same link fields and resolver as the Image
 * section). A photo without one opens the shared full-screen viewer.
 *
 * THE LOOP. The photos are followed by copies of the first ones (`cloneCount`). The
 * copies are hidden from assistive technology and from the Tab order, but stay
 * clickable: to a sighted visitor a copy is just the next photo.
 *
 * Prerender-safe: the first render is the photos flush left with a fixed number of
 * copies; measuring and movement start in effects.
 */

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CdnPicture } from "@/components/public/CdnPicture";
import { GalleryLightbox } from "@/components/public/GalleryLightbox";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { useCarouselMotion } from "@/hooks/public/use-carousel-motion";
import { useCtaAnchorProps } from "@/lib/public/cta-link";
import {
  CAROUSEL_FALLBACK_RATIO,
  CAROUSEL_RADIUS_PX,
  CAROUSEL_TILE_RATIO,
  carouselImageSizes,
  resolveCarouselSettings,
  storedRatio,
  toCarouselImages,
  type CarouselImage,
  type CarouselSettings,
} from "@/lib/public/image-carousel";
import { t, tf } from "@/lib/public/ui-strings";
import { ct } from "@/lib/public/ui-strings-carousel";
import type { Section } from "@/types";

interface ImageCarouselSectionProps {
  images?: unknown[];
  movement?: string;
  imageFit?: string;
  tileShape?: string;
  /** Seconds per photo. */
  interval?: number;
  direction?: string;
  /** Strip height in px on desktop / on phones. */
  height?: number;
  heightMobile?: number;
  /** Space between photos in px. */
  gap?: number;
  roundness?: string;
  showArrows?: boolean;
  autoplay?: boolean;
  pauseOnHover?: boolean;
  /** All sections: a photo's "go to page or section" link resolves against them. */
  sections?: Section[];
  /** First block under the navbar (hero replacement): its first photos load at once. */
  bleed?: boolean;
}

/** Candidate widths for a photo's `srcset` (snapped to the variant ladder by CdnPicture). */
const IMAGE_WIDTHS = [400, 600, 900, 1200, 1600, 2048];

/** Photos loaded eagerly when the strip is the first thing on the page. */
const EAGER_PHOTOS = 3;

const ARROW_CLASS =
  "absolute top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-colors hover:bg-black/65 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

interface CarouselSlideProps {
  image: CarouselImage;
  /** Position of the photo among the real photos. */
  index: number;
  total: number;
  /** A copy that only exists to close the loop. */
  clone: boolean;
  /** Width / height of the slide box. */
  ratio: number;
  settings: CarouselSettings;
  eager: boolean;
  /** Report the photo's real shape once loaded (only when its size is not stored). */
  measure: boolean;
  lang: string;
  sections?: Section[];
  onOpen: (index: number) => void;
  onNaturalSize: (url: string, img: HTMLImageElement) => void;
}

function CarouselSlide({
  image,
  index,
  total,
  clone,
  ratio,
  settings,
  eager,
  measure,
  lang,
  sections,
  onOpen,
  onNaturalSize,
}: CarouselSlideProps) {
  // Real anchor (scroll / external / internal); the editor preview intercepts the click.
  const anchor = useCtaAnchorProps(image.linkType, image.linkTarget, sections);
  // The focus ring is drawn by ::after, ABOVE the photo: an inset ring on the control
  // itself is painted under its content, so the photo would hide it. White with a dark
  // inner edge, so it shows on a light and on a dark photo.
  const interactiveClass =
    "relative block h-full w-full cursor-pointer p-0 outline-none after:pointer-events-none after:absolute after:inset-0 focus-visible:after:shadow-[inset_0_0_0_3px_#fff,inset_0_0_0_6px_rgb(0_0_0_/_0.7)]";

  const picture = (
    <CdnPicture
      url={image.url}
      widths={IMAGE_WIDTHS}
      displayWidth={900}
      sizes={carouselImageSizes(ratio, settings)}
      // A copy is hidden from assistive technology: no second reading of the description.
      alt={clone ? "" : image.label}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
      data-carousel-measure={measure ? image.url : undefined}
      onLoad={measure ? (e) => { onNaturalSize(image.url, e.currentTarget); } : undefined}
      className={`block h-full w-full ${settings.fit === "tiles" ? "object-cover" : "object-contain"}`}
    />
  );

  return (
    <div
      data-carousel-index={index}
      data-carousel-clone={clone ? "true" : undefined}
      role={clone ? undefined : "group"}
      aria-roledescription={clone ? undefined : "slide"}
      aria-label={clone ? undefined : tf("chromeGalleryCounter", lang, { current: index + 1, total })}
      aria-hidden={clone ? true : undefined}
      className="relative h-full max-w-[var(--ic-vw,100vw)] shrink-0 overflow-hidden"
      style={{ aspectRatio: String(ratio), borderRadius: `${String(CAROUSEL_RADIUS_PX[settings.roundness])}px` }}
    >
      {anchor ? (
        <a {...anchor} draggable={false} tabIndex={clone ? -1 : undefined} className={interactiveClass}>
          {picture}
        </a>
      ) : (
        <button
          type="button"
          tabIndex={clone ? -1 : undefined}
          onClick={() => { onOpen(index); }}
          className={interactiveClass}
        >
          {picture}
        </button>
      )}
    </div>
  );
}

export default function ImageCarouselSection({
  images: rawImages,
  movement,
  imageFit,
  tileShape,
  interval,
  direction,
  height,
  heightMobile,
  gap,
  roundness,
  showArrows,
  autoplay,
  pauseOnHover,
  sections,
  bleed = false,
}: ImageCarouselSectionProps) {
  const lang = usePublicLanguageCode();
  const settings = useMemo(
    () =>
      resolveCarouselSettings({
        movement,
        fit: imageFit,
        tileShape,
        interval,
        direction,
        height,
        heightMobile,
        gap,
        roundness,
        showArrows,
        autoplay,
        pauseOnHover,
      }),
    [movement, imageFit, tileShape, interval, direction, height, heightMobile, gap, roundness, showArrows, autoplay, pauseOnHover],
  );
  const images = useMemo(() => toCarouselImages(rawImages, lang), [rawImages, lang]);

  if (images.length === 0) {
    return <p className="text-muted-foreground">No images added yet</p>;
  }
  // The strip is its own component so that everything it sets up on mount (the size and
  // visibility observers) is set up when the first photo arrives. In the editor a new
  // carousel starts empty: as one component, those effects would have run against the
  // placeholder and never again.
  return <CarouselStrip images={images} settings={settings} lang={lang} sections={sections} bleed={bleed} />;
}

interface CarouselStripProps {
  /** At least one photo. */
  images: CarouselImage[];
  settings: CarouselSettings;
  lang: string;
  sections?: Section[];
  bleed: boolean;
}

function CarouselStrip({ images, settings, lang, sections, bleed }: CarouselStripProps) {
  const count = images.length;

  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [userPaused, setUserPaused] = useState(false);
  // Real shapes of photos stored without a size, read once each has loaded (by URL).
  const [loadedRatios, setLoadedRatios] = useState<Record<string, number>>({});

  const ratios = useMemo(
    () =>
      images.map((image) =>
        settings.fit === "tiles"
          ? CAROUSEL_TILE_RATIO[settings.tileShape]
          : (storedRatio(image) ?? loadedRatios[image.url] ?? CAROUSEL_FALLBACK_RATIO),
      ),
    [images, settings.fit, settings.tileShape, loadedRatios],
  );

  // Everything that can change where a photo sits: the motion hook re-measures on it.
  const layoutKey = [
    images.map((image) => image.id).join(","),
    ratios.map((ratio) => ratio.toFixed(4)).join(","),
    String(settings.height),
    String(settings.heightMobile),
    String(settings.gap),
  ].join("|");

  const motion = useCarouselMotion({
    count,
    movement: settings.movement,
    direction: settings.direction,
    interval: settings.interval,
    gap: settings.gap,
    autoplay: settings.autoplay,
    pauseOnHover: settings.pauseOnHover,
    paused: userPaused || lightboxIndex !== null,
    layoutKey,
  });
  const { trackRef, viewportRef } = motion;

  const noteNaturalSize = useCallback((url: string, img: HTMLImageElement) => {
    if (!(img.naturalWidth > 0) || !(img.naturalHeight > 0)) return;
    const ratio = img.naturalWidth / img.naturalHeight;
    setLoadedRatios((known) => (known[url] === ratio ? known : { ...known, [url]: ratio }));
  }, []);

  // A photo that finished loading before React attached `onLoad` (prerendered page,
  // cached image) never fires it: read those once after mount and after each change.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    track.querySelectorAll<HTMLImageElement>("img[data-carousel-measure]").forEach((img) => {
      const url = img.dataset.carouselMeasure;
      if (url && img.complete) noteNaturalSize(url, img);
    });
  }, [trackRef, layoutKey, noteNaturalSize]);

  // The strip's own width, so a photo is never wider than it (a wide photo on a phone,
  // a carousel inside a card). Before it is known, the screen width stands in.
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const view = (viewport.ownerDocument.defaultView ?? window) as Window & { ResizeObserver?: typeof ResizeObserver };
    const update = () => {
      const width = viewport.clientWidth;
      // No width yet (the section sits in a hidden container): leave the screen-width
      // fallback in place rather than clamping every photo to 0 px.
      if (width > 0) viewport.style.setProperty("--ic-vw", `${String(width)}px`);
      else viewport.style.removeProperty("--ic-vw");
    };
    update();
    if (typeof view.ResizeObserver !== "function") return;
    const observer = new view.ResizeObserver(update);
    observer.observe(viewport);
    return () => { observer.disconnect(); };
  }, [viewportRef]);

  const multi = count > 1;
  const slides = [
    ...images.map((image, index) => ({ image, index, clone: false, key: `${image.id}:${String(index)}` })),
    ...Array.from({ length: multi ? motion.cloneCount : 0 }, (_, position) => {
      const index = position % count;
      return { image: images[index], index, clone: true, key: `clone:${String(position)}` };
    }),
  ];

  const vars = {
    "--ic-h": `${String(settings.height)}px`,
    "--ic-h-m": `${String(settings.heightMobile)}px`,
  } as CSSProperties;

  return (
    <>
      <div
        {...motion.rootProps}
        role="region"
        aria-roledescription="carousel"
        aria-label={ct("carouselRegion", lang)}
        data-testid="image-carousel"
        data-movement={settings.movement}
        className="relative w-full"
        style={vars}
      >
        {multi && settings.autoplay && (
          // Reachable by keyboard and screen reader before the photos; shown only while focused.
          <button
            type="button"
            onClick={() => { setUserPaused((value) => !value); }}
            className="pointer-events-none absolute left-2 top-2 z-20 rounded-full bg-black/70 px-3 py-2 text-sm text-white opacity-0 focus-visible:pointer-events-auto focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {ct(userPaused ? "carouselPlay" : "carouselPause", lang)}
          </button>
        )}

        <div
          ref={viewportRef}
          {...motion.viewportProps}
          data-testid="image-carousel-viewport"
          className="relative h-[var(--ic-h-m)] max-h-[calc(100svh_-_var(--nav-offset,4rem))] w-full touch-pan-y touch-pinch-zoom select-none overflow-hidden md:h-[var(--ic-h)]"
        >
          <div
            ref={trackRef}
            data-testid="image-carousel-track"
            className={`relative flex h-full w-max will-change-transform ${multi ? "" : "mx-auto"}`}
            style={{ gap: `${String(settings.gap)}px` }}
          >
            {slides.map(({ image, index, clone, key }) =>
              image ? (
                <CarouselSlide
                  key={key}
                  image={image}
                  index={index}
                  total={count}
                  clone={clone}
                  ratio={ratios[index] ?? CAROUSEL_FALLBACK_RATIO}
                  settings={settings}
                  eager={bleed && !clone && index < EAGER_PHOTOS}
                  measure={settings.fit === "whole" && storedRatio(image) === undefined}
                  lang={lang}
                  sections={sections}
                  onOpen={setLightboxIndex}
                  onNaturalSize={noteNaturalSize}
                />
              ) : null,
            )}
          </div>
        </div>

        {multi && settings.showArrows && (
          <>
            <button
              type="button"
              onClick={motion.previous}
              aria-label={t("chromeGalleryPrevious", lang)}
              className={`${ARROW_CLASS} left-2 md:left-4`}
            >
              <ChevronLeft className="h-6 w-6" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={motion.next}
              aria-label={t("chromeGalleryNext", lang)}
              className={`${ARROW_CLASS} right-2 md:right-4`}
            >
              <ChevronRight className="h-6 w-6" aria-hidden="true" />
            </button>
          </>
        )}
      </div>
      {/* A sibling, not a child, of the strip: React events bubble through a portal to its
          React parent, so focus and hover inside the viewer would otherwise count as focus
          and hover on the strip (and a hover could never end once the viewer closed). */}
      <GalleryLightbox images={images} index={lightboxIndex} onIndexChange={setLightboxIndex} />
    </>
  );
}
