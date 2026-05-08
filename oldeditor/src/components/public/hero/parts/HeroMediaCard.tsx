/**
 * @file HeroMediaCard.tsx
 * @description Renders hero media card (image or video) for split/right/stacked layouts
 * Extracted from HeroSection.tsx - Phase 6.1
 */

import { toCSS } from "@/lib/public/colorUtils";
import { Page } from "@/types/page";

interface HeroMediaCardProps {
  page: Page;
  effectiveHeroImage: string;
  effectiveColorAccent: string;
  animationStyle: string;
  getAnimationSpeedClass: () => string;
  hasMedia: boolean;
}

export const HeroMediaCard = ({
  page,
  effectiveHeroImage,
  effectiveColorAccent,
  animationStyle,
  getAnimationSpeedClass,
  hasMedia,
}: HeroMediaCardProps) => {
  if (!hasMedia) return null;
  
  return (
    <div 
      className={`relative ${animationStyle !== "none" ? "animate-fade-in-up" : ""} ${getAnimationSpeedClass()}`}
      style={{ animationDelay: "0.3s" }}
    >
      <div className="relative rounded-2xl overflow-hidden shadow-2xl aspect-[4/3]">
        {page.hero_background_type === "video" && page.hero_video ? (
          <video
            autoPlay
            loop
            muted
            playsInline
            className="w-full h-full object-cover"
          >
            <source src={page.hero_video} type="video/mp4" />
          </video>
        ) : effectiveHeroImage ? (
          <img 
            src={effectiveHeroImage} 
            alt={page.hero_image_alt || page.title || "Hero"}
            className="w-full h-full object-cover"
          />
        ) : null}
      </div>
      {/* Decorative glow */}
      <div 
        className="absolute -inset-4 rounded-3xl opacity-30 -z-10 blur-2xl"
        style={{ backgroundColor: toCSS(effectiveColorAccent) }}
      />
    </div>
  );
};
