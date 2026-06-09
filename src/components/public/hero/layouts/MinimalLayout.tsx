import type React from "react";
import type { Page } from "@/types";

interface MinimalLayoutProps {
  page: Page;
  heightClass: string;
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
  showTitle?: boolean;
  showTagline?: boolean;
}

export function MinimalLayout({
  page,
  heightClass,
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
  showTitle = true,
  showTagline = true,
}: MinimalLayoutProps) {
  return (
    <section className={`relative ${heightClass} flex items-center pt-16 overflow-hidden`}>
      {minimalBackgroundNode}

      <div className="relative z-10 container mx-auto px-6 text-center">
        {heroLogoNode}

        {page.title && (
          <h1
            className={`text-4xl md:text-6xl font-bold mb-6 ${animationClass} ${animationSpeedClass} ${showTitle ? "" : "sr-only"}`}
            style={{ fontFamily: `'${fontHeading}', system-ui, sans-serif`, color: headingColor }}
          >
            {page.title}
          </h1>
        )}

        {page.tagline && (
          <p
            className={`text-lg md:text-xl text-white/80 mb-10 max-w-xl mx-auto ${animationClass} ${animationSpeedClass} ${showTagline ? "" : "sr-only"}`}
            style={{ animationDelay: "0.2s", color: taglineColor }}
          >
            {page.tagline}
          </p>
        )}

        {ctaNodeCentered}
      </div>

      {shadowNode}
      {scrollNode}
    </section>
  );
}
