/**
 * @file cta-props.ts
 * @description Single source of truth for the DISPLAY props of the page-level
 * bottom / floating CTAs. The home shell (PublicLanding) and the sub-page shell
 * (SectionPagePreview, which the exported site renders on `/:slug`) used to build
 * these prop bags independently and had drifted: the sub-page hardcoded a
 * blue→purple CTA background gradient (`#3B82F6`/`#8B5CF6`) instead of the theme
 * tokens, so the SAME page showed a themed band on `/` and a blue band on
 * `/<slug>`. Both now call these builders, so a CTA looks identical on every route.
 *
 * Pure (no hooks, no DOM) and dependency-light so it ships to exports via the
 * `src/lib/public` collector. The shells keep what genuinely differs: the
 * VISIBILITY gate (sub-pages additionally require `*_cta_all_pages`) and the
 * `onCTAClick` handler from `useCTAHandlers`.
 */

import { toCSS } from "@/lib/colors";
import { ctaResolutionSections, resolveInheritedCta } from "@/lib/public/cta-link";
import { SOCIAL_PLATFORM_NAMES, socialPlatformOfLink, type SocialPlatform } from "@/lib/public/social-platform";
import { normalizeButtonStyle } from "@/schemas/button";
import type { EffectiveColors, Page, Section, StyleSettings } from "@/types";

/** Props shared by BottomCTA and FloatingCTA (everything except `onCTAClick`). */
interface SharedCtaProps {
  label: string;
  ctaType: string | undefined;
  ctaTarget: string | undefined;
  sections: Section[];
  primaryColor: string;
  buttonTextColor: string;
  animationType: string;
  buttonStyle: string;
  gradientStart: string;
  gradientEnd: string;
  gradientDirection: string;
}

/** BottomCTA display props (adds the CTA band's heading/description/background). */
export interface BottomCtaProps extends SharedCtaProps {
  heading: string;
  description: string;
  bgType: string;
  bgColor: string;
  bgGradientStart: string;
  bgGradientEnd: string;
  bgImage: string | undefined;
  bgFocal: unknown;
}

/** FloatingCTA display props (adds the icon form). */
export interface FloatingCtaProps extends SharedCtaProps {
  /**
   * The network whose logo the button shows in place of its label: set when "show as a
   * social network icon" is on and the button links to a network; undefined = the
   * labelled button.
   */
  icon: SocialPlatform | undefined;
}

/**
 * Per-sub-page floating-button override, read off the page-node section's content
 * bag (see metadataContentSchema). When passed to {@link buildFloatingCtaProps} its
 * label/type/target/style take precedence over the site-wide `floating_cta_*`
 * fields; blanks still fall back through the site floating → main CTA chain.
 */
export interface FloatingCtaOverride {
  label?: string;
  type?: string;
  target?: string;
  style?: string;
  /** Show the link's network logo instead of the label. Unset = the site-wide switch. */
  socialIcon?: boolean;
}

/** The button look shared by both CTAs (colors, style, gradient, animation). */
function buttonProps(
  page: Page,
  colors: EffectiveColors,
  styleSettings: StyleSettings,
  ownStyle: string | undefined,
  ownAnimationType: string,
): Omit<SharedCtaProps, "label" | "ctaType" | "ctaTarget" | "sections"> {
  return {
    primaryColor: toCSS(colors.accent),
    buttonTextColor: colors.buttonText,
    // "Animations off" is a page-wide switch; it must silence the CTA too.
    animationType: styleSettings.animationStyle === "none" ? "none" : ownAnimationType,
    buttonStyle: normalizeButtonStyle(ownStyle) ?? styleSettings.buttonStyle,
    gradientStart: toCSS(page.button_gradient_start ?? colors.gradientStart),
    gradientEnd: toCSS(page.button_gradient_end ?? colors.gradientEnd),
    gradientDirection: styleSettings.gradientDirection,
  };
}

/**
 * Display props for the bottom CTA band. `label` is empty when neither the bottom
 * CTA nor the main CTA has one — callers use that as (part of) the visibility gate.
 */
export function buildBottomCtaProps(
  page: Page,
  colors: EffectiveColors,
  styleSettings: StyleSettings,
): BottomCtaProps {
  // The bottom CTA inherits the main CTA when its own target is blank (type +
  // target as a pair, so a blank target can't be paired with a mismatched type).
  const cta = resolveInheritedCta(
    page.bottom_cta_type, page.bottom_cta_target, page.main_cta_type, page.main_cta_target,
  );
  return {
    label: page.bottom_cta_label || page.main_cta_label || "",
    ctaType: cta.type,
    ctaTarget: cta.target,
    sections: ctaResolutionSections(page),
    heading: page.bottom_cta_heading || "Ready to Join?",
    description:
      page.bottom_cta_description ||
      "Don't miss out on this amazing experience. Secure your spot now!",
    bgType: page.bottom_cta_bg_type || "default",
    bgColor: page.bottom_cta_bg_color || "#1F2937",
    // Theme tokens, never a hardcoded palette — the band must follow the site.
    bgGradientStart: page.bottom_cta_bg_gradient_start || "var(--primary)",
    bgGradientEnd: page.bottom_cta_bg_gradient_end || "var(--accent)",
    bgImage: page.bottom_cta_bg_image,
    bgFocal: page.bottom_cta_bg_focal,
    ...buttonProps(page, colors, styleSettings, page.bottom_cta_style, styleSettings.bottomCtaAnimationType),
  };
}

/** The floating button's action: its own (or the sub-page override's), else the main CTA's. */
function floatingCtaAction(page: Page, override?: FloatingCtaOverride) {
  return resolveInheritedCta(
    override?.type || page.floating_cta_type,
    override?.target || page.floating_cta_target,
    page.main_cta_type,
    page.main_cta_target,
  );
}

/**
 * The network whose logo the floating button shows in place of its label, when "show as a
 * social network icon" is on (`floating_cta_social_icon`, or the sub-page override's own
 * switch) and the button links to a network. A link to anything else returns undefined:
 * the button keeps its label, since no logo would say where it leads.
 */
function floatingCtaIcon(page: Page, override?: FloatingCtaOverride): SocialPlatform | undefined {
  if (!(override?.socialIcon ?? page.floating_cta_social_icon)) return undefined;
  const action = floatingCtaAction(page, override);
  return socialPlatformOfLink(action.type, action.target) ?? undefined;
}

/**
 * Display props for the floating CTA button (same rules as the bottom CTA).
 *
 * `override` (a sub-page's own floating-button config from its page-node content)
 * wins over the site-wide `floating_cta_*` fields when present; each blank override
 * value still falls back through the site floating → main CTA chain, so an editor
 * can override only what they want (e.g. just the label) and inherit the rest.
 */
export function buildFloatingCtaProps(
  page: Page,
  colors: EffectiveColors,
  styleSettings: StyleSettings,
  override?: FloatingCtaOverride,
): FloatingCtaProps {
  const cta = floatingCtaAction(page, override);
  const icon = floatingCtaIcon(page, override);
  return {
    // The label names the icon for screen readers, so an icon nobody labelled is
    // named after its network instead of being left out by the callers' label gate.
    label:
      override?.label || page.floating_cta_label || page.main_cta_label ||
      (icon ? SOCIAL_PLATFORM_NAMES[icon] : ""),
    icon,
    ctaType: cta.type,
    ctaTarget: cta.target,
    sections: ctaResolutionSections(page),
    ...buttonProps(
      page, colors, styleSettings,
      override?.style || page.floating_cta_style,
      styleSettings.floatingCtaAnimationType,
    ),
  };
}
