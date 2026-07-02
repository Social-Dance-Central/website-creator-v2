import type React from "react";
import { toCSS } from "@/lib/colors";
import type { StyleSettings } from "@/types";

interface StyleColors {
  accent: string;
  primary: string;
  gradientEnd: string;
  buttonText: string;
  /** Dedicated CTA button gradient start; falls back to `primary` when unset. */
  buttonGradientStart?: string;
  /** Dedicated CTA button gradient end; falls back to `gradientEnd` when unset. */
  buttonGradientEnd?: string;
}

/**
 * Provides style helper functions for public-facing pages.
 * Generates CSS class names and inline styles based on page style settings.
 */
export function usePublicStyles(settings: StyleSettings, colors: StyleColors) {
  /** Returns the animation speed modifier class. */
  function getAnimationSpeedClass(): string {
    if (settings.animationStyle === "none") return "";
    switch (settings.animationSpeed) {
      case "slow":
        return "animation-slow";
      case "fast":
        return "animation-fast";
      default:
        return "";
    }
  }

  /** Returns the section entrance animation class. */
  function getSectionAnimationClass(): string {
    if (settings.animationStyle === "none") return "";
    switch (settings.sectionAnimationType) {
      case "none":
        return "";
      case "fade-in":
        return "animate-fade-in";
      case "slide-left":
        return "animate-slide-in-left";
      case "slide-right":
        return "animate-slide-in-right";
      case "zoom-in":
        return "animate-zoom-in";
      case "fade-up":
      default:
        return "animate-fade-in-up";
    }
  }

  /** Returns the CTA button animation class. */
  function getCtaAnimationClass(): string {
    if (settings.animationStyle === "none") return "";
    switch (settings.ctaAnimationType) {
      case "none":
        return "";
      case "pulse":
        return "animate-pulse";
      case "bounce":
        return "animate-bounce";
      case "shake":
        return "animate-shake";
      case "heartbeat":
        return "animate-heartbeat";
      case "pulse-glow":
      default:
        return "animate-pulse-glow";
    }
  }

  /** Returns the border radius value for cards. */
  function getBorderRadiusValue(): string {
    switch (settings.cardBorderRadius) {
      case "none":
        return "0px";
      case "small":
        return "4px";
      case "medium":
        return "8px";
      case "large":
      default:
        return "16px";
    }
  }

  /** Returns the box shadow value for cards. */
  function getShadowValue(): string {
    switch (settings.cardShadowIntensity) {
      case "none":
        return "none";
      case "subtle":
        return "0 2px 8px rgba(0,0,0,0.08)";
      case "medium":
      default:
        return "0 4px 16px rgba(0,0,0,0.12)";
      case "strong":
        return "0 8px 32px rgba(0,0,0,0.2)";
    }
  }

  /** Generates a CSS gradient string based on direction setting. */
  function getGradientStyle(start: string, end: string): string {
    switch (settings.gradientDirection) {
      case "horizontal":
        return `linear-gradient(90deg, ${start}, ${end})`;
      case "vertical":
        return `linear-gradient(180deg, ${start}, ${end})`;
      case "radial":
        return `radial-gradient(circle, ${start}, ${end})`;
      case "diagonal":
      default:
        return `linear-gradient(135deg, ${start}, ${end})`;
    }
  }

  /** Returns inline style object for buttons based on button style setting. */
  function getButtonStyle(): React.CSSProperties {
    if (settings.buttonStyle === "outline") {
      return {
        backgroundColor: "transparent",
        border: `2px solid ${toCSS(colors.accent)}`,
        color: toCSS(colors.accent),
      };
    }
    if (settings.buttonStyle === "gradient") {
      return {
        background: getGradientStyle(
          toCSS(colors.buttonGradientStart ?? colors.primary),
          toCSS(colors.buttonGradientEnd ?? colors.gradientEnd),
        ),
        // Paint the fill under the shared Button's 1px transparent border so it
        // never shows a hairline seam over the hero image (overrides
        // bg-clip-padding on the base Button class).
        backgroundClip: "border-box",
        color: colors.buttonText,
      };
    }
    return {
      backgroundColor: toCSS(colors.accent),
      backgroundClip: "border-box",
      color: colors.buttonText,
    };
  }

  return {
    getAnimationSpeedClass,
    getSectionAnimationClass,
    getCtaAnimationClass,
    getBorderRadiusValue,
    getShadowValue,
    getGradientStyle,
    getButtonStyle,
  };
}
