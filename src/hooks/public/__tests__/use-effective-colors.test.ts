import { describe, it, expect } from "vitest";
import { useEffectiveColors } from "@/hooks/public/use-effective-colors";
import { SDC_DEFAULTS } from "@/lib/public/branding-defaults";
import type { Page } from "@/types";

// useEffectiveColors is a pure function (no React hooks), so we call it directly.

describe("useEffectiveColors — heading / card-text / surface / nav tokens", () => {
  it("uses color_heading when set", () => {
    const c = useEffectiveColors({ color_heading: "#ff0000" } as Partial<Page>);
    expect(c.heading).toBe("#ff0000");
  });

  it("falls back heading → color_text → default", () => {
    expect(useEffectiveColors({ color_text: "#222222" } as Partial<Page>).heading).toBe("#222222");
    expect(useEffectiveColors({} as Partial<Page>).heading).toBe(SDC_DEFAULTS.colors.heading);
  });

  it("uses color_card_text when set, else color_text, else default", () => {
    expect(useEffectiveColors({ color_card_text: "#abcabc" } as Partial<Page>).cardText).toBe("#abcabc");
    expect(useEffectiveColors({ color_text: "#333333" } as Partial<Page>).cardText).toBe("#333333");
    expect(useEffectiveColors({} as Partial<Page>).cardText).toBe(SDC_DEFAULTS.colors.cardText);
  });

  it("resolves surface from color_surface else default", () => {
    expect(useEffectiveColors({ color_surface: "#eeeeee" } as Partial<Page>).surface).toBe("#eeeeee");
    expect(useEffectiveColors({} as Partial<Page>).surface).toBe(SDC_DEFAULTS.colors.surface);
  });

  it("resolves nav background and nav text with sensible fallbacks", () => {
    const set = useEffectiveColors({ color_nav: "#000033", color_nav_text: "#ffffff" } as Partial<Page>);
    expect(set.nav).toBe("#000033");
    expect(set.navText).toBe("#ffffff");
    // nav falls back to page background, navText to main text
    const fallback = useEffectiveColors({ color_background: "#101010", color_text: "#f0f0f0" } as Partial<Page>);
    expect(fallback.nav).toBe("#101010");
    expect(fallback.navText).toBe("#f0f0f0");
  });
});

describe("useEffectiveColors — navbar personalisation colours", () => {
  it("CTA + progress track primary; CTA text tracks nav bg; hover tracks nav text", () => {
    const themed = useEffectiveColors({
      color_primary: "#abc123",
      color_nav: "#001122",
      color_nav_text: "#eeddcc",
    } as Partial<Page>);
    expect(themed.navCta).toBe("#abc123"); // fb → color_primary
    expect(themed.navProgress).toBe("#abc123"); // fb → color_primary
    expect(themed.navCtaText).toBe("#001122"); // fb → color_nav
    expect(themed.navHover).toBe("#eeddcc"); // fb → color_nav_text
  });

  it("honours explicit navbar colours over the fallback chain", () => {
    const c = useEffectiveColors({
      color_primary: "#000000",
      color_nav_cta: "#ff0000",
      color_nav_cta_text: "#00ff00",
      color_nav_progress: "#0000ff",
      color_nav_hover: "#ff00ff",
    } as Partial<Page>);
    expect(c).toMatchObject({
      navCta: "#ff0000",
      navCtaText: "#00ff00",
      navProgress: "#0000ff",
      navHover: "#ff00ff",
    });
  });

  it("falls back to the SDC defaults when nothing upstream is set", () => {
    const c = useEffectiveColors({} as Partial<Page>);
    expect(c.navCta).toBe(SDC_DEFAULTS.colors.navCta);
    expect(c.navCtaText).toBe(SDC_DEFAULTS.colors.navCtaText);
    expect(c.navProgress).toBe(SDC_DEFAULTS.colors.navProgress);
    expect(c.navHover).toBe(SDC_DEFAULTS.colors.navHover);
  });
});

describe("useEffectiveColors — secondary / link fallback chains", () => {
  it("falls back secondary → color_accent → default", () => {
    expect(useEffectiveColors({ color_secondary: "#aa0000" } as Partial<Page>).secondary).toBe("#aa0000");
    expect(useEffectiveColors({ color_accent: "#00bb00" } as Partial<Page>).secondary).toBe("#00bb00");
    expect(useEffectiveColors({} as Partial<Page>).secondary).toBe(SDC_DEFAULTS.colors.secondary);
  });

  it("falls back gradientStart → color_primary → default", () => {
    expect(useEffectiveColors({ color_gradient_start: "#0000ff" } as Partial<Page>).gradientStart).toBe("#0000ff");
    expect(useEffectiveColors({ color_primary: "#123456" } as Partial<Page>).gradientStart).toBe("#123456");
    expect(useEffectiveColors({} as Partial<Page>).gradientStart).toBe(SDC_DEFAULTS.colors.gradientStart);
  });

  it("falls back link → color_primary → default", () => {
    expect(useEffectiveColors({ color_link: "#0000cc" } as Partial<Page>).link).toBe("#0000cc");
    expect(useEffectiveColors({ color_primary: "#445566" } as Partial<Page>).link).toBe("#445566");
    expect(useEffectiveColors({} as Partial<Page>).link).toBe(SDC_DEFAULTS.colors.link);
  });
});

describe("useEffectiveColors — whole-palette snapshots", () => {
  it("returns every SDC default for an empty page", () => {
    const c = useEffectiveColors({} as Partial<Page>);
    expect(c.primary).toBe(SDC_DEFAULTS.colors.primary);
    expect(c.secondary).toBe(SDC_DEFAULTS.colors.secondary);
    expect(c.accent).toBe(SDC_DEFAULTS.colors.accent);
    expect(c.background).toBe(SDC_DEFAULTS.colors.background);
    expect(c.gradientEnd).toBe(SDC_DEFAULTS.colors.gradientEnd);
    expect(c.text).toBe(SDC_DEFAULTS.colors.text);
    expect(c.heading).toBe(SDC_DEFAULTS.colors.heading);
    expect(c.cardBg).toBe(SDC_DEFAULTS.colors.cardBackground);
    expect(c.cardText).toBe(SDC_DEFAULTS.colors.cardText);
    expect(c.surface).toBe(SDC_DEFAULTS.colors.surface);
    expect(c.secondaryText).toBe(SDC_DEFAULTS.colors.secondaryText);
    expect(c.heroOverlay).toBe(SDC_DEFAULTS.colors.heroOverlay);
    expect(c.buttonText).toBe(SDC_DEFAULTS.colors.buttonText);
    expect(c.link).toBe(SDC_DEFAULTS.colors.link);
    expect(c.footerBg).toBe(SDC_DEFAULTS.colors.footerBg);
    expect(c.nav).toBe(SDC_DEFAULTS.colors.nav);
    expect(c.navText).toBe(SDC_DEFAULTS.colors.navText);
    expect(c.glow).toBe(SDC_DEFAULTS.colors.glow);
    expect(c.border).toBe(SDC_DEFAULTS.colors.border);
  });

  it("honors every explicitly-set color (no fallback applied)", () => {
    const page = {
      color_primary: "#01", color_secondary: "#02", color_accent: "#03", color_background: "#04",
      color_gradient_end: "#05", color_text: "#06", color_heading: "#07", color_card: "#08",
      color_card_text: "#09", color_surface: "#10", color_text_secondary: "#11", color_hero_overlay: "#12",
      color_button_text: "#13", color_link: "#14", color_footer: "#15", color_nav: "#16",
      color_nav_text: "#17", color_glow: "#18", color_border: "#19",
    } as Partial<Page>;
    const c = useEffectiveColors(page);
    expect(c).toMatchObject({
      primary: "#01", secondary: "#02", accent: "#03", background: "#04", gradientEnd: "#05",
      text: "#06", heading: "#07", cardBg: "#08", cardText: "#09", surface: "#10",
      secondaryText: "#11", heroOverlay: "#12", buttonText: "#13", link: "#14", footerBg: "#15",
      nav: "#16", navText: "#17", glow: "#18", border: "#19",
    });
  });
});

describe("useEffectiveColors — editable glow", () => {
  it("honors an explicit color_glow over the primary brand color", () => {
    const c = useEffectiveColors({ color_primary: "#111111", color_glow: "#abcdef" } as Partial<Page>);
    expect(c.glow).toBe("#abcdef");
  });

  it("tracks primary when no explicit glow is set", () => {
    const c = useEffectiveColors({ color_primary: "#123456" } as Partial<Page>);
    expect(c.glow).toBe("#123456");
  });

  it("falls back to the SDC default glow when neither is set", () => {
    expect(useEffectiveColors({} as Partial<Page>).glow).toBe(SDC_DEFAULTS.colors.glow);
  });
});
