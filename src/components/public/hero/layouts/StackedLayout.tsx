import type React from "react";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import { richTextHtml, toPlainText } from "@/lib/public/rich-text";
import { richTextContentClass } from "@/components/shared/rich-text-classes";
import type { Page } from "@/types";
import { FallbackVideo } from "@/components/public/FallbackVideo";
import { useVideoFallback } from "@/hooks/public/use-video-fallback";
import { MOBILE_MAX } from "@/lib/public/responsive-image-css";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { t } from "@/lib/public/ui-strings";

interface StackedLayoutProps {
  page: Page;
  heightClass: string;
  /** Top padding utility (default "pt-16"; the app overlay home passes a tighter one). */
  topPadClass?: string;
  showMediaCard: boolean;
  hasMedia: boolean;
  animationClass: string;
  animationSpeedClass: string;
  fontHeading: string;
  headingColor: string;
  taglineColor?: string;
  effectiveHeroImage: string;
  /** Optional mobile hero image — swaps in below 768px via <picture>. */
  effectiveHeroImageMobile?: string;
  backgroundNode: React.ReactNode;
  heroLogoNode?: React.ReactNode;
  infoNodeCentered: React.ReactNode;
  ctaNodeCentered: React.ReactNode;
  shadowNode: React.ReactNode;
  scrollNode: React.ReactNode;
  titleAs?: "h1" | "h2" | "h3" | "p";
  showTitle?: boolean;
  showTagline?: boolean;
}

export function StackedLayout({
  page,
  heightClass,
  topPadClass = "pt-16",
  showMediaCard,
  hasMedia,
  animationClass,
  animationSpeedClass,
  fontHeading,
  headingColor,
  taglineColor,
  effectiveHeroImage,
  effectiveHeroImageMobile,
  backgroundNode,
  heroLogoNode,
  infoNodeCentered,
  ctaNodeCentered,
  shadowNode,
  scrollNode,
  titleAs = "h1",
  showTitle = true,
  showTagline = true,
}: StackedLayoutProps) {
  const lang = usePublicLanguageCode();
  const { failed: videoFailed, onFail: onVideoFail } = useVideoFallback(page.hero_video);
  const showVideo =
    page.hero_background_type === "video" && !!page.hero_video && !videoFailed;
  return (
    <section className={`relative ${heightClass} flex items-center ${topPadClass} ${scrollNode ? "pb-24" : "pb-16"} overflow-hidden`}>
      {backgroundNode}

      <div className="relative z-10 container mx-auto px-6">
        <div className="flex flex-col items-center gap-10 max-w-4xl mx-auto">
          {/* Media at top */}
          {showMediaCard && hasMedia && (
            <div className={`w-full max-w-2xl ${animationClass} ${animationSpeedClass}`}>
              <div className="relative rounded-2xl overflow-hidden shadow-2xl aspect-video">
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
                      alt={page.hero_image_alt?.trim() || toPlainText(page.title) || t("chromeHeroImage", lang)}
                      className="w-full h-full object-cover"
                    />
                  </picture>
                ) : null}
              </div>
            </div>
          )}

          {/* Text content */}
          <div className="text-center">
            {heroLogoNode}

            {page.title && (
              <SafeHtml
                as={titleAs}
                html={parseSimpleMarkdown(page.title)}
                className={`text-4xl md:text-5xl lg:text-6xl font-bold mb-6 ${page.hero_text_shadow === false ? "" : "drop-shadow-lg"} ${animationClass} ${animationSpeedClass} ${showTitle ? "" : "sr-only"}`}
                style={{
                  fontFamily: `'${fontHeading}', system-ui, sans-serif`,
                  animationDelay: showMediaCard ? "0.1s" : "0s",
                  color: headingColor,
                }}
              />
            )}

            {page.tagline && (
              <SafeHtml
                as="div"
                mode="permissive"
                html={richTextHtml(page.tagline)}
                className={`${richTextContentClass} text-lg md:text-xl text-white/90 mb-8 max-w-xl mx-auto ${page.hero_text_shadow === false ? "" : "drop-shadow-md"} ${animationClass} ${animationSpeedClass} ${showTagline ? "" : "sr-only"}`}
                style={{ animationDelay: "0.2s", color: taglineColor }}
              />
            )}

            {infoNodeCentered}
            {ctaNodeCentered}
          </div>
        </div>
      </div>

      {shadowNode}
      {scrollNode}
    </section>
  );
}
