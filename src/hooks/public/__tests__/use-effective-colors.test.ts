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
