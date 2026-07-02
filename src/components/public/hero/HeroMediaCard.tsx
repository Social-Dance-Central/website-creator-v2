import { toCSS } from "@/lib/colors";
import { toPlainText } from "@/lib/public/rich-text";
import type { Page } from "@/types";

interface HeroMediaCardProps {
  page: Page;
  effectiveHeroImage: string;
  effectiveColorAccent: string;
  animationStyle: string;
  getAnimationSpeedClass: () => string;
  hasMedia: boolean;
}

export function HeroMediaCard({
  page,
  effectiveHeroImage,
  effectiveColorAccent,
  animationStyle,
  getAnimationSpeedClass,
  hasMedia,
}: HeroMediaCardProps) {
  if (!hasMedia) return null;

  return (
    <div
      className={`relative ${animationStyle !== "none" ? "animate-fade-in-up" : ""} ${getAnimationSpeedClass()}`}
      style={{ animationDelay: "0.3s" }}
    >
      <div className="relative rounded-2xl overflow-hidden shadow-2xl aspect-[4/3]">
        {page.hero_background_type === "video" && page.hero_video ? (
          <video autoPlay loop muted playsInline className="w-full h-full object-cover">
            <source src={page.hero_video} type="video/mp4" />
          </video>
        ) : effectiveHeroImage ? (
          <img
            src={effectiveHeroImage}
            alt={page.logo_alt ?? (toPlainText(page.title) || "Hero")}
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
}
