/**
 * @file navbar-config.ts
 * @description Maps a page's flat `nav_*` personalisation fields (Branding →
 * Navbar) into the resolved style props consumed by `NavigationHeader`. Kept in
 * one place so the three mount sites (PageChrome, Blog, BlogPost) can't drift on
 * defaults. Every default here reproduces the navbar's pre-personalisation look,
 * so a page with none of the fields set renders byte-identically to before:
 * sticky, 90% background opacity, 64px tall, 40px logo, bottom border, contained
 * width, medium 16px links, scroll-progress bar on.
 *
 * Nav Background / Text colours are NOT here — they remain colour-registry tokens
 * (color_nav / color_nav_text) resolved via EffectiveColors and passed to
 * NavigationHeader as `backgroundColor` / `textColor` by the mount sites.
 */
import { toCssColor } from "@shared/css-color";
import type { Page } from "@/types";

/** Resolved, render-ready navbar style props (all concrete — no enums/strings). */
export interface NavbarStyleProps {
  /**
   * Desktop arrangement of logo / links / CTA. Mobile is unaffected (always the
   * logo-left + hamburger row). "left" reproduces the pre-personalisation navbar.
   */
  navLayout?: "left" | "split" | "centered" | "stacked";
  /** Sticky-to-top vs. static in the document flow. */
  navSticky?: boolean;
  /** Background alpha 0–100 applied over the nav background colour. */
  navBackgroundOpacity?: number;
  /** Bar height in px. */
  navHeight?: number;
  /** Logo max height in px. */
  navLogoHeight?: number;
  /** Whether the 1px bottom hairline border renders. */
  navShowBorder?: boolean;
  /** Full-bleed vs. centred `container` width. */
  navFullWidth?: boolean;
  /** Optional nav-only font-family override (blank inherits the body font). */
  navFont?: string;
  /** CSS font-weight for nav links. */
  navLinkWeight?: number;
  /** Nav link font-size in px. */
  navLinkSize?: number;
  /** UPPERCASE nav links. */
  navLinkUppercase?: boolean;
  /** Nav link letter-spacing in px. */
  navLinkLetterSpacing?: number;
  /** Hover colour for nav links (blank = keep the default opacity-dim hover). */
  navLinkHoverColor?: string;
  /** Whether the scroll-progress bar renders. */
  navShowProgress?: boolean;
  /** Scroll-progress bar colour (blank falls back to the primary colour). */
  navProgressColor?: string;
  /** Whether the navbar CTA button renders. */
  navShowCta?: boolean;
  navCtaLabel?: string;
  navCtaTarget?: string;
  navCtaType?: string;
  /** "solid" (filled) or "outline". */
  navCtaStyle?: "solid" | "outline";
  /** CTA background (solid) / border+text (outline); blank falls back to primary. */
  navCtaBgColor?: string;
  /** CTA text colour (solid); blank falls back to the nav background colour. */
  navCtaTextColor?: string;
  /** List each dropdown's parent page (under its own name) as its first option. */
  navDropdownParentLink?: boolean;
}

const HEIGHT_PX: Record<string, number> = { compact: 56, normal: 64, tall: 80 };
const WEIGHT_CSS: Record<string, number> = {
  normal: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
};

/** A blank/whitespace string counts as "unset" so it falls back cleanly. */
function nonEmpty(v: string | undefined): string | undefined {
  const t = v?.trim();
  return t ? t : undefined;
}

/**
 * A navbar colour run through the ONE colour sanitiser (`toCssColor`): a safe
 * hex / rgb() / hsl() / named colour (a bare HSL triplet is wrapped), or
 * `undefined` (fall back to the default) for a blank or unsafe value. The hover
 * colour reaches CSS text (NavigationHeader's scoped hover rule), so a value like
 * `red}body{background:url(…)}` must never get through (SEC-PUB-1); the other nav
 * colours go through it too, so every navbar colour is validated the same way.
 */
function navColor(v: string | undefined): string | undefined {
  const t = nonEmpty(v);
  if (!t) return undefined;
  const safe = toCssColor(t, "");
  return safe ? safe : undefined;
}

/**
 * Build the resolved navbar style props for a page. Accepts a nullable page (the
 * blog routes may not have one) and returns the pre-personalisation defaults in
 * that case.
 */
export function buildNavbarProps(page: Page | null | undefined): NavbarStyleProps {
  return {
    navLayout: page?.nav_layout ?? "left",
    navSticky: page?.nav_sticky !== false,
    navBackgroundOpacity: page?.nav_background_opacity ?? 90,
    navHeight: HEIGHT_PX[page?.nav_height ?? "normal"] ?? 64,
    navLogoHeight: page?.nav_logo_height ?? 40,
    navShowBorder: page?.nav_show_border !== false,
    navFullWidth: page?.nav_width === "full",
    navFont: nonEmpty(page?.nav_font),
    navLinkWeight: WEIGHT_CSS[page?.nav_link_weight ?? "medium"] ?? 500,
    navLinkSize: page?.nav_link_size ?? 16,
    navLinkUppercase: page?.nav_link_uppercase === true,
    navLinkLetterSpacing: page?.nav_link_letter_spacing ?? 0,
    navLinkHoverColor: navColor(page?.color_nav_hover),
    navShowProgress: page?.nav_show_progress !== false,
    navProgressColor: navColor(page?.color_nav_progress),
    navShowCta: page?.nav_show_cta === true,
    navCtaLabel: page?.nav_cta_label,
    navCtaTarget: page?.nav_cta_target,
    navCtaType: page?.nav_cta_type,
    navCtaStyle: page?.nav_cta_style === "outline" ? "outline" : "solid",
    navCtaBgColor: navColor(page?.color_nav_cta),
    navCtaTextColor: navColor(page?.color_nav_cta_text),
    navDropdownParentLink: page?.nav_dropdown_parent_link === true,
  };
}
