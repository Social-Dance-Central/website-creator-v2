import { toCSS } from "@/lib/colors";
import { toPlainText } from "@/lib/public/rich-text";
import type { Page } from "@/types";
import { FallbackVideo } from "@/components/public/FallbackVideo";
import { useVideoFallback } from "@/hooks/public/use-video-fallback";
import { MOBILE_MAX } from "@/lib/public/responsive-image-css";

interface HeroMediaCardProps {
  page: Page;
  effectiveHeroImage: string;
  /** Optional mobile hero image — swaps in below 768px via <picture>. */
  effectiveHeroImageMobile?: string;
  effectiveColorAccent: string;
  animationStyle: string;
  getAnimationSpeedClass: () => string;
  hasMedia: boolean;
}

export function HeroMediaCard({
  page,
  effectiveHeroImage,
  effectiveHeroImageMobile,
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
            label={page.hero_video_description}
            onFail={onVideoFail}
            className="w-full h-full object-cover"
          />
        ) : effectiveHeroImage ? (
          <picture>
            {effectiveHeroImageMobile && (
              <source media={`(max-width: ${MOBILE_MAX})`} srcSet={effectiveHeroImageMobile} />
            )}
            <img
              src={effectiveHeroImage}
              alt={page.hero_image_alt?.trim() || (page.logo_alt ?? (toPlainText(page.title) || "Hero"))}
              className="w-full h-full object-cover"
            />
          </picture>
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
