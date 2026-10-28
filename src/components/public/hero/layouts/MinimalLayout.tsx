import type React from "react";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import { richTextHtml } from "@/lib/public/rich-text";
import { richTextContentClass } from "@/components/shared/rich-text-classes";
import type { Page } from "@/types";

interface MinimalLayoutProps {
  page: Page;
  heightClass: string;
  /** Top padding utility (default "pt-16"; the app overlay home passes a tighter one). */
  topPadClass?: string;
  animationClass: string;
  animationSpeedClass: string;
  fontHeading: string;
  headingColor: string;
  taglineColor?: string;
  minimalBackgroundNode: React.ReactNode;
  heroLogoNode?: React.ReactNode;
  ctaNodeCentered: React.ReactNode;
  shadowNode: React.ReactNode;
  scrollNode: React.ReactNode;
  titleAs?: "h1" | "h2" | "h3" | "p";
  showTitle?: boolean;
  showTagline?: boolean;
}

export function MinimalLayout({
  page,
  heightClass,
  topPadClass = "pt-16",
  animationClass,
  animationSpeedClass,
  fontHeading,
  headingColor,
  taglineColor,
  minimalBackgroundNode,
  heroLogoNode,
  ctaNodeCentered,
  shadowNode,
  scrollNode,
  titleAs = "h1",
  showTitle = true,
  showTagline = true,
}: MinimalLayoutProps) {
  return (
    <section className={`relative ${heightClass} flex items-center ${topPadClass} ${scrollNode ? "pb-24" : "pb-16"} overflow-hidden`}>
      {minimalBackgroundNode}

      <div className="relative z-10 container mx-auto px-6 text-center">
        {heroLogoNode}

        {page.title && (
          <SafeHtml
            as={titleAs}
            html={parseSimpleMarkdown(page.title)}
            className={`text-4xl md:text-6xl font-bold mb-6 ${animationClass} ${animationSpeedClass} ${showTitle ? "" : "sr-only"}`}
            style={{ fontFamily: `'${fontHeading}', system-ui, sans-serif`, color: headingColor }}
          />
        )}

        {page.tagline && (
          <SafeHtml
            as="div"
            mode="permissive"
            html={richTextHtml(page.tagline)}
            className={`${richTextContentClass} text-lg md:text-xl text-white/80 mb-10 max-w-xl mx-auto ${animationClass} ${animationSpeedClass} ${showTagline ? "" : "sr-only"}`}
            style={{ animationDelay: "0.2s", color: taglineColor }}
          />
        )}

        {ctaNodeCentered}
      </div>

      {shadowNode}
      {scrollNode}
    </section>
  );
}
