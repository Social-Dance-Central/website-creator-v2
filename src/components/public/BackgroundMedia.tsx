/**
 * The single, shared cover-image background layer for every surface that paints
 * an image behind content: the page hero, section line-backgrounds, card boxes,
 * and the bottom CTA. It replaces the two divergent mechanisms this repo used to
 * carry (an `<img object-cover>` layer for the hero vs. a CSS `background-image`
 * for sections), so there is now ONE code path and ONE way a focal point is
 * applied.
 *
 * The image is a real `<picture>/<img object-fit:cover>` (not a CSS
 * `background-image`) so it reuses the precomputed AVIF/WebP `srcSet` + onError
 * variant-fallback chain (`cdnPictureSources` / `handleImgVariantError`) and is
 * discoverable by the browser's preload scanner. The crop is anchored by
 * `object-position` derived from the stored focal point — the same normalized
 * point stays framed at any container aspect ratio, so the editor preview and
 * the published site agree at every breakpoint.
 *
 * Mobile image swap: when an `imageMobile` is set it renders as a SECOND stacked
 * `<img>` layer toggled with Tailwind `md:` visibility, so each breakpoint
 * carries its OWN `object-position` (a single `<picture><source media>` can only
 * swap the `src`, not the `<img>`'s object-position). The tradeoff — a page that
 * opts into a distinct mobile image may fetch both layers — is scoped to those
 * pages only; the common single-image case renders exactly one `<img>`.
 *
 * Export-safe: only imports from `src/lib/public/**` + shared, so the
 * file-collector ships it to exported static sites unchanged.
 */

import { focalToObjectPosition } from "@/lib/public/focal-point";
import { cdnPictureSources, handleImgVariantError, imgVariantRecoveryRef } from "@/lib/public/image-cdn";

/** Default candidate widths, snapped onto the variant ladder. Full-bleed sizes. */
const DEFAULT_WIDTHS = [768, 1200, 1600, 2048, 2560];

interface BackgroundImageLayerProps {
  url: string;
  /** What the image shows; empty = decoration, hidden from screen readers. */
  alt: string;
  focal: unknown;
  widths: number[];
  displayWidth: number;
  sizes: string;
  eager: boolean;
  /** Tailwind visibility class for the mobile/desktop split (empty = always shown). */
  visibilityClass?: string;
}

/** One `<picture>` cover layer with focal-anchored `object-position`. */
function BackgroundImageLayer({
  url,
  alt,
  focal,
  widths,
  displayWidth,
  sizes,
  eager,
  visibilityClass = "",
}: BackgroundImageLayerProps) {
  const sources = cdnPictureSources(url, { widths, displayWidth, sizes });
  return (
    <picture>
      {sources.avif && <source type="image/avif" srcSet={sources.avif} sizes={sources.sizes} />}
      {sources.webp && <source type="image/webp" srcSet={sources.webp} sizes={sources.sizes} />}
      <img
        src={sources.imgSrc}
        sizes={sources.sizes}
        alt={alt}
        aria-hidden={alt ? undefined : true}
        onError={handleImgVariantError(url)}
        ref={imgVariantRecoveryRef(url)}
        className={`absolute inset-0 w-full h-full object-cover ${visibilityClass}`.trim()}
        style={{ objectPosition: focalToObjectPosition(focal) }}
        loading={eager ? "eager" : "lazy"}
        {...(eager ? { fetchPriority: "high" as const } : {})}
      />
    </picture>
  );
}

/**
 * "Show the whole image" sizer: an invisible, IN-FLOW copy of the background image
 * (`w-full h-auto`) that gives its band a minimum height equal to the image's own
 * height at the band's width, so the cover layer above never has to crop it. The
 * band must be a one-column CSS grid and stack its content in the same cell
 * (`[grid-area:1/1]`, see {@link WHOLE_IMAGE_CELL}): the band is then
 * max(image height, content height) tall, and a taller content still falls back to
 * the normal cover crop. Same srcset/sizes as the visible layer, so the browser picks
 * the same variant and serves it from cache instead of downloading it twice.
 * Pure CSS (no measuring), so the export, the SSR'd HTML and the preview agree.
 */
export function BackgroundImageSizer({
  image,
  imageMobile,
  widths = DEFAULT_WIDTHS,
  displayWidth = 2560,
  sizes = "100vw",
}: {
  image: string;
  imageMobile?: string;
  widths?: number[];
  displayWidth?: number;
  sizes?: string;
}) {
  const layer = (url: string, visibilityClass: string) => {
    const sources = cdnPictureSources(url, { widths, displayWidth, sizes });
    return (
      <picture className={`${WHOLE_IMAGE_CELL} ${visibilityClass}`.trim()}>
        {sources.avif && <source type="image/avif" srcSet={sources.avif} sizes={sources.sizes} />}
        {sources.webp && <source type="image/webp" srcSet={sources.webp} sizes={sources.sizes} />}
        <img
          src={sources.imgSrc}
          sizes={sources.sizes}
          alt=""
          aria-hidden="true"
          data-bg-sizer=""
          onError={handleImgVariantError(url)}
          ref={imgVariantRecoveryRef(url)}
          className="invisible pointer-events-none block w-full h-auto"
          loading="lazy"
          decoding="async"
        />
      </picture>
    );
  };
  return imageMobile ? (
    <>
      {layer(image, "hidden md:block")}
      {layer(imageMobile, "block md:hidden")}
    </>
  ) : (
    layer(image, "block")
  );
}

/** Grid cell shared by the whole-image sizer and the band's content (stacked). */
export const WHOLE_IMAGE_CELL = "[grid-area:1/1]";
/**
 * The band's content in whole-image mode: the sizer's cell, bottom-aligned. A wide
 * banner keeps its subject in the upper part (BRRAVE: the dancers in a ring), so the
 * text/logo sits under it, like a poster, instead of over the faces. Content taller
 * than the image fills the cell and the alignment has no effect.
 */
export const WHOLE_IMAGE_CONTENT = `${WHOLE_IMAGE_CELL} self-end`;

interface BackgroundMediaProps {
  /** Desktop image URL (required — callers gate on presence before rendering). */
  image: string;
  /** Optional mobile image; when set it swaps in below the `md` breakpoint. */
  imageMobile?: string;
  /** What the image shows, for screen readers and assistants. Unset = decoration. */
  alt?: string | undefined;
  /** Crop focus for `image` (0–1, top-left origin). Unset → center. */
  focal?: unknown;
  /** Crop focus for `imageMobile` (0–1, top-left origin). Unset → center. */
  focalMobile?: unknown;
  /** Dark/overlay opacity 0–100 (default 0 = no overlay). */
  overlayOpacity?: number;
  /** Overlay color (default black). Hero passes its themed overlay color. */
  overlayColor?: string;
  /** Blur radius in px applied to the image layer (default 0). */
  blur?: number;
  /** Apply the ~1.1× zoom that hides blurred edges (hero, only when blurred). */
  zoom?: boolean;
  /** srcSet candidate widths (default full-bleed ladder). */
  widths?: number[];
  /** `<img>` src fallback width (default 2560). */
  displayWidth?: number;
  /** Responsive `sizes` (default "100vw"). */
  sizes?: string;
  /** Eager-load + high fetch priority for above-the-fold heroes (default false). */
  eager?: boolean;
  /** Background color painted behind the image while it loads. */
  placeholderColor?: string;
  /** Extra classes on the clipping wrapper (e.g. a card's border-radius). */
  className?: string;
  /**
   * Pin the layer (and its overlay) to the viewport with `position: fixed` instead of
   * `absolute`, so it stays put while the page scrolls over it (a fixed/parallax
   * backdrop). It sits behind content (`-z-10`) so the hero's own `z-10` body and the
   * opaque sections below still paint on top. Default false = scrolls with its section.
   */
  fixed?: boolean;
}

/**
 * Absolute cover-image background + optional overlay. Sits behind a
 * `relative z-…` content sibling in the surface's positioned container.
 */
export function BackgroundMedia({
  image,
  imageMobile,
  alt = "",
  focal,
  focalMobile,
  overlayOpacity = 0,
  overlayColor = "#000000",
  blur = 0,
  zoom = false,
  widths = DEFAULT_WIDTHS,
  displayWidth = 2560,
  sizes = "100vw",
  eager = false,
  placeholderColor,
  className = "",
  fixed = false,
}: BackgroundMediaProps) {
  const hasMobile = !!imageMobile;
  // `fixed` pins the layer to the viewport (parallax backdrop) and drops it behind
  // content (-z-10); default stays `absolute`, scrolling with its section.
  const posClass = fixed ? "fixed -z-10" : "absolute";
  return (
    <>
      <div
        className={`${posClass} inset-0 overflow-hidden ${className}`.trim()}
        style={placeholderColor ? { backgroundColor: placeholderColor } : undefined}
      >
        <div
          className="absolute inset-0"
          style={{
            ...(zoom ? { transform: "scale(1.1)" } : {}),
            ...(blur > 0 ? { filter: `blur(${String(blur)}px)` } : {}),
          }}
        >
          {/* Desktop layer — always shown when no mobile image, else ≥ md only. */}
          <BackgroundImageLayer
            url={image}
            alt={alt.trim()}
            focal={focal}
            widths={widths}
            displayWidth={displayWidth}
            sizes={sizes}
            eager={eager}
            visibilityClass={hasMobile ? "hidden md:block" : ""}
          />
          {/* Mobile layer — its own focal; shown below md. */}
          {hasMobile && (
            <BackgroundImageLayer
              url={imageMobile}
              alt={alt.trim()}
              focal={focalMobile}
              widths={widths}
              displayWidth={displayWidth}
              sizes={sizes}
              eager={eager}
              visibilityClass="block md:hidden"
            />
          )}
        </div>
      </div>
      {overlayOpacity > 0 && (
        <div
          className={`${posClass} inset-0`}
          style={{ backgroundColor: overlayColor, opacity: overlayOpacity / 100 }}
        />
      )}
    </>
  );
}
