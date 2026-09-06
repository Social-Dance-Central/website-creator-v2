import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import { X, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import { decodeEntities } from "@/lib/public/decode-entities";
import { cdnImage, cdnImageSrcSet, handleImgVariantError } from "@/lib/public/image-cdn";
import { useProgressiveList } from "@/hooks/public/use-progressive-list";
import type { GalleryImage } from "@/types";

interface EnhancedGallerySectionProps {
  images?: unknown[];
  layout?: string;
  columns?: number;
  gap?: string;
  hoverEffect?: string;
  overlayText?: boolean;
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

function normalizeImages(images: unknown[]): GalleryImage[] {
  return images.map((img, index) => {
    if (typeof img === "string") {
      return { url: img, altText: `Gallery image ${String(index + 1)}` };
    }
    const obj = img as Record<string, unknown>;
    return {
      url: typeof obj.url === "string" ? obj.url : "",
      altText:
        typeof obj.altText === "string"
          ? obj.altText
          : `Gallery image ${String(index + 1)}`,
      caption: typeof obj.caption === "string" ? obj.caption : undefined,
      width: typeof obj.width === "number" ? obj.width : undefined,
      height: typeof obj.height === "number" ? obj.height : undefined,
    };
  });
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
  overlayText = false,
  borderEnabled = false,
  borderColor,
  glowEnabled = false,
  glowColor,
  roundness = "md",
  showCaptions = false,
  imageFit = "cover",
  cardColumns,
}: EnhancedGallerySectionProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const preloadedRef = useRef(new Set<string>());
  const stripRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  // Portal the lightbox into the preview <iframe> document (and bind its
  // keys/scroll-lock there) so it stays within the preview pane.
  const previewDoc = usePreviewDocument();

  const normalizedImages = useMemo(() => normalizeImages(images), [images]);

  // Window the vertical layouts (grid/masonry/justified) so huge galleries
  // don't mount every <img> at once; more reveal as the sentinel scrolls in.
  // The strip is a horizontal scroller and is not windowed.
  const { visibleCount, sentinelRef } = useProgressiveList(normalizedImages.length);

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

    const view = previewDoc.defaultView ?? window;
    previewDoc.body.style.overflow = "hidden";
    view.addEventListener("keydown", handleKeyDown);
    return () => {
      view.removeEventListener("keydown", handleKeyDown);
      previewDoc.body.style.overflow = "";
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
    return { boxShadow: `0 0 20px ${gc}4D` };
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
  const effectiveCols = Math.max(2, Math.min(columns, 5));

  const renderImage = (image: GalleryImage, index: number) => {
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
        className={`cursor-pointer group overflow-hidden ${roundnessClass} ${isCover ? "aspect-square" : ""} ${
          hoverEffect === "lift" ? "hover:shadow-xl transition-shadow duration-300" : ""
        }`}
        style={combinedItemStyle}
        onClick={() => { setLightboxIndex(index); }}
        onMouseEnter={() => { handleThumbnailHover(image.url); }}
      >
        <img
          // Display a small resized (WebP/AVIF) variant of R2 images; the
          // lightbox keeps the original URL for full-quality view/download.
          src={cdnImage(image.url, { width: 600 })}
          srcSet={cdnImageSrcSet(image.url, [300, 600, 900]) || undefined}
          sizes="(min-width:1024px) 33vw, 50vw"
          alt={image.altText ?? `Gallery ${String(index + 1)}`}
          title={image.altText}
          loading="lazy"
          decoding="async"
          width={image.width}
          height={image.height}
          className={["w-full", isCover ? "h-full object-cover" : "h-auto", roundnessClass, "transition-[transform] duration-300", imgHoverClass, "block"].join(" ")}
          style={isCover ? undefined : { aspectRatio: ratio }}
          // Block casual right-click/drag saving of the small AVIF thumbnail;
          // the full-quality JPG is downloaded from the lightbox instead.
          draggable={false}
          onContextMenu={(e) => { e.preventDefault(); }}
          // A missing precomputed variant (async job pending / legacy image)
          // recovers once via the Cloudflare runtime transform — never runs
          // when the variant loads fine, so the R2 path stays the free default.
          onError={handleImgVariantError(image.url)}
        />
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
              <img
                // Strip renders at a fixed 360×200; load a matching resized variant.
                src={cdnImage(image.url, { width: 360 })}
                srcSet={cdnImageSrcSet(image.url, [360, 720]) || undefined}
                sizes="360px"
                alt={image.altText ?? `Gallery ${String(index + 1)}`}
                title={image.altText}
                loading="lazy"
                decoding="async"
                width={360}
                height={200}
                className={`h-full transition-[transform] duration-300 ${
                  isCover ? "w-full object-cover" : "w-auto object-contain"
                } ${imgHoverClass}`}
                // Block casual right-click/drag saving of the small AVIF thumbnail.
                draggable={false}
                onContextMenu={(e) => { e.preventDefault(); }}
                onError={handleImgVariantError(image.url)}
              />
              {hoverEffect === "overlay" && (
                <div className="absolute inset-0 bg-black/0 group-hover:bg-black/40 transition-colors duration-300 flex items-center justify-center">
                  <span className="text-white text-sm font-medium opacity-0 group-hover:opacity-100 transition-opacity duration-300">
                    {overlayText ? "View Photo" : ""}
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
          aria-label="Scroll left"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          className="hidden md:flex absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 z-10 w-10 h-10 rounded-full bg-black/60 text-white items-center justify-center opacity-0 group-hover/strip:opacity-100 transition-opacity duration-200 hover:bg-black/80"
          onClick={() => { scrollStrip("right"); }}
          aria-label="Scroll right"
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

    const colArrays: GalleryImage[][] = Array.from({ length: effectiveCols }, () => []);
    const indexArrays: number[][] = Array.from({ length: effectiveCols }, () => []);
    // Slice to the visible window BEFORE distributing into columns so balance
    // stays correct; renderImage still receives the true (global) index.
    normalizedImages.slice(0, visibleCount).forEach((image, index) => {
      const col = index % effectiveCols;
      colArrays[col]?.push(image);
      indexArrays[col]?.push(index);
    });

    return (
      <div className={`grid ${gridClass} ${gapClass}`}>
        {colArrays.map((colImages, colIdx) => (
          <div key={colIdx} className={`grid ${gapClass} content-start`}>
            {colImages.map((image, rowIdx) => {
              const globalIndex = indexArrays[colIdx]?.[rowIdx];
              return renderImage(image, globalIndex ?? 0);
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

  const lightboxContent = lightboxIndex !== null && currentImage && (
    <div
      className="fixed inset-0 z-[9999] bg-black/95 flex items-center justify-center p-4"
      onClick={() => { setLightboxIndex(null); }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <button
        className="absolute top-4 right-4 text-white hover:text-white/80 z-10 p-2"
        onClick={() => { setLightboxIndex(null); }}
        aria-label="Close lightbox"
      >
        <X className="h-8 w-8" />
      </button>

      <div className="absolute top-4 left-4 text-white text-sm z-10 bg-black/50 px-3 py-1 rounded-full">
        {lightboxIndex + 1} of {normalizedImages.length}
      </div>

      {normalizedImages.length > 1 && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute left-4 top-1/2 -translate-y-1/2 text-white hover:bg-white/10 z-10 h-12 w-12"
          onClick={(e) => { e.stopPropagation(); goToPrevious(); }}
          aria-label="Previous image"
        >
          <ChevronLeft className="h-8 w-8" />
        </Button>
      )}

      <figure className="flex flex-col items-center max-w-full max-h-[90dvh]">
        <img
          src={currentImage.url}
          alt={currentImage.altText ?? `Gallery ${String(lightboxIndex + 1)}`}
          title={currentImage.altText}
          className="max-w-full max-h-[80dvh] object-contain rounded-lg"
          onClick={(e) => { e.stopPropagation(); }}
        />
        {currentImage.caption && (
          <figcaption className="mt-4 text-white/90 text-center text-sm max-w-2xl px-4">
            {decodeEntities(currentImage.caption)}
          </figcaption>
        )}
      </figure>

      {normalizedImages.length > 1 && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute right-4 top-1/2 -translate-y-1/2 text-white hover:bg-white/10 z-10 h-12 w-12"
          onClick={(e) => { e.stopPropagation(); goToNext(); }}
          aria-label="Next image"
        >
          <ChevronRight className="h-8 w-8" />
        </Button>
      )}
    </div>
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

      {lightboxIndex !== null && createPortal(lightboxContent, previewDoc.body)}
    </>
  );
}
