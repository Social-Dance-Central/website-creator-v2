/**
 * @file BottomCTA.tsx
 * @description Full-width call-to-action section rendered below the main content.
 */

import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RichButtonLabel } from "@/components/shared/RichButtonLabel";
import { useCtaAnchorProps } from "@/lib/public/cta-link";
import { getGradientCss } from "@/hooks/public/use-public-styles";
import { BackgroundMedia } from "./BackgroundMedia";
import type { Section } from "@/types";

interface BottomCTAProps {
  label: string;
  ctaType?: string;
  ctaTarget?: string;
  /** All sections — resolves "scroll to a page-mode section" targets. */
  sections?: Section[];
  heading?: string;
  description?: string;
  bgType?: string;
  bgColor?: string;
  bgGradientStart?: string;
  bgGradientEnd?: string;
  bgImage?: string;
  /** Focal point for the CTA background image (object-position anchor). */
  bgFocal?: unknown;
  /** Resolved primary color string */
  primaryColor: string;
  /** Resolved button text color */
  buttonTextColor?: string;
  animationType?: string;
  buttonStyle?: string;
  /** Gradient start color for the button (used when buttonStyle === "gradient"). */
  gradientStart?: string;
  gradientEnd?: string;
  /** Page gradient_direction setting (diagonal/horizontal/vertical/radial). */
  gradientDirection?: string;
  onCTAClick?: () => void;
}

function getAnimationClass(animationType?: string): string {
  switch (animationType) {
    case "none":      return "";
    case "pulse":     return "animate-pulse";
    case "bounce":    return "animate-bounce";
    case "shake":     return "animate-shake";
    case "heartbeat": return "animate-heartbeat";
    case "pulse-glow":
    default:          return "animate-pulse-glow";
  }
}

function getButtonStyle(
  buttonStyle: string | undefined,
  primaryColor: string,
  buttonTextColor: string,
  gradientStart?: string,
  gradientEnd?: string,
  gradientDirection?: string,
): React.CSSProperties {
  // `--cta-glow` = this button's OWN colour, consumed by the pulseGlow keyframe
  // (index.css) so the attention-glow tracks the button for every style instead
  // of the global card `--glow-color`. Mirrors usePublicStyles.getButtonStyle.
  if (buttonStyle === "secondary") {
    // The base Button variant="secondary" theme tokens provide the look.
    return {};
  }
  if (buttonStyle === "outline") {
    return {
      backgroundColor: "transparent",
      border: `2px solid ${primaryColor}`,
      color: primaryColor,
      "--cta-glow": primaryColor,
    } as React.CSSProperties;
  }
  if (buttonStyle === "gradient") {
    const start = gradientStart ?? primaryColor;
    return {
      background: getGradientCss(gradientDirection, start, gradientEnd ?? primaryColor),
      // Size + clip the gradient to the border box so the shared Button's 1px
      // transparent border doesn't show the gradient's clamped start/end colours
      // as a frame (see usePublicStyles.getButtonStyle).
      backgroundClip: "border-box",
      backgroundOrigin: "border-box",
      // Concrete fallback so an empty buttonTextColor still overwrites a prior
      // inline color (e.g. the outline accent) when toggling styles — otherwise
      // React leaves the stale color. Mirrors usePublicStyles.getButtonStyle.
      color: buttonTextColor || "var(--primary-foreground)",
      "--cta-glow": start,
    } as React.CSSProperties;
  }
  return {
    backgroundColor: primaryColor,
    color: buttonTextColor || "var(--primary-foreground)",
    "--cta-glow": primaryColor,
  } as React.CSSProperties;
}

function getBackgroundStyle(
  bgType?: string,
  bgColor?: string,
  bgGradientStart?: string,
  bgGradientEnd?: string,
): React.CSSProperties {
  switch (bgType) {
    case "solid":
      return { backgroundColor: bgColor };
    case "gradient":
      return { background: `linear-gradient(135deg, ${bgGradientStart ?? "var(--primary)"}, ${bgGradientEnd ?? "var(--accent)"})` };
    // The image background is now a shared <BackgroundMedia> cover layer (anchored
    // by the stored focal point), not an inline CSS background-image.
    case "image":
    default:
      return {};
  }
}

export function BottomCTA({
  label,
  ctaType,
  ctaTarget,
  sections,
  heading = "Ready to Join?",
  description = "Don't miss out on this amazing experience. Secure your spot now!",
  bgType = "default",
  bgColor = "#1F2937",
  bgGradientStart = "var(--primary)",
  bgGradientEnd = "var(--accent)",
  bgImage,
  bgFocal,
  primaryColor,
  buttonTextColor = "#FFFFFF",
  animationType = "pulse-glow",
  buttonStyle = "solid",
  gradientStart,
  gradientEnd,
  gradientDirection,
  onCTAClick,
}: BottomCTAProps) {
  const needsLightText = bgType === "solid" || bgType === "gradient" || bgType === "image";
  const bgStyle = getBackgroundStyle(bgType, bgColor, bgGradientStart, bgGradientEnd);
  const btnStyle = getButtonStyle(buttonStyle, primaryColor, buttonTextColor, gradientStart, gradientEnd, gradientDirection);
  // secondary → base Button theme variant; every other style keeps "default"
  // and gets its look from the inline btnStyle (mirrors CtaButton).
  const variant = buttonStyle === "secondary" ? ("secondary" as const) : ("default" as const);
  const animClass = getAnimationClass(animationType);

  // Render the CTA as a real anchor (scroll / external / internal page); the
  // editor preview intercepts the click. Falls back to an inert button when the
  // target is empty/unsafe.
  const anchor = useCtaAnchorProps(ctaType, ctaTarget, sections);

  return (
    <section
      className={`py-20 px-6 text-center relative overflow-hidden ${needsLightText ? "text-white" : ""}`}
      style={bgStyle}
    >
      {bgType === "image" && bgImage && (
        <BackgroundMedia image={bgImage} focal={bgFocal} overlayOpacity={50} />
      )}
      <div className="container mx-auto max-w-2xl relative z-10">
        <h2 className="text-3xl md:text-4xl font-bold mb-6">{heading}</h2>
        <p className={`text-lg mb-8 ${needsLightText ? "text-white/80" : "text-muted-foreground"}`}>
          {description}
        </p>
        {anchor ? (
          <Button
            size="lg"
            variant={variant}
            className={`text-lg px-6 sm:px-10 py-6 shadow-elegant gap-2 max-w-full whitespace-normal text-center w-full md:w-auto min-h-[54px] md:min-h-0 ${animClass}`}
            style={btnStyle}
            render={<a {...anchor} />}
          >
            <RichButtonLabel label={label} />
            <ArrowRight className="h-5 w-5" />
          </Button>
        ) : (
          <Button
            size="lg"
            variant={variant}
            onClick={onCTAClick}
            className={`text-lg px-6 sm:px-10 py-6 shadow-elegant gap-2 max-w-full whitespace-normal text-center w-full md:w-auto min-h-[54px] md:min-h-0 ${animClass}`}
            style={btnStyle}
          >
            <RichButtonLabel label={label} />
            <ArrowRight className="h-5 w-5" />
          </Button>
        )}
      </div>
    </section>
  );
}
