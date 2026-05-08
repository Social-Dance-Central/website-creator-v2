export const SDC_DEFAULTS = {
  logo: "/branding/sdc-logo.png",
  favicon: "/branding/sdc-favicon.png",
  banner: "/branding/sdc-banner.jpg",
  
  // SDC Brand Kit Color Palette (HSL values)
  // Energy Blue #1B62F3, Shine #37DBE0, Emotion #E992F0, Clarity #F5F1EE, Respect #333333
  colors: {
    primary: "222 90% 53%",        // Energy Blue #1B62F3
    secondary: "177 70% 55%",     // Shine #37DBE0
    accent: "177 70% 55%",         // Shine #37DBE0
    background: "25 33% 95%",      // Clarity #F5F1EE
    gradientEnd: "295 78% 76%",    // Emotion #E992F0
    text: "0 0% 20%",              // Respect #333333
    cardBackground: "0 0% 100%",   // White
    secondaryText: "0 0% 40%",     // Muted gray
    buttonText: "0 0% 100%",       // White
    border: "25 15% 85%",          // Light border
    heroOverlay: "0 0% 0%",        // Black overlay
    link: "222 90% 53%",           // Energy Blue (same as primary)
    footerBg: "220 13% 18%",       // Dark gray #1F2937
    glow: "222 90% 53%",           // Energy Blue (same as primary)
  }
};

// Helper to convert HSL value to CSS hsl() format
export const hslToCSS = (hsl: string) => `hsl(${hsl})`;
