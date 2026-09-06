import { useEffect } from "react";
import { toCSS } from "@/lib/colors";
import type { Page } from "@/types";
import { FallbackVideo } from "@/components/public/FallbackVideo";
import { useVideoFallback } from "@/hooks/public/use-video-fallback";
import { cdnHeroUrl } from "@/lib/public/image-cdn";

interface HeroBackgroundProps {
  page: Page;
  effectiveHeroImage: string;
  effectiveColorHeroOverlay: string;
  effectiveColorPrimary: string;
  effectiveColorGradientEnd: string;
  getGradientStyle: (start: string, end: string) => string;
}

export function HeroBackground({
  page,
  effectiveHeroImage,
  effectiveColorHeroOverlay,
  effectiveColorPrimary,
  effectiveColorGradientEnd,
  getGradientStyle,
}: HeroBackgroundProps) {
  const bgType = page.hero_background_type ?? "image";
  // Serve a resized hero via Cloudflare's runtime transform (NOT a precomputed
  // variant). A CSS background-image has no <img> onError, so a maybe-missing
  // precomputed key would blank the hero until it's generated / the CDN 404
  // cache expires; the CF transform always resolves on first request (and
  // fit=scale-down never upscales). See cdnHeroUrl.
  const heroImageUrl = effectiveHeroImage
    ? cdnHeroUrl(effectiveHeroImage, 2560)
    : effectiveHeroImage;
  // When a hero video can't decode/autoplay (e.g. HEVC on Android, or a stalled
  // non-faststart file on iOS), fall back to the gradient background. The latch
  // is per-URL, so replacing the video retries without a reload.
  const { failed: videoFailed, onFail: onVideoFail } = useVideoFallback(page.hero_video);

  // Preload hero image for faster first paint
  useEffect(() => {
    if (bgType !== "image" || !heroImageUrl) return;
    const link = document.createElement("link");
    link.rel = "preload";
    link.as = "image";
    link.href = heroImageUrl;
    document.head.appendChild(link);
    return () => {
      link.remove();
    };
  }, [heroImageUrl, bgType]);

  const overlayOpacity = (page.hero_overlay_opacity ?? 50) / 100;

  return (
    <>
      {/* Image background */}
      {bgType === "image" && effectiveHeroImage && (
        <div
          className="absolute inset-0"
          style={{
            backgroundColor: "#1a0a2e",
            backgroundImage: `url(${heroImageUrl})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            backgroundRepeat: "no-repeat",
            transform: "scale(1.1)",
            filter: `blur(${String(page.hero_blur ?? 0)}px)`,
          }}
        />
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
