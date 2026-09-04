import type React from "react";
import { toCSS } from "@/lib/colors";
import { normalizeAnimate, shouldAnimateButton } from "@/schemas/button";
import type { StyleSettings } from "@/types";

interface StyleColors {
  accent: string;
  primary: string;
  /** Page gradient start token (color_gradient_start ?? primary); the shared
   *  gradient start when no per-button override is set. */
  gradientStart?: string;
  gradientEnd: string;
  buttonText: string;
  /** Legacy per-page button gradient start override; falls back to `gradientStart`. */
  buttonGradientStart?: string;
  /** Legacy per-page button gradient end override; falls back to `gradientEnd`. */
  buttonGradientEnd?: string;
}

/**
 * Pure CSS gradient string for the page's gradient-direction setting.
 * Single source of truth — used by this hook, BottomCTA/FloatingCTA (which
 * carry their own button-style logic), and the ButtonEffectsEditor preview.
 */
export function getGradientCss(direction: string | undefined, start: string, end: string): string {
  switch (direction) {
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

  /** Maps a CTA animation type to its utility class ("" when none/disabled). */
  function animationTypeClass(animationType: string): string {
    switch (animationType) {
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

  /**
   * Hero "Main CTA Effect Style" animation class (`cta_animation_type`). The hero
   * CTAs have no per-button toggle — disable by choosing effect style "None".
   */
  function getCtaAnimationClass(): string {
    if (settings.animationStyle === "none") return "";
    return animationTypeClass(settings.ctaAnimationType);
  }

  /**
   * Section-button animation class ("Button Effect Style", `buttonAnimationType`).
   * `animateOverride` is the per-button tri-state ("on"/"off"; undefined = follow
   * the page "Animate by default"): resolving to off yields no class, so the
   * button stays static — and, because `pulseGlow` only runs when this class is
   * applied, that also removes the glow.
   */
  function getButtonAnimationClass(animateOverride?: string): string {
    if (settings.animationStyle === "none") return "";
    if (!shouldAnimateButton(normalizeAnimate(animateOverride), settings.buttonAnimationDefault)) {
      return "";
    }
    return animationTypeClass(settings.buttonAnimationType);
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
    return getGradientCss(settings.gradientDirection, start, end);
  }

  /**
   * Returns inline style object for buttons based on button style setting.
   *
   * Also publishes `--cta-glow`: the button's OWN representative colour, consumed
   * by the `pulseGlow` keyframe (index.css) so the CTA attention-glow always
   * tracks the button itself — for every style — instead of the global card
   * `--glow-color`, which used to leak in as a hard, foreign-coloured band.
   * Solid → accent (the fill); gradient → its start colour; outline → accent
   * (its border/text). The keyframe softens it with color-mix, so no
   * style/theme/glow-colour combination shows a harsh halo.
   */
  function getButtonStyle(styleOverride?: string): React.CSSProperties {
    const style = styleOverride ?? settings.buttonStyle;
    if (style === "secondary") {
      // The base Button variant="secondary" theme tokens provide the look; no
      // inline color needed (nor a glow color — it stays theme-driven).
      return {};
    }
    if (style === "outline") {
      const accent = toCSS(colors.accent);
      return {
        backgroundColor: "transparent",
        border: `2px solid ${accent}`,
        color: accent,
        "--cta-glow": accent,
      } as React.CSSProperties;
    }
    if (style === "gradient") {
      const start = toCSS(colors.buttonGradientStart ?? colors.gradientStart ?? colors.primary);
      return {
        background: getGradientStyle(
          start,
          toCSS(colors.buttonGradientEnd ?? colors.gradientEnd),
        ),
        // Paint AND size the gradient to the border box (the shared Button has a
        // 1px transparent border). `clip: border-box` alone paints out to the
        // border edge, but the default `origin: padding-box` sizes the gradient
        // to the inner box — so the 1px border ring gets the gradient's clamped
        // start/end colours, i.e. a visible purple/pink frame. Matching origin to
        // border-box sizes the gradient to the full box, so it fills edge-to-edge.
        backgroundClip: "border-box",
        backgroundOrigin: "border-box",
        // Always a concrete value: an empty buttonText must still emit a defined
        // color so React overwrites a previously-set inline color when toggling
        // between styles (e.g. outline→gradient) instead of leaving the stale one.
        color: colors.buttonText || "var(--primary-foreground)",
        "--cta-glow": start,
      } as React.CSSProperties;
    }
    const accent = toCSS(colors.accent);
    return {
      backgroundColor: accent,
      backgroundClip: "border-box",
      // See the gradient branch: never emit `color: undefined`, or a stale inline
      // color (e.g. the outline accent) survives an outline→solid toggle.
      color: colors.buttonText || "var(--primary-foreground)",
      "--cta-glow": accent,
    } as React.CSSProperties;
  }

  return {
    getAnimationSpeedClass,
    getSectionAnimationClass,
    getCtaAnimationClass,
    getButtonAnimationClass,
    getBorderRadiusValue,
    getShadowValue,
    getGradientStyle,
    getButtonStyle,
  };
}
