import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import { X, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GalleryImage } from "@/types/page";

interface EnhancedGallerySectionProps {
  images?: string[] | GalleryImage[];
  layout?: "strip" | "masonry" | "grid" | "justified";
  columns?: 2 | 3 | 4 | 5;
  gap?: "tight" | "normal" | "wide";
  hoverEffect?: "zoom" | "lift" | "glow" | "overlay";
  overlayText?: string;
  borderEnabled?: boolean;
  borderColor?: string;
  glowEnabled?: boolean;
  glowColor?: string;
  roundness?: "none" | "sm" | "md" | "lg" | "full";
  showCaptions?: boolean;
  imageFit?: "cover" | "contain";
  isHalfWidth?: boolean;
}

// Normalize images to GalleryImage[] for consistent handling
const normalizeImages = (images: string[] | GalleryImage[]): GalleryImage[] => {
  return images.map((img, index) => {
    if (typeof img === "string") {
      return { url: img, altText: `Gallery image ${index + 1}` };
    }
    return {
      ...img,
      altText: img.altText || `Gallery image ${index + 1}`,
    };
  });
};

const GAP_CLASSES: Record<NonNullable<EnhancedGallerySectionProps["gap"]>, string> = {
  tight: "gap-1",
  normal: "gap-2 sm:gap-3 md:gap-4",
  wide: "gap-4 sm:gap-6 md:gap-8",
};

const ROUNDNESS_CLASSES: Record<NonNullable<EnhancedGallerySectionProps["roundness"]>, string> = {
  none: "rounded-none",
  sm: "rounded-sm",
  md: "rounded-md",
  lg: "rounded-lg",
  full: "rounded-xl",
};

// Build per-image className for hover effect
const getHoverClasses = (hoverEffect: NonNullable<EnhancedGallerySectionProps["hoverEffect"]>): string => {
  switch (hoverEffect) {
    case "zoom":
      return "group-hover:scale-110";
    case "lift":
      return "group-hover:-translate-y-1";
    default:
      return "";
  }
};

export const EnhancedGallerySection = ({
  images = [],
  layout = "strip",
  columns = 3,
  gap = "normal",
  hoverEffect = "zoom",
  overlayText = "View Photo",
  borderEnabled = false,
  borderColor,
  glowEnabled = false,
  glowColor,
  roundness = "md",
  showCaptions = false,
  imageFit = "cover",
  isHalfWidth = false,
}: EnhancedGallerySectionProps) => {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const preloadedRef = useRef(new Set<string>());
  const stripRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const normalizedImages = useMemo(() => normalizeImages(images), [images]);

  // Preload a single full-size image (deduped)
  const preloadImage = useCallback((url: string) => {
    if (!url || preloadedRef.current.has(url)) return;
    preloadedRef.current.add(url);
    const img = new Image();
    img.src = url;
  }, []);

  // Preload adjacent images when lightbox is open
  useEffect(() => {
    if (lightboxIndex === null) return;
    const offsets = [-1, 0, 1, 2];
    for (const offset of offsets) {
      const idx = (lightboxIndex + offset + normalizedImages.length) % normalizedImages.length;
      preloadImage(normalizedImages[idx]?.url);
    }
  }, [lightboxIndex, normalizedImages, preloadImage]);

  // Hover preload
  const handleThumbnailHover = useCallback((url: string) => {
    preloadImage(url);
  }, [preloadImage]);

  // Keyboard navigation + body scroll lock
  useEffect(() => {
    if (lightboxIndex === null) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxIndex(null);
      } else if (e.key === "ArrowLeft") {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev - 1 + normalizedImages.length) % normalizedImages.length
        );
      } else if (e.key === "ArrowRight") {
        setLightboxIndex((prev) =>
          prev === null ? null : (prev + 1) % normalizedImages.length
        );
      }
    };

    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [lightboxIndex, normalizedImages.length]);

  const goToPrevious = useCallback(() => {
    if (lightboxIndex === null) return;
    setLightboxIndex((lightboxIndex - 1 + normalizedImages.length) % normalizedImages.length);
  }, [lightboxIndex, normalizedImages.length]);

  const goToNext = useCallback(() => {
    if (lightboxIndex === null) return;
    setLightboxIndex((lightboxIndex + 1) % normalizedImages.length);
  }, [lightboxIndex, normalizedImages.length]);

  // Touch swipe handlers for lightbox
  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }, []);

  const handleTouchEnd = useCallback((e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
    const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      if (dx > 0) goToPrevious();
      else goToNext();
    }
  }, [goToNext, goToPrevious]);

  const scrollStrip = (direction: "left" | "right") => {
    if (!stripRef.current) return;
    const scrollAmount = stripRef.current.clientWidth;
    stripRef.current.scrollBy({
      left: direction === "left" ? -scrollAmount : scrollAmount,
      behavior: "smooth",
    });
  };

  // Memoize style objects — same for all images, computed once per render.
  // Must be declared before any early return to satisfy rules-of-hooks.
  const itemStyle = useMemo((): React.CSSProperties => {
    const styles: React.CSSProperties = {};
    const shadows: string[] = [];
    if (glowEnabled) {
      const gc = glowColor || "var(--primary)";
      shadows.push(`0 0 20px ${gc}4D`);
    }
    if (shadows.length) styles.boxShadow = shadows.join(", ");
    return styles;
  }, [glowEnabled, glowColor]);

  const borderStyleObj = useMemo((): React.CSSProperties => {
    if (!borderEnabled) return {};
    return {
      borderWidth: "2px",
      borderStyle: "solid",
      borderColor: borderColor || "var(--primary)",
    };
  }, [borderEnabled, borderColor]);

  const combinedItemStyle = useMemo(
    () => ({ ...itemStyle, ...borderStyleObj }),
    [itemStyle, borderStyleObj]
  );

  if (!normalizedImages.length) {
    return <p className="text-muted-foreground">No images added yet</p>;
  }

  const gapClass = GAP_CLASSES[gap];
  const roundnessClass = ROUNDNESS_CLASSES[roundness];
  const imgHoverClass = getHoverClasses(hoverEffect);

  const renderImage = (image: GalleryImage, index: number) => {
    const isCover = imageFit === "cover";
    return (
      <div
        key={index}
        className={`cursor-pointer group overflow-hidden ${roundnessClass} ${isCover ? "aspect-square" : ""} ${hoverEffect === "lift" ? "hover:shadow-xl transition-shadow duration-300" : ""}`}
        style={combinedItemStyle}
        onClick={() => setLightboxIndex(index)}
        onMouseEnter={() => handleThumbnailHover(image.url)}
      >
        <img
          src={image.url}
          alt={image.altText || `Gallery ${index + 1}`}
          title={image.altText}
          loading="lazy"
          {...(image.width && image.height ? { width: image.width, height: image.height } : {})}
          className={`w-full ${isCover ? "h-full object-cover" : "h-auto"} ${roundnessClass} transition-[transform] duration-300 ${imgHoverClass} block`}
          onError={(e) => {
            const img = e.currentTarget;
            if (!img.dataset.fallbackAttempted) {
              img.dataset.fallbackAttempted = "true";
              img.src = image.url;
            }
          }}
        />
      </div>
    );
  };

  // ── STRIP LAYOUT ─────────────────────────────────────────────────────────────
  const renderStrip = () => {
    const stripGap = gap === "tight" ? "gap-1" : gap === "wide" ? "gap-4" : "gap-2";

    return (
      <div className="relative group/strip">
        <style>{`.enhanced-gallery-strip::-webkit-scrollbar { display: none; }`}</style>
        <div
          ref={stripRef}
          className={`enhanced-gallery-strip flex ${stripGap} overflow-x-auto`}
          style={{
            scrollSnapType: "x mandatory",
            scrollbarWidth: "none",
          }}
        >
          {normalizedImages.map((image, index) => (
            <figure
              key={index}
              className={`relative flex-shrink-0 overflow-hidden cursor-pointer group transition-[transform,box-shadow] duration-300 ${roundnessClass} ${hoverEffect === "lift" ? "hover:shadow-xl" : ""}`}
              style={{
                scrollSnapAlign: "start",
                height: "200px",
                width: imageFit === "cover" ? "360px" : "auto",
                ...combinedItemStyle,
                backgroundColor: "#1a1a2e",
              }}
              onClick={() => setLightboxIndex(index)}
              onMouseEnter={() => handleThumbnailHover(image.url)}
            >
              <img
                src={image.url}
                alt={image.altText || `Gallery ${index + 1}`}
                title={image.altText}
                loading="lazy"
                width={360}
                height={200}
                className={`h-full transition-[transform] duration-300 ${imageFit === "cover" ? "w-full object-cover" : "w-auto object-contain"} ${imgHoverClass}`}
                onError={(e) => {
                  const img = e.currentTarget;
                  if (!img.dataset.fallbackAttempted) {
                    img.dataset.fallbackAttempted = "true";
                    img.src = image.url;
                  }
                }}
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
                  style={{ boxShadow: `inset 0 0 0 3px ${glowColor || "var(--primary)"}` }}
                />
              )}
              {showCaptions && image.caption && (
                <div className="absolute bottom-0 left-0 right-0 bg-black/60 px-2 py-1">
                  <p className="text-white text-xs truncate">{image.caption}</p>
                </div>
              )}
            </figure>
          ))}
        </div>

        <button
          className="hidden md:flex absolute left-0 top-1/2 -translate-y-1/2 -translate-x-1/2 z-10 w-10 h-10 rounded-full bg-black/60 text-white items-center justify-center opacity-0 group-hover/strip:opacity-100 transition-opacity duration-200 hover:bg-black/80"
          onClick={() => scrollStrip("left")}
          aria-label="Scroll left"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          className="hidden md:flex absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 z-10 w-10 h-10 rounded-full bg-black/60 text-white items-center justify-center opacity-0 group-hover/strip:opacity-100 transition-opacity duration-200 hover:bg-black/80"
          onClick={() => scrollStrip("right")}
          aria-label="Scroll right"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
    );
  };

  // ── MASONRY LAYOUT (Flowbite column-based pattern) ──────────────────────────
  const renderMasonry = () => {
    const gridColMap: Record<number, string> = {
      2: "grid-cols-1 sm:grid-cols-2",
      3: "grid-cols-1 sm:grid-cols-2 md:grid-cols-3",
      4: "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4",
      5: "grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5",
    };
    const gridClass = gridColMap[columns] ?? gridColMap[3];

    // Distribute images round-robin into column arrays
    const colArrays: GalleryImage[][] = Array.from({ length: columns }, () => []);
    const indexArrays: number[][] = Array.from({ length: columns }, () => []);
    normalizedImages.forEach((image, index) => {
      colArrays[index % columns].push(image);
      indexArrays[index % columns].push(index);
    });

    return (
      <div className={`grid ${gridClass} ${gapClass}`}>
        {colArrays.map((colImages, colIdx) => (
          <div key={colIdx} className={`grid ${gapClass} content-start`}>
            {colImages.map((image, rowIdx) =>
              renderImage(image, indexArrays[colIdx][rowIdx])
            )}
          </div>
        ))}
      </div>
    );
  };

  // ── GRID LAYOUT ───────────────────────────────────────────────────────────────
  const renderGrid = () => {
    const effectiveColumns = isHalfWidth ? Math.min(columns, 2) : columns;

    const gridColMap: Record<number, string> = {
      2: "grid-cols-2",
      3: "grid-cols-2 sm:grid-cols-3",
      4: "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4",
      5: "grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5",
    };
    const gridClass = gridColMap[effectiveColumns] ?? gridColMap[3];

    return (
      <div className={`grid ${gridClass} ${gapClass}`}>
        {normalizedImages.map((image, index) => renderImage(image, index))}
      </div>
    );
  };

  // ── JUSTIFIED LAYOUT ──────────────────────────────────────────────────────────
  const renderJustified = () => {
    const aspectRatio = 3 / 2;
    const baseHeight = 250;
    const baseWidth = baseHeight * aspectRatio;

    return (
      <div className={`flex flex-wrap ${gapClass}`}>
        {normalizedImages.map((image, index) => (
          <div key={index} style={{ flexGrow: baseWidth, flexBasis: `${baseWidth}px` }}>
            {renderImage(image, index)}
          </div>
        ))}
      </div>
    );
  };

  // ── LIGHTBOX ──────────────────────────────────────────────────────────────────
  const currentImage = lightboxIndex !== null ? normalizedImages[lightboxIndex] : null;

  const lightboxContent = lightboxIndex !== null && currentImage && (
    <div
      className="fixed inset-0 z-[9999] bg-black/95 flex items-center justify-center p-4"
      onClick={() => setLightboxIndex(null)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <button
        className="absolute top-4 right-4 text-white hover:text-white/80 z-10 p-2"
        onClick={() => setLightboxIndex(null)}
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
          onClick={(e) => {
            e.stopPropagation();
            goToPrevious();
          }}
          aria-label="Previous image"
        >
          <ChevronLeft className="h-8 w-8" />
        </Button>
      )}

      <figure className="flex flex-col items-center max-w-full max-h-[90dvh]">
        <img
          src={currentImage.url}
          alt={currentImage.altText || `Gallery ${lightboxIndex + 1}`}
          title={currentImage.altText}
          className="max-w-full max-h-[80dvh] object-contain rounded-lg"
          onClick={(e) => e.stopPropagation()}
        />
        {currentImage.caption && (
          <figcaption className="mt-4 text-white/90 text-center text-sm max-w-2xl px-4">
            {currentImage.caption}
          </figcaption>
        )}
      </figure>

      {normalizedImages.length > 1 && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute right-4 top-1/2 -translate-y-1/2 text-white hover:bg-white/10 z-10 h-12 w-12"
          onClick={(e) => {
            e.stopPropagation();
            goToNext();
          }}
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

      {lightboxIndex !== null && createPortal(lightboxContent, document.body)}
    </>
  );
};
