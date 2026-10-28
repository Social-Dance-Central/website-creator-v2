/**
 * Responsive `<picture>` for a media-CDN image: offers precomputed AVIF first,
 * then WebP, then a plain `<img>` fallback — matching Cloudflare `format=auto`'s
 * AVIF/WebP negotiation on the precomputed-variant path.
 *
 * The browser tries each `<source>` in order and falls through to the `<img>` on
 * a decode/network error, so the single `onError={handleImgVariantError(url)}`
 * on the `<img>` remains the one recovery hook (swap to the Cloudflare runtime
 * transform when a variant is missing). No per-`<source>` error handling exists
 * or is needed.
 *
 * Every non-source `<img>` attribute (className, loading, decoding, width,
 * height, draggable, onContextMenu, title, …) passes through via `...imgProps`,
 * so callers keep full control of the rendered `<img>`. For non-media / non-raster
 * URLs (or when precomputed variants are disabled) {@link cdnPictureSources}
 * returns no `<source>`s and the element degrades to a bare `<img>`.
 */

import type { ImgHTMLAttributes } from "react";
import type { VariantProfile } from "@shared/image-variants";
import { cdnPictureSources, handleImgVariantError, imgVariantRecoveryRef } from "@/lib/public/image-cdn";

interface CdnPictureProps extends ImgHTMLAttributes<HTMLImageElement> {
  /** Original media URL (the `<img>`/`<source>` variants are derived from it). */
  url: string;
  /** Candidate display widths for the `srcSet` (snapped to the variant ladder). */
  widths: number[];
  /** Width used for the `<img>` src fallback. */
  displayWidth: number;
  /** Responsive `sizes`, mirrored onto each `<source>` and the `<img>`. */
  sizes?: string;
  /** `alt` is required for accessibility. */
  alt: string;
  /** `nearLossless` (logos) has no AVIF twin → renders a plain `<img>`. */
  profile?: VariantProfile;
}

export function CdnPicture({
  url,
  widths,
  displayWidth,
  sizes,
  alt,
  profile,
  ...imgProps
}: CdnPictureProps) {
  const sources = cdnPictureSources(url, { widths, displayWidth, sizes, profile });
  return (
    <picture>
      {sources.avif && <source type="image/avif" srcSet={sources.avif} sizes={sources.sizes} />}
      {sources.webp && <source type="image/webp" srcSet={sources.webp} sizes={sources.sizes} />}
      <img
        src={sources.imgSrc}
        sizes={sources.sizes}
        alt={alt}
        onError={handleImgVariantError(url)}
        ref={imgVariantRecoveryRef(url)}
        {...imgProps}
      />
    </picture>
  );
}
