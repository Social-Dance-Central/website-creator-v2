/**
 * @file HeroBackground.tsx
 * @description Renders hero background (image, video, or gradient with overlays)
 * Extracted from HeroSection.tsx - Phase 6.1
 */

import { useEffect } from "react";
import { Page } from "@/types/page";
import { toCSS } from "@/lib/public/colorUtils";

interface HeroBackgroundProps {
  page: Page;
  effectiveHeroImage: string;
  effectiveColorHeroOverlay: string;
  effectiveColorPrimary: string;
  effectiveColorGradientEnd: string;
  getGradientStyle: (start: string, end: string) => string;
}

export const HeroBackground = ({
  page,
  effectiveHeroImage,
  effectiveColorHeroOverlay,
  effectiveColorPrimary,
  effectiveColorGradientEnd,
  getGradientStyle,
}: HeroBackgroundProps) => {
  // Preload hero image so it's available immediately on first paint
  useEffect(() => {
    if ((page.hero_background_type || "image") === "image" && effectiveHeroImage) {
      const existingLink = document.querySelector(`link[rel="preload"][href="${CSS.escape(effectiveHeroImage)}"]`);
      if (!existingLink) {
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
  }, [effectiveHeroImage, page.hero_background_type]);

  return (
  <>
    {/* Background Image with Blur */}
    {(page.hero_background_type || "image") === "image" && effectiveHeroImage && (
      <div
        className="absolute inset-0"
        style={{
          backgroundColor: "#1a0a2e",
          backgroundImage: `url(${effectiveHeroImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
          filter: `blur(${page.hero_blur ?? 0}px)`,
          transform: "scale(1.1)",
        }}
      />
    )}
    
    {/* Overlay with custom color */}
    {(page.hero_background_type || "image") === "image" && effectiveHeroImage && (
      <div 
        className="absolute inset-0"
        style={{ 
          backgroundColor: effectiveColorHeroOverlay,
          opacity: (page.hero_overlay_opacity ?? 50) / 100 
        }}
      />
    )}
    
    {/* Gradient Background (when no image) */}
    {!((page.hero_background_type || "image") === "image" && effectiveHeroImage) && page.hero_background_type !== "video" && (
      <div 
        className="absolute inset-0"
        style={{
          background: getGradientStyle(toCSS(effectiveColorPrimary), toCSS(effectiveColorGradientEnd)),
        }}
      />
    )}
    
    {/* Video Background */}
    {page.hero_background_type === "video" && page.hero_video && (
      <>
        <div 
          className="absolute inset-0 overflow-hidden"
          style={{
            filter: `blur(${page.hero_blur ?? 0}px)`,
            transform: "scale(1.1)",
          }}
        >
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
            opacity: (page.hero_overlay_opacity ?? 50) / 100 
          }}
        />
      </>
    )}
  </>
  );
};
