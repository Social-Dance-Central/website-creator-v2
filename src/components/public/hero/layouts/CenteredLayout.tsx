import type React from "react";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import { richTextHtml } from "@/lib/public/rich-text";
import { richTextContentClass } from "@/components/shared/rich-text-classes";
import type { Page } from "@/types";

interface CenteredLayoutProps {
  page: Page;
  heightClass: string;
  /** Top padding utility (default "pt-16"; the app overlay home passes a tighter one). */
  topPadClass?: string;
  animationClass: string;
  animationSpeedClass: string;
  fontHeading: string;
  headingColor: string;
  taglineColor?: string;
  backgroundNode: React.ReactNode;
  heroLogoNode?: React.ReactNode;
  infoNodeCentered: React.ReactNode;
  ctaNodeCentered: React.ReactNode;
  shadowNode: React.ReactNode;
  scrollNode: React.ReactNode;
  languageSwitcherNode?: React.ReactNode;
  titleAs?: "h1" | "h2" | "h3" | "p";
  showTitle?: boolean;
  showTagline?: boolean;
}

export function CenteredLayout({
  page,
  heightClass,
  topPadClass = "pt-16",
  animationClass,
  animationSpeedClass,
  fontHeading,
  headingColor,
  taglineColor,
  backgroundNode,
  heroLogoNode,
  infoNodeCentered,
  ctaNodeCentered,
  shadowNode,
  scrollNode,
  languageSwitcherNode,
  titleAs = "h1",
  showTitle = true,
  showTagline = true,
}: CenteredLayoutProps) {
  return (
    <section className={`relative ${heightClass} flex items-center justify-center ${topPadClass} ${scrollNode ? "pb-24" : "pb-16"} overflow-hidden`}>
      {backgroundNode}

      <div className="relative z-10 container mx-auto px-6 text-center">
        {heroLogoNode}

        {page.title && (
          <SafeHtml
            as={titleAs}
            html={parseSimpleMarkdown(page.title)}
            className={`text-5xl md:text-7xl font-bold mb-6 ${page.hero_text_shadow === false ? "" : "drop-shadow-lg"} ${animationClass} ${animationSpeedClass} ${showTitle ? "" : "sr-only"}`}
            style={{ fontFamily: `'${fontHeading}', system-ui, sans-serif`, color: headingColor }}
          />
        )}

        {page.tagline && (
          <SafeHtml
            as="div"
            mode="permissive"
            html={richTextHtml(page.tagline)}
            className={`${richTextContentClass} text-xl md:text-2xl text-white/90 mb-8 max-w-2xl mx-auto ${page.hero_text_shadow === false ? "" : "drop-shadow-md"} ${animationClass} ${animationSpeedClass} ${showTagline ? "" : "sr-only"}`}
            style={{ animationDelay: "0.2s", color: taglineColor }}
          />
        )}

        {infoNodeCentered}
        {ctaNodeCentered}

        {languageSwitcherNode && (
          <div className="mt-6">{languageSwitcherNode}</div>
        )}
      </div>

      {shadowNode}
      {scrollNode}
    </section>
  );
}
