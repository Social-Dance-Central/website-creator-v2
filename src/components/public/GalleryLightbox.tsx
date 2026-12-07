/**
 * @file GalleryLightbox.tsx
 * @description The full-screen image viewer shared by the Gallery and Image carousel
 * sections: one image at a time with previous / next, a counter, the caption and the
 * optional description.
 *
 * It is a modal Base UI dialog (focus moved in, trapped and restored, the page behind
 * inert) on the app layer scale, portalled into the page's themed root in the preview
 * `<iframe>` document so it stays inside the preview pane in the editor. Keys (Esc / ← / →)
 * are bound to that document's window. Scroll locking belongs to the dialog: nothing
 * here writes `body.style.overflow` (a second owner races it on close and can leave the
 * page unscrollable).
 *
 * The viewer shows the ORIGINAL `image.url`, never a resized variant, so enlarging and
 * "Save image as" give the full-resolution file.
 */

import { useCallback, useEffect, useRef, type Dispatch, type SetStateAction } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { X, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePreviewDocument } from "@/components/public/PreviewDocumentContext";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { APP_Z } from "@/components/public/app-layers";
import { decodeEntities } from "@/lib/public/decode-entities";
import { preloadGalleryImage } from "@/lib/public/gallery";
import { t, tf } from "@/lib/public/ui-strings";
import type { GalleryImage } from "@/types";

interface GalleryLightboxProps {
  images: GalleryImage[];
  /** Index (into `images`) of the open image; `null` = closed. */
  index: number | null;
  /**
   * The owner's state setter for the open index: called with `null` to close, and with an
   * UPDATER to step, so a step always starts from the latest index (see `step`).
   */
  onIndexChange: Dispatch<SetStateAction<number | null>>;
}

export function GalleryLightbox({ images, index, onIndexChange }: GalleryLightboxProps) {
  const lang = usePublicLanguageCode();
  const previewDoc = usePreviewDocument();
  const preloadedRef = useRef(new Set<string>());
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const count = images.length;

  // A step is relative to the index React holds NOW, not to the one this render saw: two
  // arrow keys handled before the next render must move two images, and a step that
  // arrives after a close must not reopen the viewer.
  const step = useCallback(
    (offset: number) => {
      if (count === 0) return;
      onIndexChange((open) => (open === null ? null : (open + offset + count) % count));
    },
    [count, onIndexChange],
  );

  // Warm the neighbours so previous / next show at once.
  useEffect(() => {
    if (index === null || count === 0) return;
    for (const offset of [-1, 0, 1, 2]) {
      const url = images[(index + offset + count) % count]?.url;
      if (url) preloadGalleryImage(url, preloadedRef.current);
    }
  }, [index, images, count]);

  useEffect(() => {
    if (index === null) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onIndexChange(null);
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "ArrowRight") step(1);
    };
    const view = previewDoc.defaultView ?? window;
    view.addEventListener("keydown", handleKeyDown);
    return () => {
      view.removeEventListener("keydown", handleKeyDown);
    };
  }, [index, onIndexChange, step, previewDoc]);

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartRef.current.x;
    const dy = touch.clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx > 0 ? -1 : 1);
  };

  const currentImage = index !== null ? images[index] : null;
  const counter = index !== null ? tf("chromeGalleryCounter", lang, { current: index + 1, total: count }) : "";

  const content = index !== null && currentImage && (
    <Dialog.Popup
      data-gallery-lightbox=""
      aria-label={currentImage.altText || counter}
      className={`fixed inset-0 ${APP_Z.dialog} bg-black/95 flex items-center justify-center p-4 outline-none`}
      onClick={() => { onIndexChange(null); }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <button
        className="absolute top-4 right-4 text-white hover:text-white/80 z-10 p-2"
        onClick={() => { onIndexChange(null); }}
        aria-label={t("chromeGalleryClose", lang)}
      >
        <X className="h-8 w-8" />
      </button>

      <div className="absolute top-4 left-4 text-white text-sm z-10 bg-black/50 px-3 py-1 rounded-full">
        {counter}
      </div>

      {count > 1 && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute left-4 top-1/2 -translate-y-1/2 text-white hover:bg-white/10 z-10 h-12 w-12"
          onClick={(e) => { e.stopPropagation(); step(-1); }}
          aria-label={t("chromeGalleryPrevious", lang)}
        >
          <ChevronLeft className="h-8 w-8" />
        </Button>
      )}

      <figure className="flex flex-col items-center max-w-full max-h-[90dvh]">
        <img
          src={currentImage.url}
          alt={currentImage.altText ?? tf("chromeGalleryImage", lang, { n: index + 1 })}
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

      {count > 1 && (
        <Button
          variant="ghost"
          size="icon"
          className="absolute right-4 top-1/2 -translate-y-1/2 text-white hover:bg-white/10 z-10 h-12 w-12"
          onClick={(e) => { e.stopPropagation(); step(1); }}
          aria-label={t("chromeGalleryNext", lang)}
        >
          <ChevronRight className="h-8 w-8" />
        </Button>
      )}
    </Dialog.Popup>
  );

  return (
    <Dialog.Root open={index !== null} onOpenChange={(open) => { if (!open) onIndexChange(null); }}>
      <Dialog.Portal container={index === null ? undefined : (previewDoc.querySelector<HTMLElement>("[data-theme-root]") ?? previewDoc.body)}>
        {content}
      </Dialog.Portal>
    </Dialog.Root>
  );
}
