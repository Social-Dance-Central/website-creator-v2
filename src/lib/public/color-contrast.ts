/**
 * @file color-contrast.ts
 * @description Shared auto-contrast helpers for surfaces that sit on the footer
 * background (the footer itself, the cookie consent banner, and the "Manage
 * Cookies" preferences dialog). Keeping the luminance check and the footer
 * text-color precedence in one place stops these renderers from drifting — they
 * must resolve identical colors so each surface matches the footer it extends.
 */
import { withAlpha } from "@/lib/colors";

/**
 * Whether a resolved CSS color (hex `#rgb`/`#rrggbb` or `hsl(h s% l%)`, as
 * produced by `toCSS`) reads as dark, so text on top can auto-contrast. Falls
 * back to `false` (treat as light) for any unrecognized format, preserving the
 * previous token-driven colors.
 */
export function isDarkColor(css: string): boolean {
  const c = (css || "").trim();
  if (c.startsWith("#")) {
    let h = c.slice(1);
    if (h.length === 3) h = h.split("").map((x) => x + x).join("");
    if (h.length !== 6) return false;
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.55;
  }
  const hsl = c.match(/hsl\(\s*[\d.]+\s+[\d.]+%\s+([\d.]+)%/i);
  if (hsl) return parseFloat(hsl[1] ?? "100") < 55;
  return false;
}

export interface FooterTextColorInput {
  /** The footer/banner background the text sits on. */
  footerBg: string;
  /** Explicit owner-chosen text color (`page.color_footer_text`); wins when set. */
  override?: string;
  /** Token colors, used when there is no override. */
  text: string;
  secondaryText: string;
  link: string;
  primary: string;
}

export interface FooterTextColors {
  heading: string;
  body: string;
  link: string;
  icon: string;
  iconBg: string;
}

/**
 * Resolve the footer's (and cookie banner's) text/accent colors against the
 * footer background. Precedence per role: an explicit `override` wins; otherwise
 * auto-contrast against a dark background (white / translucent white) so text
 * stays legible without a dedicated token; otherwise the supplied theme token.
 */
export function resolveFooterTextColors({
  footerBg,
  override,
  text,
  secondaryText,
  link,
  primary,
}: FooterTextColorInput): FooterTextColors {
  const explicit = override?.trim();
  const isDark = isDarkColor(footerBg);
  return {
    heading: explicit || (isDark ? "#ffffff" : text),
    body: explicit || (isDark ? "rgba(255,255,255,0.82)" : secondaryText),
    link: explicit || (isDark ? "#ffffff" : link),
    icon: explicit || (isDark ? "#ffffff" : primary),
    // `withAlpha` (color-mix, not a hex-alpha suffix) accepts any valid CSS
    // color — hex or `hsl()` — so this stays valid even when `primary`/`explicit`
    // is an uncustomized bare-HSL SDC default wrapped by `toCSS` (M-1: the old
    // `${x}26` suffix produced invalid CSS like `hsl(222 90% 53%)26`, silently
    // dropping the social-icon background pill). 26/0xff ≈ 15%. Precedence matches
    // the other fields: an explicit override wins first (even on a dark footer).
    iconBg: explicit ? withAlpha(explicit, 15) : isDark ? "rgba(255,255,255,0.14)" : withAlpha(primary, 15),
  };
}
