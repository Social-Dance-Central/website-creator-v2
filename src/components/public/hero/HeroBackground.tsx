import { useEffect } from "react";
import { toCSS } from "@/lib/colors";
import type { Page } from "@/types";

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

  // Preload hero image for faster first paint
  useEffect(() => {
    if (bgType === "image" && effectiveHeroImage) {
      const existing = document.querySelector(
        `link[rel="preload"][href="${CSS.escape(effectiveHeroImage)}"]`,
      );
      if (!existing) {
        const link = document.createElement("link");
        link.rel = "preload";
        link.as = "image";
        link.href = effectiveHeroImage;
        document.head.appendChild(link);
        return () => {
          document.head.removeChild(link);
        };
      }
    }
  }, [effectiveHeroImage, bgType]);

  const overlayOpacity = (page.hero_overlay_opacity ?? 50) / 100;

  return (
    <>
      {/* Image background */}
      {bgType === "image" && effectiveHeroImage && (
        <div
          className="absolute inset-0"
          style={{
            backgroundColor: "#1a0a2e",
            backgroundImage: `url(${effectiveHeroImage})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            backgroundRepeat: "no-repeat",
            transform: "scale(1.1)",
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

      {/* Gradient fallback (no image, no video) */}
      {!(bgType === "image" && effectiveHeroImage) && bgType !== "video" && (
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
      {bgType === "video" && page.hero_video && (
        <>
          <div className="absolute inset-0 overflow-hidden" style={{ transform: "scale(1.1)" }}>
            <video
              autoPlay
              loop
              muted
              playsInline
              className="w-full h-full object-cover"
            >
              <source src={page.hero_video} type="video/mp4" />
            </video>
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
