import type { COLOR_TOKENS } from "@shared/color-tokens";

/**
 * Resolved color values for a page, merging user settings with SDC defaults.
 * The color keys are derived from the shared color-token registry (single source
 * of truth); `logo`/`banner`/`heroImage` are assets, not `color_*` fields.
 */
export type EffectiveColors = {
  logo: string;
  banner: string;
  heroImage: string;
  /** Optional mobile hero image; falls back to `heroImage` when unset. */
  heroImageMobile?: string;
} & {
  [K in (typeof COLOR_TOKENS)[number]["eff"]]: string;
};

/** Style settings extracted from page data, used by public style helpers. */
export interface StyleSettings {
  animationStyle: string;
  animationSpeed: string;
  ctaAnimationType: string;
  floatingCtaAnimationType: string;
  bottomCtaAnimationType: string;
  sectionAnimationType: string;
  cardBorderRadius: string;
  cardShadowIntensity: string;
  gradientDirection: string;
  buttonStyle: string;
  /** Section-button attention animation type ("Button Effect Style"). */
  buttonAnimationType: string;
  /** Whether section buttons animate by default (per-button override wins). */
  buttonAnimationDefault: boolean;
  fontHeading: string;
  fontBody: string;
}
