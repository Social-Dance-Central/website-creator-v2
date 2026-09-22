/**
 * Footer style helpers — pure, export-safe (no store/Supabase imports) mappings
 * from the "Footbar" preset fields (all `footer_*` fields on `Page`, declared in
 * src/schemas/page.ts) to concrete Tailwind classes / CSS. Every default here
 * reproduces today's hardcoded footer look EXACTLY, so a page that never touches
 * a Footbar control renders byte-identical before and after this feature ships.
 * Consumed by the renderer (src/components/public/FooterSection.tsx) and the
 * editor sub-editor (src/components/editor/panels/FootbarEditor.tsx).
 *
 * Modeled on src/lib/public/focal-point.ts: small, pure, single-purpose
 * functions, each defaulting to the pre-Footbar behavior.
 */

import type { CSSProperties } from "react";
import { toCSS } from "@/lib/colors";
import { getGradientCss } from "@/hooks/public/use-public-styles";

export type FooterAlign = "left" | "center" | "right";
export type FooterPaddingY = "none" | "small" | "medium" | "large" | "xlarge";
export type FooterMaxWidth = "narrow" | "normal" | "wide" | "full";
export type FooterBlockGap = "tight" | "normal" | "loose";
export type FooterColumns = "1" | "2";
export type FooterBottomAlign = "split" | "center" | "left";
export type FooterHeadingSize = "sm" | "md" | "lg" | "xl";
export type FooterBodySize = "sm" | "base";
export type FooterLinkStyle = "underline" | "hover-underline" | "plain";
export type FooterSocialIconShape = "circle" | "square" | "rounded";
export type FooterBgType = "solid" | "gradient" | "image";

/** Vertical padding for the whole footer. "large" (≈ `py-12` = 3rem) is the
 *  pre-Footbar default (the footer's original hardcoded `py-12`). */
export function getFooterPaddingY(scale: FooterPaddingY | undefined): string {
  switch (scale) {
    case "none": return "py-0";
    case "small": return "py-6";
    case "medium": return "py-8";
    case "xlarge": return "py-20";
    case "large":
    default:
      return "py-12";
  }
}

/** Container max-width + horizontal padding for the footer's inner wrapper.
 *  "normal" reproduces the pre-Footbar `container mx-auto px-6`. */
export function getFooterMaxWidth(v: FooterMaxWidth | undefined): string {
  switch (v) {
    case "narrow": return "max-w-3xl mx-auto px-6";
    case "wide": return "max-w-6xl mx-auto px-6";
    case "full": return "w-full px-6";
    case "normal":
    default:
      return "container mx-auto px-6";
  }
}

/** Bottom margin between stacked footer blocks (business info / social links /
 *  footer links / language switcher). "normal" reproduces the pre-Footbar `mb-8`. */
export function getFooterBlockGap(v: FooterBlockGap | undefined): string {
  switch (v) {
    case "tight": return "mb-4";
    case "loose": return "mb-12";
    case "normal":
    default:
      return "mb-8";
  }
}

/** Grid columns for the business-info block. "2" reproduces the pre-Footbar
 *  `md:grid-cols-2`. */
export function getFooterColumns(v: FooterColumns | undefined): string {
  return v === "1" ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2";
}

/** `justify-*` class for a flex row (social links / footer links rows). "center"
 *  is the pre-Footbar default for both rows. */
export function getFooterJustifyClass(align: FooterAlign | undefined): string {
  switch (align) {
    case "left": return "justify-start";
    case "right": return "justify-end";
    case "center":
    default:
      return "justify-center";
  }
}

/** `text-*` alignment for the business-info block. "left" is the pre-Footbar
 *  default (no alignment class was ever applied, which renders as left). */
export function getFooterTextAlignClass(align: FooterAlign | undefined): string {
  switch (align) {
    case "center": return "text-center";
    case "right": return "text-right";
    case "left":
    default:
      return "text-left";
  }
}

/** `justify-*` for the bottom bar. "split" reproduces the pre-Footbar
 *  `justify-between`. */
export function getFooterBottomAlignClass(v: FooterBottomAlign | undefined): string {
  switch (v) {
    case "center": return "justify-center";
    case "left": return "justify-start";
    case "split":
    default:
      return "justify-between";
  }
}

/** Heading text size. "lg" reproduces the pre-Footbar `text-lg`. */
export function getFooterHeadingSize(v: FooterHeadingSize | undefined): string {
  switch (v) {
    case "sm": return "text-sm";
    case "md": return "text-base";
    case "xl": return "text-xl";
    case "lg":
    default:
      return "text-lg";
  }
}

/** Body text size. "base" reproduces the pre-Footbar unset default (no size
 *  class was ever applied to body copy). */
export function getFooterBodySize(v: FooterBodySize | undefined): string {
  return v === "sm" ? "text-sm" : "text-base";
}

/** Link underline behavior. "hover-underline" reproduces the pre-Footbar
 *  `hover:underline`. */
export function getFooterLinkClass(v: FooterLinkStyle | undefined): string {
  switch (v) {
    case "underline": return "underline";
    case "plain": return "";
    case "hover-underline":
    default:
      return "hover:underline";
  }
}

/** Social icon button corner radius. "circle" reproduces the pre-Footbar
 *  `rounded-full`. */
export function getFooterSocialShapeRadius(v: FooterSocialIconShape | undefined): string {
  switch (v) {
    case "square": return "rounded-none";
    case "rounded": return "rounded-lg";
    case "circle":
    default:
      return "rounded-full";
  }
}

/**
 * Footer background CSS. Mirrors `getBackgroundStyle` in SectionWrapper.tsx:
 * "solid" (the pre-Footbar default) → the already-resolved footer background
 * color, passed in verbatim by the caller (it carries the theme/custom-color
 * fallback chain, same as every other `effectiveColor*` prop); "gradient" → a
 * fixed 135° `getGradientCss` gradient between the two footer gradient stops,
 * falling back to the resolved footer background when a stop is unset (so an
 * incomplete gradient never renders black); "image" → `{}`, because the image
 * is painted by an absolute `BackgroundMedia` layer behind the footer content,
 * not an inline CSS background.
 */
export function getFooterBackgroundStyle(
  bgType: FooterBgType | undefined,
  gradientStart: string | undefined,
  gradientEnd: string | undefined,
  effectiveColorFooterBg: string,
): CSSProperties {
  switch (bgType) {
    case "gradient": {
      const start = gradientStart ? toCSS(gradientStart) : effectiveColorFooterBg;
      const end = gradientEnd ? toCSS(gradientEnd) : effectiveColorFooterBg;
      return { background: getGradientCss(undefined, start, end) };
    }
    case "image":
      return {};
    case "solid":
    default:
      return { backgroundColor: effectiveColorFooterBg };
  }
}
