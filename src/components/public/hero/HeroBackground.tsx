import { toCSS } from "@/lib/colors";
import type { Page } from "@/types";
import { FallbackVideo } from "@/components/public/FallbackVideo";
import { useVideoFallback } from "@/hooks/public/use-video-fallback";
import { BackgroundMedia } from "@/components/public/BackgroundMedia";

/** Candidate widths for the full-bleed hero, snapped onto the variant ladder. */
const HERO_WIDTHS = [1200, 1600, 2048, 2560];

interface HeroBackgroundProps {
  page: Page;
  effectiveHeroImage: string;
  /** Optional mobile hero image — swaps in below the `md` breakpoint. */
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
  // When a hero video can't decode/autoplay (e.g. HEVC on Android, or a stalled
  // non-faststart file on iOS), fall back to the gradient background. The latch
  // is per-URL, so replacing the video retries without a reload.
  const { failed: videoFailed, onFail: onVideoFail } = useVideoFallback(page.hero_video);

  const overlayOpacity = page.hero_overlay_opacity ?? 50;
  const heroBlur = page.hero_blur ?? 0;

  return (
    <>
      {/* Image background — the shared cover-image layer. Its crop is anchored by
          the stored focal point (object-position), so the editor preview and the
          published site frame the same feature at any viewport width. The ~1.1×
          zoom is applied only when the image is blurred (it exists solely to hide
          the blurred edges). */}
      {bgType === "image" && effectiveHeroImage && (
        <BackgroundMedia
          image={effectiveHeroImage}
          imageMobile={effectiveHeroImageMobile}
          focal={page.hero_image_focal}
          focalMobile={page.hero_image_mobile_focal}
          overlayOpacity={overlayOpacity}
          overlayColor={effectiveColorHeroOverlay}
          blur={heroBlur}
          zoom={heroBlur > 0}
          widths={HERO_WIDTHS}
          displayWidth={2560}
          sizes="100vw"
          eager
          placeholderColor="#1a0a2e"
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
            style={{
              ...(heroBlur > 0 ? { transform: "scale(1.1)" } : {}),
              ...(heroBlur > 0 ? { filter: `blur(${String(heroBlur)}px)` } : {}),
            }}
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
              opacity: overlayOpacity / 100,
            }}
          />
        </>
      )}
    </>
  );
}
