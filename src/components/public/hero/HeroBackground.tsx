import { toCSS } from "@/lib/colors";
import type { Page } from "@/types";
import { FallbackVideo } from "@/components/public/FallbackVideo";
import { useVideoFallback } from "@/hooks/public/use-video-fallback";
import { MOBILE_MAX } from "@/lib/public/responsive-image-css";
import { cdnPictureSources, handleImgVariantError } from "@/lib/public/image-cdn";

/** Candidate widths for the full-bleed hero, snapped onto the variant ladder. */
const HERO_WIDTHS = [1200, 1600, 2048, 2560, 3840];

interface HeroBackgroundProps {
  page: Page;
  effectiveHeroImage: string;
  /** Optional mobile hero image — swaps in below 768px via a <picture> <source media>. */
  effectiveHeroImageMobile?: string;
  effectiveColorHeroOverlay: string;
  effectiveColorPrimary: string;
  effectiveColorGradientEnd: string;
  getGradientStyle: (start: string, end: string) => string;
}

export function HeroBackground({
  page,
  effectiveHeroImage,
  effectiveHeroImageMobile,
  effectiveColorHeroOverlay,
  effectiveColorPrimary,
  effectiveColorGradientEnd,
  getGradientStyle,
}: HeroBackgroundProps) {
  const bgType = page.hero_background_type ?? "image";
  // Serve the hero from the same precomputed AVIF/WebP variants + onError
  // fallback chain (`handleImgVariantError`: variant → CF transform → raw
  // original) that every other <img> uses, by rendering the hero as a real
  // <picture>/<img> instead of a CSS background-image. This drops the hero's
  // sole dependency on the Cloudflare runtime transform: a missing variant now
  // degrades gracefully via onError rather than blanking the banner.
  const heroSources = effectiveHeroImage
    ? cdnPictureSources(effectiveHeroImage, {
        widths: HERO_WIDTHS,
        displayWidth: 2560,
        sizes: "100vw",
      })
    : null;
  // Optional mobile variant, swapped in below 768px via a <source media> (no JS).
  const heroMobileSources = effectiveHeroImageMobile
    ? cdnPictureSources(effectiveHeroImageMobile, {
        widths: HERO_WIDTHS,
        displayWidth: 2560,
        sizes: "100vw",
      })
    : null;
  // When a hero video can't decode/autoplay (e.g. HEVC on Android, or a stalled
  // non-faststart file on iOS), fall back to the gradient background. The latch
  // is per-URL, so replacing the video retries without a reload.
  const { failed: videoFailed, onFail: onVideoFail } = useVideoFallback(page.hero_video);

  const overlayOpacity = (page.hero_overlay_opacity ?? 50) / 100;

  return (
    <>
      {/* Image background. A real <picture>/<img> (not a CSS background-image)
          so it reuses the precomputed-variant srcset + onError fallback and is
          discoverable by the browser's preload scanner. When a mobile variant
          is set, its <source media> wins below 768px — no JS, no flash. */}
      {bgType === "image" && effectiveHeroImage && heroSources && (
        <div
          className="absolute inset-0 overflow-hidden"
          style={{
            backgroundColor: "#1a0a2e",
            transform: "scale(1.1)",
            filter: `blur(${String(page.hero_blur ?? 0)}px)`,
          }}
        >
          <picture>
            {heroMobileSources?.avif && (
              <source
                media={`(max-width: ${MOBILE_MAX})`}
                type="image/avif"
                srcSet={heroMobileSources.avif}
                sizes="100vw"
              />
            )}
            {heroMobileSources?.webp && (
              <source
                media={`(max-width: ${MOBILE_MAX})`}
                type="image/webp"
                srcSet={heroMobileSources.webp}
                sizes="100vw"
              />
            )}
            {/* Plain mobile source (no type) guarantees the swap even for
                non-media / non-raster URLs that have no AVIF/WebP variants. */}
            {heroMobileSources && (
              <source
                media={`(max-width: ${MOBILE_MAX})`}
                srcSet={heroMobileSources.imgSrc}
                sizes="100vw"
              />
            )}
            {heroSources.avif && (
              <source type="image/avif" srcSet={heroSources.avif} sizes="100vw" />
            )}
            {heroSources.webp && (
              <source type="image/webp" srcSet={heroSources.webp} sizes="100vw" />
            )}
            <img
              src={heroSources.imgSrc}
              sizes="100vw"
              alt=""
              aria-hidden="true"
              onError={handleImgVariantError(effectiveHeroImage)}
              className="absolute inset-0 w-full h-full object-cover"
              loading="eager"
              fetchPriority="high"
            />
          </picture>
        </div>
      )}

      {/* Image overlay */}
      {bgType === "image" && effectiveHeroImage && (
        <div
          className="absolute inset-0"
          style={{
            backgroundColor: effectiveColorHeroOverlay,
            opacity: overlayOpacity,
          }}
        />
      )}

      {/* Gradient fallback (no image, and no usable video). Also covers a video
          background whose video is missing or failed to play. */}
      {!(bgType === "image" && effectiveHeroImage) &&
        !(bgType === "video" && page.hero_video && !videoFailed) && (
          <div
            className="absolute inset-0"
            style={{
              background: getGradientStyle(
                toCSS(effectiveColorPrimary),
                toCSS(effectiveColorGradientEnd),
              ),
            }}
          />
        )}

      {/* Video background */}
      {bgType === "video" && page.hero_video && !videoFailed && (
        <>
          <div
            className="absolute inset-0 overflow-hidden"
            style={{ transform: "scale(1.1)", filter: `blur(${String(page.hero_blur ?? 0)}px)` }}
          >
            <FallbackVideo
              src={page.hero_video}
              onFail={onVideoFail}
              className="w-full h-full object-cover"
            />
          </div>
          <div
            className="absolute inset-0"
            style={{
              backgroundColor: effectiveColorHeroOverlay,
              opacity: overlayOpacity,
            }}
          />
        </>
      )}
    </>
  );
}
