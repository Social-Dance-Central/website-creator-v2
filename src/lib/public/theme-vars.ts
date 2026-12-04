import type { CSSProperties } from "react";
import { toCSS } from "@/lib/colors";
import type { EffectiveColors } from "@/types";
import { isDarkColor } from "@/lib/public/color-contrast";

/**
 * Builds the page's theme CSS custom properties from its effective colors.
 *
 * This is the SINGLE source for the `--*` variable block that public renderers
 * apply to their root element (PublicLanding, SectionPage, SectionPagePreview).
 * Keeping it here means the three renderers can never drift apart again (they
 * previously diverged on `--ring`, `--shadow-card-custom`, `--border-radius-card`).
 *
 * Values must be COMPLETE colors (hsl(...)/hex), not bare HSL triplets: Tailwind
 * v4 `@theme` maps `--color-*` straight to `var(--x)` (no hsl() wrap), so shadcn
 * utilities (bg-primary, text-primary-foreground, …) and color-mix() only work
 * when `--x` holds a full color. `toCSS()` guarantees that.
 *
 * Callers keep their own outer style props (overflowX, backgroundColor, color,
 * fontFamily from the body font) and spread this in.
 *
 * It also sets `color-scheme` from the page background. The browser draws native
 * pickers itself (a <select>'s open list, date/time pickers, scrollbars), and
 * without this a dark site showed them light: macOS and phones ignore `option`
 * colours and only follow `color-scheme` (BRRAVE ticket form's "Rol de baile").
 */
export function buildThemeVars(
  colors: EffectiveColors,
  opts: { borderRadius: string; shadow: string; fontHeading: string },
): CSSProperties {
  return {
    "--background": toCSS(colors.background),
    "--foreground": toCSS(colors.text),
    "--card": toCSS(colors.cardBg),
    "--card-foreground": toCSS(colors.text),
    "--heading-color": toCSS(colors.heading),
    "--text-color": toCSS(colors.text),
    "--border-color": toCSS(colors.border),
    "--card-text-color": toCSS(colors.cardText),
    "--surface-color": toCSS(colors.surface),
    "--nav-color": toCSS(colors.nav),
    "--nav-text-color": toCSS(colors.navText),
    "--nav-hover-color": toCSS(colors.navHover),
    "--nav-cta-color": toCSS(colors.navCta),
    "--nav-cta-text-color": toCSS(colors.navCtaText),
    "--nav-progress-color": toCSS(colors.navProgress),
    "--primary": toCSS(colors.primary),
    "--primary-foreground": toCSS(colors.buttonText),
    "--muted": toCSS(colors.cardBg),
    "--muted-foreground": toCSS(colors.secondaryText),
    "--secondary": toCSS(colors.secondary),
    "--secondary-foreground": toCSS(colors.buttonText),
    "--accent": toCSS(colors.accent),
    "--accent-foreground": toCSS(colors.buttonText),
    "--gradient-end": toCSS(colors.gradientEnd),
    "--border": toCSS(colors.border),
    "--input": toCSS(colors.border),
    "--ring": toCSS(colors.primary),
    "--glow-color": toCSS(colors.glow),
    "--border-radius-card": opts.borderRadius,
    "--shadow-card-custom": opts.shadow,
    "--primary-color": toCSS(colors.primary),
    "--link-color": toCSS(colors.link),
    "--font-heading": `'${opts.fontHeading}'`,
    colorScheme: isDarkColor(toCSS(colors.background)) ? "dark" : "light",
  } as CSSProperties;
}
