import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import { X, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { GalleryImage } from "@/types/page";

interface GallerySectionProps {
  images?: string[] | GalleryImage[];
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

export const GallerySection = ({ images = [], isHalfWidth = false }: GallerySectionProps) => {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const preloadedRef = useRef(new Set<string>());

  // Stabilize normalizedImages to prevent re-renders from restarting effects
  const normalizedImages = useMemo(() => normalizeImages(images), [images]);

  // Preload a single full-size image (deduped)
  const preloadImage = useCallback((url: string) => {
    if (!url || preloadedRef.current.has(url)) return;
    preloadedRef.current.add(url);
    const img = new Image();
    img.src = url;
  }, []);

  // Preload adjacent images when lightbox is open (N-1, N+1, N+2)
  useEffect(() => {
    if (lightboxIndex === null) return;
    const offsets = [-1, 0, 1, 2];
    for (const offset of offsets) {
      const idx = (lightboxIndex + offset + normalizedImages.length) % normalizedImages.length;
      preloadImage(normalizedImages[idx]?.url);
    }
  }, [lightboxIndex, normalizedImages, preloadImage]);

  // Hover preload: start fetching full-size when user hovers a thumbnail
  const handleThumbnailHover = useCallback((url: string) => {
    preloadImage(url);
  }, [preloadImage]);

  const goToPrevious = useCallback(() => {
    if (lightboxIndex === null) return;
    setLightboxIndex((lightboxIndex - 1 + normalizedImages.length) % normalizedImages.length);
  }, [lightboxIndex, normalizedImages.length]);

  const goToNext = useCallback(() => {
    if (lightboxIndex === null) return;
    setLightboxIndex((lightboxIndex + 1) % normalizedImages.length);
  }, [lightboxIndex, normalizedImages.length]);

  // Keyboard navigation
  useEffect(() => {
    if (lightboxIndex === null) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxIndex(null);
      } else if (e.key === "ArrowLeft") {
        goToPrevious();
      } else if (e.key === "ArrowRight") {
        goToNext();
      }
    };

    // Prevent body scroll when lightbox is open
    document.body.style.overflow = "hidden";

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [lightboxIndex, goToNext, goToPrevious]);

  if (!normalizedImages.length) {
    return <p className="text-muted-foreground">No images added yet</p>;
  }

  const currentImage = lightboxIndex !== null ? normalizedImages[lightboxIndex] : null;

  const lightboxContent = lightboxIndex !== null && currentImage && (
    <div
      className="fixed inset-0 z-[9999] bg-black/95 flex items-center justify-center p-4"
      onClick={() => setLightboxIndex(null)}
    >
      {/* Close Button */}
      <button
        className="absolute top-4 right-4 text-white hover:text-white/80 z-10 p-2"
        onClick={() => setLightboxIndex(null)}
        aria-label="Close lightbox"
      >
        <X className="h-8 w-8" />
      </button>

      {/* Image Counter */}
      <div className="absolute top-4 left-4 text-white text-sm z-10 bg-black/50 px-3 py-1 rounded-full">
        {lightboxIndex + 1} of {normalizedImages.length}
      </div>

      {/* Previous Button */}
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

      {/* Image with Caption */}
      <figure className="flex flex-col items-center max-w-full max-h-[90vh]">
        <img
          src={currentImage.url}
          alt={currentImage.altText || `Gallery ${lightboxIndex + 1}`}
          title={currentImage.altText}
          className="max-w-full max-h-[80vh] object-contain rounded-lg"
          onClick={(e) => e.stopPropagation()}
        />
        {currentImage.caption && (
          <figcaption className="mt-4 text-white/90 text-center text-sm max-w-2xl px-4">
            {currentImage.caption}
          </figcaption>
        )}
      </figure>

      {/* Next Button */}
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
      <div className={`grid gap-2 sm:gap-3 md:gap-4 ${isHalfWidth ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"}`}>
        {normalizedImages.map((image, index) => (
          <figure
            key={index}
            className="aspect-square rounded-md md:rounded-lg overflow-hidden cursor-pointer group"
            onClick={() => setLightboxIndex(index)}
            onMouseEnter={() => handleThumbnailHover(image.url)}
          >
            <img
              src={image.url}
              alt={image.altText || `Gallery ${index + 1}`}
              title={image.altText}
              className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-110"
              loading="lazy"
              onError={(e) => { e.currentTarget.src = image.url; }}
            />
          </figure>
        ))}
      </div>

      {/* Render lightbox via portal to document.body */}
      {lightboxIndex !== null && createPortal(lightboxContent, document.body)}
    </>
  );
};
