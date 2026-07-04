import type React from "react";
import { Button } from "@/components/ui/button";
import { HeroInfoLine } from "./HeroInfoLine";
import { SafeHtml } from "@/components/shared/SafeHtml";
import { RichTextContent } from "@/components/shared/RichTextContent";
import { RichButtonLabel } from "@/components/shared/RichButtonLabel";
import { parseSimpleMarkdown } from "@/lib/public/simple-markdown";
import type { CtaAnchorProps } from "@/lib/public/cta-link";
import type { Page } from "@/types";

interface HeroTextContentProps {
  page: Page;
  fontHeading: string;
  headingColor: string;
  /** Custom tagline color. Undefined keeps the default white. */
  taglineColor?: string;
  /** Custom location/date color, forwarded to HeroInfoLine. */
  infoColor?: string;
  animationStyle: string;
  getAnimationSpeedClass: () => string;
  getCtaAnimationClass: () => string;
  getButtonStyle: () => React.CSSProperties;
  /** Label for the main CTA (omit/empty to hide it). */
  mainCtaLabel?: string | null;
  /** Anchor props for the main CTA (null when there is no usable target). */
  mainAnchor?: CtaAnchorProps | null;
  /** Label for the optional secondary CTA (omit/empty to hide it). */
  secondaryCtaLabel?: string | null;
  /** Anchor props for the secondary CTA. */
  secondaryAnchor?: CtaAnchorProps | null;
  aligned?: "left" | "right";
  /** Heading tag for the title. Defaults to "h1" (page hero). */
  titleAs?: "h1" | "h2" | "h3" | "p";
  showTitle?: boolean;
  showTagline?: boolean;
  showLocation?: boolean;
  showDates?: boolean;
}

export function HeroTextContent({
  page,
  fontHeading,
  headingColor,
  taglineColor,
  infoColor,
  animationStyle,
  getAnimationSpeedClass,
  getCtaAnimationClass,
  getButtonStyle,
  mainCtaLabel,
  mainAnchor,
  secondaryCtaLabel,
  secondaryAnchor,
  aligned = "left",
  titleAs = "h1",
  showTitle = true,
  showTagline = true,
  showLocation = true,
  showDates = true,
}: HeroTextContentProps) {
  const animClass = animationStyle !== "none" ? "animate-fade-in-up" : "";
  const speedClass = getAnimationSpeedClass();

  return (
    <div className={aligned === "right" ? "text-right" : "text-left"}>
      {page.title && (
        <SafeHtml
          as={titleAs}
          html={parseSimpleMarkdown(page.title)}
          className={`text-4xl md:text-5xl lg:text-6xl font-bold mb-6 drop-shadow-lg ${animClass} ${speedClass} ${showTitle ? "" : "sr-only"}`}
          style={{ fontFamily: `'${fontHeading}', system-ui, sans-serif`, color: headingColor }}
        />
      )}

      {page.tagline && (
        <RichTextContent
          html={page.tagline}
          className={`text-lg md:text-xl text-white/90 mb-8 ${aligned === "right" ? "ml-auto" : ""} max-w-lg drop-shadow-md ${animClass} ${speedClass} ${showTagline ? "" : "sr-only"}`}
          style={{ animationDelay: "0.2s", color: taglineColor }}
        />
      )}

      <HeroInfoLine
        locationText={page.location_text}
        startDate={page.start_date}
        endDate={page.end_date}
        centered={false}
        animationStyle={animationStyle}
        getAnimationSpeedClass={getAnimationSpeedClass}
        showLocation={showLocation}
        showDates={showDates}
        infoColor={infoColor}
      />

      <div
        className={`flex flex-wrap items-center ${aligned === "right" ? "justify-end" : "justify-start"} gap-4`}
      >
        {mainCtaLabel && (
          <Button
            size="lg"
            render={mainAnchor ? <a {...mainAnchor} /> : undefined}
            className={`text-lg px-8 py-6 shadow-elegant ${getCtaAnimationClass()} ${speedClass}`}
            style={{ ...getButtonStyle(), animationDelay: "0.4s" }}
          >
            <RichButtonLabel label={mainCtaLabel} />
          </Button>
        )}

        {secondaryCtaLabel && (
          <Button
            size="lg"
            render={secondaryAnchor ? <a {...secondaryAnchor} /> : undefined}
            className={`text-lg px-8 py-6 shadow-elegant ${getCtaAnimationClass()} ${speedClass}`}
            style={{ ...getButtonStyle(), animationDelay: "0.5s" }}
          >
            <RichButtonLabel label={secondaryCtaLabel} />
          </Button>
        )}
      </div>
    </div>
  );
}
