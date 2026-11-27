import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { X, ChevronLeft, ChevronRight, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import { decodeEntities } from "@/lib/public/decode-entities";
import { CdnPicture } from "@/components/public/CdnPicture";
import { useProgressiveList } from "@/hooks/public/use-progressive-list";
import type { GalleryImage } from "@/types";
import { distributeMasonryColumns, normalizeGalleryImages } from "@/lib/public/gallery";
import { withAlpha } from "@/lib/colors";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { APP_Z } from "@/components/public/app-layers";
import { t, tf } from "@/lib/public/ui-strings";

interface EnhancedGallerySectionProps {
  images?: unknown[];
  layout?: string;
  columns?: number;
  gap?: string;
  hoverEffect?: string;
  /** Owner-authored label shown over an image on hover (hoverEffect="overlay").
   *  Already language-resolved by the translation merge — NEVER routed through
   *  ui-strings, and never defaulted to an English string. Blank = no label. */
  overlayText?: string;
  borderEnabled?: boolean;
  borderColor?: string;
  glowEnabled?: boolean;
  glowColor?: string;
  roundness?: string;
  showCaptions?: boolean;
  imageFit?: string;
  /** Cards in the card-grid row (2/3/4) when rendered inside one; undefined when full-width. */
  cardColumns?: number;
}

const GAP_CLASSES: Record<string, string> = {
  tight: "gap-1",
  normal: "gap-2 sm:gap-3 md:gap-4",
  wide: "gap-4 sm:gap-6 md:gap-8",
};

const ROUNDNESS_CLASSES: Record<string, string> = {
  none: "rounded-none",
  sm: "rounded-sm",
  md: "rounded-md",
  lg: "rounded-lg",
  full: "rounded-xl",
};

/** Masonry's responsive grid tracks: Tailwind sm/md/lg/xl → 2/3/4/5 columns (1 below sm). */
const MASONRY_BREAKPOINTS_PX = [640, 768, 1024, 1280];
const MASONRY_MAX_COLS = MASONRY_BREAKPOINTS_PX.length + 1;

/**
 * How many masonry columns the responsive grid currently shows in `view` (the
 * preview iframe's window in the editor). The column divs must match the grid's
 * track count — rendering 3 column divs into a 2-track grid wraps the 3rd column
 * under the 1st and leaves an empty band beside it. SSG-safe: starts at the max
 * (desktop markup) and narrows in an effect; no matchMedia (prerender/jsdom) →
 * stays at the max.
 */
function useMasonryViewportColumns(view: Window | null, enabled: boolean): number {
  const [cols, setCols] = useState(MASONRY_MAX_COLS);
  useEffect(() => {
    if (!enabled || !view || typeof view.matchMedia !== "function") return;
    const queries = MASONRY_BREAKPOINTS_PX.map((px) => view.matchMedia(`(min-width: ${String(px)}px)`));
    const update = () => { setCols(1 + queries.filter((q) => q.matches).length); };
    update();
    for (const q of queries) q.addEventListener("change", update);
    return () => { for (const q of queries) q.removeEventListener("change", update); };
  }, [view, enabled]);
  return cols;
}

function getHoverClasses(hoverEffect: string): string {
  switch (hoverEffect) {
    case "zoom": return "group-hover:scale-110";
    case "lift": return "group-hover:-translate-y-1";
    default: return "";
  }
}

export default function EnhancedGallerySection({
  images = [],
  layout = "strip",
  columns = 3,
  gap = "normal",
  hoverEffect = "zoom",
  overlayText = "",
  borderEnabled = false,
  borderColor,
  glowEnabled = false,
  glowColor,
  roundness = "md",
  showCaptions = false,
  imageFit = "cover",
  cardColumns,
}: EnhancedGallerySectionProps) {
  const lang = usePublicLanguageCode();
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [activeVideoIndex, setActiveVideoIndex] = useState<number | null>(null);
  const lastPointerTypeRef = useRef<string>("mouse");
  const preloadedRef = useRef(new Set<string>());
  const stripRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  // The lightbox is a modal Base UI dialog (focus moved in, trapped and restored, the page
  // behind inert) on the app layer scale, portalled into the page's themed root in the preview
  // <iframe> document (keys and scroll lock bound there too) so it stays within the preview pane.
  const previewDoc = usePreviewDocument();

  const normalizedImages = useMemo(() => normalizeGalleryImages(images, lang), [images, lang]);

  // Window the vertical layouts (grid/masonry/justified) so huge galleries
  // don't mount every <img> at once; more reveal as the sentinel scrolls in.
  // The strip is a horizontal scroller and is not windowed.
  const { visibleCount, sentinelRef } = useProgressiveList(normalizedImages.length);
  const masonryViewportCols = useMasonryViewportColumns(previewDoc.defaultView, layout === "masonry");

  const preloadImage = useCallback((url: string) => {
    if (!url || preloadedRef.current.has(url)) return;
    preloadedRef.current.add(url);
    const img = new Image();
    img.src = url;
  }, []);

  useEffect(() => {
    if (lightboxIndex === null) return;
    const offsets = [-1, 0, 1, 2];
    for (const offset of offsets) {
      const idx = (lightboxIndex + offset + normalizedImages.length) % normalizedImages.length;
      const imgUrl = normalizedImages[idx]?.url;
      if (imgUrl) preloadImage(imgUrl);
    }
  }, [lightboxIndex, normalizedImages, preloadImage]);

  const handleThumbnailHover = useCallback(
    (url: string) => { preloadImage(url); },
    [preloadImage],
  );

  useEffect(() => {
    if (lightboxIndex === null) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxIndex(null);
      } else if (e.key === "ArrowLeft") {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + normalizedImages.length) % normalizedImages.length,
        );
      } else if (e.key === "ArrowRight") {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % normalizedImages.length,
        );
      }
    };

    // Scroll locking is handled by the modal Dialog (Base UI) itself. We must
    // not also write body.style.overflow here: two independent owners of the
    // same style race on close and can leave the page stuck with overflow
    // hidden (unscrollable) after the lightbox is dismissed.
    const view = previewDoc.defaultView ?? window;
    view.addEventListener("keydown", handleKeyDown);
    return () => {
      view.removeEventListener("keydown", handleKeyDown);
    };
  }, [lightboxIndex, normalizedImages.length, previewDoc]);

  const goToPrevious = useCallback(() => {
    setLightboxIndex(prev =>
      prev === null ? null : (prev - 1 + normalizedImages.length) % normalizedImages.length,
    );
  }, [normalizedImages.length]);

  const goToNext = useCallback(() => {
    setLightboxIndex(prev =>
      prev === null ? null : (prev + 1) % normalizedImages.length,
    );
  }, [normalizedImages.length]);

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  }, []);

  const handleTouchEnd = useCallback(
    (e: React.TouchEvent) => {
      if (!touchStartRef.current) return;
      const touch = e.changedTouches[0];
      if (!touch) return;
      const dx = touch.clientX - touchStartRef.current.x;
      const dy = touch.clientY - touchStartRef.current.y;
      touchStartRef.current = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        if (dx > 0) goToPrevious();
        else goToNext();
      }
    },
    [goToNext, goToPrevious],
  );

  const scrollStrip = (direction: "left" | "right") => {
    if (!stripRef.current) return;
    stripRef.current.scrollBy({
      left: direction === "left" ? -stripRef.current.clientWidth : stripRef.current.clientWidth,
      behavior: "smooth",
    });
  };

  const itemStyle = useMemo((): React.CSSProperties => {
    if (!glowEnabled) return {};
    const gc = glowColor ?? "var(--primary)";
    return { boxShadow: `0 0 20px ${withAlpha(gc, 30)}` };
  }, [glowEnabled, glowColor]);

  const borderStyleObj = useMemo((): React.CSSProperties => {
    if (!borderEnabled) return {};
    return {
      borderWidth: "2px",
      borderStyle: "solid",
      borderColor: borderColor ?? "var(--primary)",
    };
  }, [borderEnabled, borderColor]);

  const combinedItemStyle = useMemo(
    () => ({ ...itemStyle, ...borderStyleObj }),
    [itemStyle, borderStyleObj],
  );

  if (!normalizedImages.length) {
    return <p className="text-muted-foreground">No images added yet</p>;
  }

  const safeGap = gap in GAP_CLASSES ? gap : "normal";
  const gapClass: string = GAP_CLASSES[safeGap] ?? GAP_CLASSES.normal ?? "";
  const safeRoundness = roundness in ROUNDNESS_CLASSES ? roundness : "md";
  const roundnessClass: string = ROUNDNESS_CLASSES[safeRoundness] ?? ROUNDNESS_CLASSES.md ?? "";
  const imgHoverClass = getHoverClasses(hoverEffect);
  const isCover = imageFit === "cover";
  // "portrait" = uniform 3:4 cards with the figure anchored to the bottom and a
  // name plate — for tall cut-out artwork (artist line-ups) whose varying
  // ratios leave ragged rows under "contain".
  const isPortrait = imageFit === "portrait";
  const accent = glowColor ?? "var(--primary)";
  const effectiveCols = Math.max(2, Math.min(columns, 5));

  // Portrait cards with a video: a mouse plays it on hover; touch (no hover)
  // plays it on the first tap and opens the lightbox on the second.
  const handlePortraitClick = (image: GalleryImage, index: number) => {
    if (image.videoUrl && lastPointerTypeRef.current !== "mouse" && activeVideoIndex !== index) {
      setActiveVideoIndex(index);
      return;
    }
    setLightboxIndex(index);
  };

  const renderPortraitCard = (image: GalleryImage, index: number) => (
    <figure
      key={index}
      className={`cursor-pointer group relative flex flex-col overflow-hidden ${roundnessClass} ${
        hoverEffect === "lift" ? "hover:shadow-xl transition-shadow duration-300" : ""
      }`}
      style={{
        border: `1px solid ${withAlpha(accent, 25)}`,
        background: `radial-gradient(ellipse 70% 45% at 50% 88%, ${withAlpha(accent, 22)}, transparent 70%)`,
        ...combinedItemStyle,
      }}
      onPointerDown={(e) => { lastPointerTypeRef.current = e.pointerType; }}
      onPointerEnter={(e) => {
        handleThumbnailHover(image.url);
        if (e.pointerType === "mouse" && image.videoUrl) setActiveVideoIndex(index);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType === "mouse") setActiveVideoIndex((prev) => (prev === index ? null : prev));
      }}
      onClick={() => { handlePortraitClick(image, index); }}
    >
      <div className="relative aspect-[3/4] overflow-hidden">
        <CdnPicture
          url={image.url}
          displayWidth={600}
          widths={[300, 600, 900]}
          sizes="(min-width:1024px) 33vw, 50vw"
          alt={image.altText ?? tf("chromeGalleryImage", lang, { n: index + 1 })}
          title={image.altText}
          loading="lazy"
          decoding="async"
          width={image.width}
          height={image.height}
          className={["w-full h-full object-contain object-bottom pt-2 px-1 transition-[transform] duration-300", imgHoverClass, "block"].join(" ")}
          style={{ filter: "drop-shadow(0 6px 10px rgb(0 0 0 / 0.5))" }}
          draggable={false}
          onContextMenu={(e) => { e.preventDefault(); }}
        />
        {image.videoUrl && activeVideoIndex === index && (
          // Mounted only while active so a line-up of clips never preloads.
          // Fades in once frames are playing so the still never flashes black.
          <video
            src={image.videoUrl}
            autoPlay
            muted
            loop
            playsInline
            aria-hidden="true"
            className="absolute inset-0 w-full h-full object-cover opacity-0 transition-opacity duration-300"
            onPlaying={(e) => { e.currentTarget.style.opacity = "1"; }}
          />
        )}
        {image.videoUrl && activeVideoIndex !== index && (
          <span
            aria-hidden="true"
            className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/50 text-white"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
          </span>
        )}
      </div>
      {showCaptions && image.caption && (
        <figcaption
          className="px-2 py-2.5 text-center text-xs sm:text-sm font-bold uppercase tracking-[0.14em] truncate"
          style={{
            fontFamily: "var(--font-heading)",
            borderTop: `1px solid ${withAlpha(accent, 30)}`,
            textShadow: `0 0 6px ${withAlpha(accent, 60)}, 0 0 16px ${withAlpha(accent, 30)}`,
          }}
        >
          {decodeEntities(image.caption)}
        </figcaption>
      )}
    </figure>
  );

  const renderImage = (image: GalleryImage, index: number) => {
    if (isPortrait) return renderPortraitCard(image, index);
    // In non-cover mode the image is `w-full h-auto`, so without a reserved box
    // it collapses to ~0px before load — then every off-screen image lands in
    // the browser's lazy viewport window and all requests fire at once. Reserve
    // the height via aspect-ratio (from the known dims, else square) so native
    // `loading="lazy"` can actually defer off-screen images. Cover mode already
    // reserves space through the `aspect-square` container.
    const ratio = image.width && image.height ? `${String(image.width)} / ${String(image.height)}` : "1 / 1";
    return (
      <div
        key={index}
        className={`cursor-pointer group relative overflow-hidden ${roundnessClass} ${isCover ? "aspect-square" : ""} ${
          hoverEffect === "lift" ? "hover:shadow-xl transition-shadow duration-300" : ""
        }`}
        style={combinedItemStyle}
        onClick={() => { setLightboxIndex(index); }}
        onMouseEnter={() => { handleThumbnailHover(image.url); }}
      >
        <CdnPicture
          // Display small resized AVIF/WebP variants of R2 images; the lightbox
          // keeps the original URL for full-quality view/download. A missing
          // precomputed variant (async job pending / legacy image) recovers once
          // via the Cloudflare runtime transform (CdnPicture's onError) — never
          // runs when the variant loads fine, so the R2 path stays the free default.
          url={image.url}
          displayWidth={600}
          widths={[300, 600, 900]}
          sizes="(min-width:1024px) 33vw, 50vw"
          alt={image.altText ?? tf("chromeGalleryImage", lang, { n: index + 1 })}
          title={image.altText}
          loading="lazy"
          decoding="async"
          width={image.width}
          height={image.height}
          className={["w-full", isCover ? "h-full object-cover" : "h-auto", roundnessClass, "transition-[transform] duration-300", imgHoverClass, "block"].join(" ")}
          style={isCover ? undefined : { aspectRatio: ratio }}
          // Block casual right-click/drag saving of the small thumbnail;
          // the full-quality JPG is downloaded from the lightbox instead.
          draggable={false}
          onContextMenu={(e) => { e.preventDefault(); }}
        />
        {showCaptions && image.caption && (
          <div className="absolute bottom-0 left-0 right-0 bg-black/60 px-2 py-1">
            <p className="text-white text-xs truncate">{decodeEntities(image.caption)}</p>
          </div>
        )}
      </div>
    );
  };

  const renderStrip = () => {
    const stripGap = gap === "tight" ? "gap-1" : gap === "wide" ? "gap-4" : "gap-2";
    return (
      <div className="relative group/strip">
        <style>{`.enhanced-gallery-strip::-webkit-scrollbar { display: none; }`}</style>
        <div
          ref={stripRef}
          className={`enhanced-gallery-strip flex ${stripGap} overflow-x-auto`}
          style={{ scrollSnapType: "x mandatory", scrollbarWidth: "none" }}
        >
          {normalizedImages.map((image, index) => (
            <figure
              key={index}
              className={`relative flex-shrink-0 overflow-hidden cursor-pointer group transition-[transform,box-shadow] duration-300 ${roundnessClass} ${
                hoverEffect === "lift" ? "hover:shadow-xl" : ""
              }`}
              style={{
                scrollSnapAlign: "start",
                height: "200px",
                width: isCover ? "360px" : "auto",
                ...combinedItemStyle,
                backgroundColor: "#1a1a2e",
              }}
              onClick={() => { setLightboxIndex(index); }}
              onMouseEnter={() => { handleThumbnailHover(image.url); }}
            >
              <CdnPicture
                // Strip renders at a fixed 360×200; load matching resized variants.
                url={image.url}
                displayWidth={360}
                widths={[360, 720]}
                sizes="360px"
                alt={image.altText ?? tf("chromeGalleryImage", lang, { n: index + 1 })}
                title={image.altText}
                loading="lazy"
                decoding="async"
                width={360}
                height={200}
                className={`h-full transition-[transform] duration-300 ${
                  isCover ? "w-full object-cover" : "w-auto object-contain"
                } ${imgHoverClass}`}
                // Block casual right-click/drag saving of the small thumbnail.
                draggable={false}
                onContextMenu={(e) => { e.preventDefault(); }}
              />
              {hoverEffect === "overlay" && (
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors duration-300 flex items-center justify-center">
                  <span className="text-white text-sm font-medium opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                    {overlayText}
                  </span>
                </div>
              )}
              {hoverEffect === "glow" && (
                <div
                  className="absolute inset-0 rounded-[inherit] opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none"
                  style={{ boxShadow: `inset 0 0 0 3px ${glowColor ?? "var(--primary)"}` }}
                />
              )}
              {showCaptions && image.caption && (
                <div className="absolute bottom-0 left-0 right-0 bg-black/60 px-2 py-1">
                  <p className="text-white text-xs truncate">{decodeEntities(image.caption)}</p>
                </div>
              )}
            </figure>
          ))}
        </div>
        <button
          className="hidden md:flex absolute left-0 top-1/2 -translate-y-1/2 -translate-x-1/2 z-10 w-10 h-10 rounded-full bg-black/60 text-white items-center justify-center opacity-0 group-hover/strip:opacity-100 transition-opacity duration-200 hover:bg-black/80"
          onClick={() => { scrollStrip("left"); }}
          aria-label={t("chromeGalleryScrollLeft", lang)}
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          className="hidden md:flex absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 z-10 w-10 h-10 rounded-full bg-black/60 text-white items-center justify-center opacity-0 group-hover/strip:opacity-100 transition-opacity duration-200 hover:bg-black/80"
          onClick={() => { scrollStrip("right"); }}
          aria-label={t("chromeGalleryScrollRight", lang)}
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
    );
  };

  const renderMasonry = () => {
    const gridColMap: Record<number, string> = {
      2: "grid-cols-1 sm:grid-cols-2",
      3: "grid-cols-1 sm:grid-cols-2 md:grid-cols-3",
      4: "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4",
      5: "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5",
    };
    const gridClass: string = gridColMap[effectiveCols] ?? "grid-cols-1 sm:grid-cols-2 md:grid-cols-3";

    // One column div per grid track actually shown at this viewport width (see
    // useMasonryViewportColumns), each image placed in the shortest column.
    // Slice to the visible window BEFORE distributing; the slice is a prefix of
    // the full array, so the indices are already the true (global) ones.
    const renderedCols = Math.min(effectiveCols, masonryViewportCols);
    const columnIndices = distributeMasonryColumns(
      normalizedImages.slice(0, visibleCount),
      renderedCols,
      isCover || isPortrait,
    );

    return (
      <div className={`grid ${gridClass} ${gapClass}`}>
        {columnIndices.map((indices, colIdx) => (
          <div key={colIdx} className={`grid ${gapClass} content-start`}>
            {indices.map((globalIndex) => {
              const image = normalizedImages[globalIndex];
              return image ? renderImage(image, globalIndex) : null;
            })}
          </div>
        ))}
      </div>
    );
  };

  const renderGrid = () => {
    const inCardGrid = cardColumns != null;
    const effCols = inCardGrid ? Math.min(effectiveCols, 2) : effectiveCols;
    const gridColMap: Record<number, string> = {
      2: "grid-cols-2",
      3: "grid-cols-2 sm:grid-cols-3",
      4: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4",
      5: "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5",
    };
    // card-quarter cards shrink to ~25% at lg — drop to a single column there.
    const gridClass: string =
      inCardGrid && cardColumns >= 4
        ? "grid-cols-2 lg:grid-cols-1"
        : (gridColMap[effCols] ?? "grid-cols-2 sm:grid-cols-3");
    return (
      <div className={`grid ${gridClass} ${gapClass}`}>
        {normalizedImages.slice(0, visibleCount).map((image, index) => renderImage(image, index))}
      </div>
    );
  };

  const renderJustified = () => {
    const baseWidth = (250 * 3) / 2;
    return (
      <div className={`flex flex-wrap ${gapClass}`}>
        {normalizedImages.slice(0, visibleCount).map((image, index) => (
          <div key={index} style={{ flexGrow: baseWidth, flexBasis: `${String(baseWidth)}px` }}>
            {renderImage(image, index)}
          </div>
        ))}
      </div>
    );
  };

  const currentImage = lightboxIndex !== null ? normalizedImages[lightboxIndex] : null;

  const counter = lightboxIndex !== null ? tf("chromeGalleryCounter", lang, { current: lightboxIndex + 1, total: normalizedImages.length }) : "";
  const lightboxContent = lightboxIndex !== null && currentImage && (
    <Dialog.Popup
      data-gallery-lightbox=""
      aria-label={currentImage.altText || counter}
      className={`fixed inset-0 ${APP_Z.dialog} bg-black/95 flex items-center justify-center p-4 outline-none`}
      onClick={() => { setLightboxIndex(null); }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <button
        className="absolute top-4 right-4 text-white hover:text-white/80 z-10 p-2"
        onClick={() => { setLightboxIndex(null); }}
        aria-label={t("chromeGalleryClose", lang)}
      >
        <X className="h-8 w-8" />
      </button>

      <div className="absolute top-4 left-4 text-white text-sm z-10 bg-black/50 px-3 py-1 rounded-full">
        {counter}
      </div>

      {normalizedImages.length > 1 && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute left-4 top-1/2 -translate-y-1/2 text-white hover:bg-white/10 z-10 h-12 w-12"
          onClick={(e) => { e.stopPropagation(); goToPrevious(); }}
          aria-label={t("chromeGalleryPrevious", lang)}
        >
          <ChevronLeft className="h-8 w-8" />
        </Button>
      )}

      <figure className="flex flex-col items-center max-w-full max-h-[90dvh]">
        <img
          src={currentImage.url}
          alt={currentImage.altText ?? tf("chromeGalleryImage", lang, { n: lightboxIndex + 1 })}
          title={currentImage.altText}
          className={`max-w-full ${currentImage.description ? "max-h-[50dvh]" : "max-h-[80dvh]"} object-contain rounded-lg`}
          onClick={(e) => { e.stopPropagation(); }}
        />
        {(currentImage.caption || currentImage.description) && (
          <figcaption
            className="mt-4 text-white/90 text-center text-sm max-w-2xl px-4 overflow-y-auto"
            onClick={(e) => { if (currentImage.description) e.stopPropagation(); }}
          >
            {currentImage.caption && (
              <span
                className={currentImage.description ? "block text-base font-bold uppercase tracking-[0.12em] text-white" : undefined}
                style={currentImage.description ? { fontFamily: "var(--font-heading)" } : undefined}
              >
                {decodeEntities(currentImage.caption)}
              </span>
            )}
            {currentImage.description && (
              <span className="mt-2 block whitespace-pre-line text-left sm:text-center leading-relaxed">
                {decodeEntities(currentImage.description)}
              </span>
            )}
          </figcaption>
        )}
      </figure>

      {normalizedImages.length > 1 && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute right-4 top-1/2 -translate-y-1/2 text-white hover:bg-white/10 z-10 h-12 w-12"
          onClick={(e) => { e.stopPropagation(); goToNext(); }}
          aria-label={t("chromeGalleryNext", lang)}
        >
          <ChevronRight className="h-8 w-8" />
        </Button>
      )}
    </Dialog.Popup>
  );

  return (
    <>
      {layout === "strip" && renderStrip()}
      {layout === "masonry" && renderMasonry()}
      {layout === "grid" && renderGrid()}
      {layout === "justified" && renderJustified()}

      {layout !== "strip" && visibleCount < normalizedImages.length && (
        <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />
      )}

      <Dialog.Root open={lightboxIndex !== null} onOpenChange={(open) => { if (!open) setLightboxIndex(null); }}>
        <Dialog.Portal container={lightboxIndex === null ? undefined : (previewDoc.querySelector<HTMLElement>("[data-theme-root]") ?? previewDoc.body)}>
          {lightboxContent}
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
