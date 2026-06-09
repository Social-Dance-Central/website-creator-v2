import type React from "react";
import type { Page } from "@/types";

interface LeftLayoutProps {
  page: Page;
  heightClass: string;
  animationClass: string;
  animationSpeedClass: string;
  fontHeading: string;
  headingColor: string;
  taglineColor?: string;
  backgroundNode: React.ReactNode;
  heroLogoNode?: React.ReactNode;
  infoNode: React.ReactNode;
  ctaNode: React.ReactNode;
  shadowNode: React.ReactNode;
  scrollNode: React.ReactNode;
  showTitle?: boolean;
  showTagline?: boolean;
}

export function LeftLayout({
  page,
  heightClass,
  animationClass,
  animationSpeedClass,
  fontHeading,
  headingColor,
  taglineColor,
  backgroundNode,
  heroLogoNode,
  infoNode,
  ctaNode,
  shadowNode,
  scrollNode,
  showTitle = true,
  showTagline = true,
}: LeftLayoutProps) {
  return (
    <section className={`relative ${heightClass} flex items-center pt-16 overflow-hidden`}>
      {backgroundNode}

      <div className="relative z-10 container mx-auto px-6">
        <div className="max-w-2xl">
          {heroLogoNode}

          {page.title && (
            <h1
              className={`text-4xl md:text-5xl lg:text-6xl font-bold mb-6 drop-shadow-lg ${animationClass} ${animationSpeedClass} ${showTitle ? "" : "sr-only"}`}
              style={{ fontFamily: `'${fontHeading}', system-ui, sans-serif`, color: headingColor }}
            >
              {page.title}
            </h1>
          )}

          {page.tagline && (
            <p
              className={`text-lg md:text-xl text-white/90 mb-8 drop-shadow-md ${animationClass} ${animationSpeedClass} ${showTagline ? "" : "sr-only"}`}
              style={{ animationDelay: "0.2s", color: taglineColor }}
            >
              {page.tagline}
            </p>
          )}

          {infoNode}
          {ctaNode}
        </div>
      </div>

      {shadowNode}
      {scrollNode}
    </section>
  );
}
