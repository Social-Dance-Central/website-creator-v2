import { useEffect } from "react";
import { toCSS } from "@/lib/colors";
import type { Page } from "@/types";
import { FallbackVideo } from "@/components/public/FallbackVideo";
import { useVideoFallback } from "@/hooks/public/use-video-fallback";
import { MOBILE_MAX, responsiveBgMediaCss } from "@/lib/public/responsive-image-css";

interface HeroBackgroundProps {
  page: Page;
  effectiveHeroImage: string;
  /** Optional mobile hero image — swaps in below 768px via a scoped media query. */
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

  const hasMobileImage = bgType === "image" && !!effectiveHeroImage && !!effectiveHeroImageMobile;

  // Preload hero image for faster first paint. When a mobile variant exists,
  // scope each preload to its viewport range so only the image that will render
  // is fetched.
  useEffect(() => {
    if (bgType !== "image" || !effectiveHeroImage) return;
    const links: HTMLLinkElement[] = [];
    const addPreload = (href: string, media?: string) => {
      const link = document.createElement("link");
      link.rel = "preload";
      link.as = "image";
      link.href = href;
      if (media) link.media = media;
      document.head.appendChild(link);
      links.push(link);
    };
    addPreload(effectiveHeroImage, hasMobileImage ? "(min-width: 768px)" : undefined);
    if (hasMobileImage && effectiveHeroImageMobile) {
      addPreload(effectiveHeroImageMobile, `(max-width: ${MOBILE_MAX})`);
    }
    return () => {
      for (const link of links) link.remove();
    };
  }, [effectiveHeroImage, effectiveHeroImageMobile, hasMobileImage, bgType]);

  const overlayOpacity = (page.hero_overlay_opacity ?? 50) / 100;

  return (
    <>
      {/* Image background. When a mobile variant is set, a scoped media query
          (below) overrides the inline desktop image below 768px — no JS, no
          flash. `#hero-bg-image` is unique: only the page hero renders this. */}
      {bgType === "image" && effectiveHeroImage && (
        <>
          <div
            id="hero-bg-image"
            className="absolute inset-0"
            style={{
              backgroundColor: "#1a0a2e",
              backgroundImage: `url(${effectiveHeroImage})`,
              backgroundSize: "cover",
              backgroundPosition: "center",
              backgroundRepeat: "no-repeat",
              transform: "scale(1.1)",
              filter: `blur(${String(page.hero_blur ?? 0)}px)`,
            }}
          />
          {hasMobileImage && effectiveHeroImageMobile && (
            <style>{responsiveBgMediaCss("#hero-bg-image", effectiveHeroImageMobile)}</style>
          )}
        </>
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
