import { toCSS } from "@/lib/colors";
import { toPlainText } from "@/lib/public/rich-text";
import type { Page } from "@/types";
import { FallbackVideo } from "@/components/public/FallbackVideo";
import { useVideoFallback } from "@/hooks/public/use-video-fallback";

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
  const { failed: videoFailed, onFail: onVideoFail } = useVideoFallback(page.hero_video);
  if (!hasMedia) return null;

  const showVideo =
    page.hero_background_type === "video" && !!page.hero_video && !videoFailed;

  return (
    <div
      className={`relative ${animationStyle !== "none" ? "animate-fade-in-up" : ""} ${getAnimationSpeedClass()}`}
      style={{ animationDelay: "0.3s" }}
    >
      <div className="relative rounded-2xl overflow-hidden shadow-2xl aspect-[4/3]">
        {showVideo && page.hero_video ? (
          <FallbackVideo
            src={page.hero_video}
            onFail={onVideoFail}
            className="w-full h-full object-cover"
          />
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
