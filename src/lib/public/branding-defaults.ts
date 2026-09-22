/**
 * SDC brand kit defaults used when a page owner has not set their own colors/assets.
 * SDC Brand Kit Color Palette (HSL values):
 *   Energy Blue #1B62F3, Shine #37DBE0, Emotion #E992F0, Clarity #F5F1EE, Respect #333333
 */
export const SDC_DEFAULTS = {
  logo: "/branding/sdc-logo.png",
  favicon: "/branding/sdc-favicon.png",
  banner: "/branding/sdc-banner.jpg",

  colors: {
    primary: "222 90% 53%",       // Energy Blue #1B62F3
    secondary: "177 70% 55%",     // Shine #37DBE0
    accent: "177 70% 55%",        // Shine #37DBE0
    background: "25 33% 95%",     // Clarity #F5F1EE
    gradientStart: "222 90% 53%", // Energy Blue (same as primary — start defaults to primary)
    gradientEnd: "295 78% 76%",   // Emotion #E992F0
    text: "0 0% 20%",             // Respect #333333
    heading: "0 0% 20%",          // Defaults to main text — titles match body until customized
    cardBackground: "0 0% 100%",  // White
    cardText: "0 0% 20%",         // Defaults to main text — text on cards
    surface: "210 20% 98%",       // #F9FAFB — secondary surface tone
    secondaryText: "0 0% 40%",    // Muted gray
    buttonText: "0 0% 100%",      // White
    border: "25 15% 85%",         // Light border
    heroOverlay: "0 0% 0%",       // Black overlay
    link: "222 90% 53%",          // Energy Blue (same as primary)
    footerBg: "220 13% 18%",      // Dark gray #1F2937
    nav: "0 0% 100%",             // Nav background — white by default
    navText: "0 0% 20%",          // Nav text — defaults to main text
    // Navbar personalisation colours. These are final fallbacks only — each token's
    // registry `fb` chain resolves to primary / nav / navText first, so untouched
    // pages keep tracking the theme exactly as before.
    navHover: "0 0% 20%",         // Link hover — defaults to nav text
    navCta: "222 90% 53%",        // CTA — defaults to primary
    navCtaText: "0 0% 100%",      // CTA text — defaults to nav background (white)
    navProgress: "222 90% 53%",   // Progress bar — defaults to primary
    glow: "222 90% 53%",          // Energy Blue (same as primary)
  },
} as const;

/** Convert an HSL value string to a CSS hsl() string. */
export function hslToCSS(hsl: string): string {
  return `hsl(${hsl})`;
}
