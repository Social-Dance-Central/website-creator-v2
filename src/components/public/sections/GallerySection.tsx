import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import { X, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import { decodeEntities } from "@/lib/public/decode-entities";
import { cdnImage, cdnImageSrcSet, handleImgVariantError } from "@/lib/public/image-cdn";
import { useProgressiveList } from "@/hooks/public/use-progressive-list";
import type { GalleryImage } from "@/types";

interface GallerySectionProps {
  images?: unknown[];
  /** Cards in the card-grid row (2/3/4) when rendered inside one; undefined when full-width. */
  cardColumns?: number;
}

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

export default function GallerySection({ images = [], cardColumns }: GallerySectionProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const preloadedRef = useRef(new Set<string>());
  // The editor preview renders into an <iframe>; portal the lightbox into that
  // document (and bind its keys/scroll-lock there) so it stays within the
  // preview pane instead of overlaying the whole editor.
  const previewDoc = usePreviewDocument();

  const normalizedImages = useMemo(() => normalizeImages(images), [images]);

  // Window the grid so huge galleries (1000+ images) don't mount every <img>
  // at once. More images reveal as the sentinel scrolls into view.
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

  useEffect(() => {
    if (lightboxIndex === null) return;

    const view = previewDoc.defaultView ?? window;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setLightboxIndex(null); }
      else if (e.key === "ArrowLeft") { goToPrevious(); }
      else if (e.key === "ArrowRight") { goToNext(); }
    };

    previewDoc.body.style.overflow = "hidden";
    view.addEventListener("keydown", handleKeyDown);
    return () => {
      view.removeEventListener("keydown", handleKeyDown);
      previewDoc.body.style.overflow = "";
    };
  }, [lightboxIndex, goToNext, goToPrevious, previewDoc]);

  if (!normalizedImages.length) {
    return <p className="text-muted-foreground">No images added yet</p>;
  }

  const currentImage = lightboxIndex !== null ? normalizedImages[lightboxIndex] : null;

  const lightboxContent = lightboxIndex !== null && currentImage && (
    <div
      className="fixed inset-0 z-[9999] bg-black/95 flex items-center justify-center p-4"
      onClick={() => { setLightboxIndex(null); }}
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

      <figure className="flex flex-col items-center max-w-full max-h-[90vh]">
        <img
          src={currentImage.url}
          alt={currentImage.altText ?? `Gallery ${String(lightboxIndex + 1)}`}
          title={currentImage.altText}
          className="max-w-full max-h-[80vh] object-contain rounded-lg"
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
      <div
        className={`grid gap-2 sm:gap-3 md:gap-4 ${
          cardColumns == null
            ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
            : cardColumns >= 4
              ? "grid-cols-2 lg:grid-cols-1"
              : "grid-cols-2"
        }`}
      >
        {normalizedImages.slice(0, visibleCount).map((image, index) => (
          <figure
            key={`${image.url}-${String(index)}`}
            className="aspect-square rounded-md md:rounded-lg overflow-hidden cursor-pointer group"
            onClick={() => { setLightboxIndex(index); }}
            onMouseEnter={() => { handleThumbnailHover(image.url); }}
          >
            <img
              // Grid thumbnail: load a small resized (WebP/AVIF) variant of R2
              // images so the page is fast. The lightbox below keeps the
              // original URL, so enlarging + right-click Save = full quality.
              src={cdnImage(image.url, { width: 600 })}
              srcSet={cdnImageSrcSet(image.url, [300, 600, 900]) || undefined}
              sizes="(min-width:1024px) 25vw, (min-width:640px) 33vw, 50vw"
              alt={image.altText ?? `Gallery ${String(index + 1)}`}
              title={image.altText}
              className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-110"
              loading="lazy"
              // Off-thread decode keeps the main thread free with many images.
              decoding="async"
              // Reserve the box before pixels arrive (the aspect-square figure
              // already sizes the cell; intrinsic dims further help CLS/lazy).
              width={image.width}
              height={image.height}
              // Block casual right-click/drag saving of the small AVIF thumbnail;
              // the full-quality JPG is downloaded from the lightbox instead.
              draggable={false}
              onContextMenu={(e) => { e.preventDefault(); }}
              // A missing precomputed variant (async job pending / legacy image)
              // recovers once via the Cloudflare runtime transform — never runs
              // when the variant loads fine, so the R2 path stays the free default.
              onError={handleImgVariantError(image.url)}
            />
          </figure>
        ))}
      </div>

      {visibleCount < normalizedImages.length && (
        <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />
      )}

      {lightboxIndex !== null && createPortal(lightboxContent, previewDoc.body)}
    </>
  );
}
