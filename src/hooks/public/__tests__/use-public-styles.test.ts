import { describe, it, expect } from "vitest";
import { usePublicStyles, getGradientCss } from "@/hooks/public/use-public-styles";
import type { StyleSettings } from "@/types";

// usePublicStyles is a plain factory (no React state/effects), safe to call directly.

function makeSettings(overrides: Partial<StyleSettings> = {}): StyleSettings {
  return {
    animationStyle: "enabled",
    animationSpeed: "normal",
    ctaAnimationType: "pulse-glow",
    floatingCtaAnimationType: "pulse-glow",
    bottomCtaAnimationType: "pulse-glow",
    sectionAnimationType: "fade-up",
    cardBorderRadius: "large",
    cardShadowIntensity: "medium",
    gradientDirection: "diagonal",
    buttonStyle: "solid",
    buttonAnimationType: "pulse-glow",
    buttonAnimationDefault: true,
    fontHeading: "inherit",
    fontBody: "inherit",
    ...overrides,
  };
}

const baseColors = {
  accent: "#ff0000",
  primary: "#0000ff",
  gradientEnd: "#00ff00",
  buttonText: "#ffffff",
};

describe("getAnimationSpeedClass", () => {
  it("returns empty string when animationStyle is 'none'", () => {
    const { getAnimationSpeedClass } = usePublicStyles(makeSettings({ animationStyle: "none" }), baseColors);
    expect(getAnimationSpeedClass()).toBe("");
  });

  it("returns 'animation-slow' for speed='slow'", () => {
    const { getAnimationSpeedClass } = usePublicStyles(makeSettings({ animationSpeed: "slow" }), baseColors);
    expect(getAnimationSpeedClass()).toBe("animation-slow");
  });

  it("returns 'animation-fast' for speed='fast'", () => {
    const { getAnimationSpeedClass } = usePublicStyles(makeSettings({ animationSpeed: "fast" }), baseColors);
    expect(getAnimationSpeedClass()).toBe("animation-fast");
  });

  it("returns empty string for default/normal speed", () => {
    const { getAnimationSpeedClass } = usePublicStyles(makeSettings({ animationSpeed: "normal" }), baseColors);
    expect(getAnimationSpeedClass()).toBe("");
  });
});

describe("getSectionAnimationClass", () => {
  it("returns empty string when animationStyle is 'none'", () => {
    const { getSectionAnimationClass } = usePublicStyles(makeSettings({ animationStyle: "none" }), baseColors);
    expect(getSectionAnimationClass()).toBe("");
  });

  it("returns empty string when sectionAnimationType is 'none'", () => {
    const { getSectionAnimationClass } = usePublicStyles(makeSettings({ sectionAnimationType: "none" }), baseColors);
    expect(getSectionAnimationClass()).toBe("");
  });

  it("returns 'animate-fade-in' for sectionAnimationType='fade-in'", () => {
    const { getSectionAnimationClass } = usePublicStyles(makeSettings({ sectionAnimationType: "fade-in" }), baseColors);
    expect(getSectionAnimationClass()).toBe("animate-fade-in");
  });

  it("returns 'animate-slide-in-left' for sectionAnimationType='slide-left'", () => {
    const { getSectionAnimationClass } = usePublicStyles(makeSettings({ sectionAnimationType: "slide-left" }), baseColors);
    expect(getSectionAnimationClass()).toBe("animate-slide-in-left");
  });

  it("returns 'animate-slide-in-right' for sectionAnimationType='slide-right'", () => {
    const { getSectionAnimationClass } = usePublicStyles(makeSettings({ sectionAnimationType: "slide-right" }), baseColors);
    expect(getSectionAnimationClass()).toBe("animate-slide-in-right");
  });

  it("returns 'animate-zoom-in' for sectionAnimationType='zoom-in'", () => {
    const { getSectionAnimationClass } = usePublicStyles(makeSettings({ sectionAnimationType: "zoom-in" }), baseColors);
    expect(getSectionAnimationClass()).toBe("animate-zoom-in");
  });

  it("returns 'animate-fade-in-up' for sectionAnimationType='fade-up' (default)", () => {
    const { getSectionAnimationClass } = usePublicStyles(makeSettings({ sectionAnimationType: "fade-up" }), baseColors);
    expect(getSectionAnimationClass()).toBe("animate-fade-in-up");
  });

  it("returns 'animate-fade-in-up' as default for unknown sectionAnimationType", () => {
    const { getSectionAnimationClass } = usePublicStyles(makeSettings({ sectionAnimationType: "unknown" }), baseColors);
    expect(getSectionAnimationClass()).toBe("animate-fade-in-up");
  });
});

describe("getCtaAnimationClass", () => {
  it("returns empty string when animationStyle is 'none'", () => {
    const { getCtaAnimationClass } = usePublicStyles(makeSettings({ animationStyle: "none" }), baseColors);
    expect(getCtaAnimationClass()).toBe("");
  });

  it("returns empty string when ctaAnimationType is 'none'", () => {
    const { getCtaAnimationClass } = usePublicStyles(makeSettings({ ctaAnimationType: "none" }), baseColors);
    expect(getCtaAnimationClass()).toBe("");
  });

  it("returns 'animate-pulse' for ctaAnimationType='pulse'", () => {
    const { getCtaAnimationClass } = usePublicStyles(makeSettings({ ctaAnimationType: "pulse" }), baseColors);
    expect(getCtaAnimationClass()).toBe("animate-pulse");
  });

  it("returns 'animate-bounce' for ctaAnimationType='bounce'", () => {
    const { getCtaAnimationClass } = usePublicStyles(makeSettings({ ctaAnimationType: "bounce" }), baseColors);
    expect(getCtaAnimationClass()).toBe("animate-bounce");
  });

  it("returns 'animate-shake' for ctaAnimationType='shake'", () => {
    const { getCtaAnimationClass } = usePublicStyles(makeSettings({ ctaAnimationType: "shake" }), baseColors);
    expect(getCtaAnimationClass()).toBe("animate-shake");
  });

  it("returns 'animate-heartbeat' for ctaAnimationType='heartbeat'", () => {
    const { getCtaAnimationClass } = usePublicStyles(makeSettings({ ctaAnimationType: "heartbeat" }), baseColors);
    expect(getCtaAnimationClass()).toBe("animate-heartbeat");
  });

  it("returns 'animate-pulse-glow' as default for unknown ctaAnimationType", () => {
    const { getCtaAnimationClass } = usePublicStyles(makeSettings({ ctaAnimationType: "unknown" }), baseColors);
    expect(getCtaAnimationClass()).toBe("animate-pulse-glow");
  });
});

describe("getBorderRadiusValue", () => {
  it("returns '0px' for cardBorderRadius='none'", () => {
    const { getBorderRadiusValue } = usePublicStyles(makeSettings({ cardBorderRadius: "none" }), baseColors);
    expect(getBorderRadiusValue()).toBe("0px");
  });

  it("returns '4px' for cardBorderRadius='small'", () => {
    const { getBorderRadiusValue } = usePublicStyles(makeSettings({ cardBorderRadius: "small" }), baseColors);
    expect(getBorderRadiusValue()).toBe("4px");
  });

  it("returns '8px' for cardBorderRadius='medium'", () => {
    const { getBorderRadiusValue } = usePublicStyles(makeSettings({ cardBorderRadius: "medium" }), baseColors);
    expect(getBorderRadiusValue()).toBe("8px");
  });

  it("returns '16px' for cardBorderRadius='large' (default)", () => {
    const { getBorderRadiusValue } = usePublicStyles(makeSettings({ cardBorderRadius: "large" }), baseColors);
    expect(getBorderRadiusValue()).toBe("16px");
  });

  it("returns '16px' as default for unknown cardBorderRadius value", () => {
    const { getBorderRadiusValue } = usePublicStyles(makeSettings({ cardBorderRadius: "unknown" }), baseColors);
    expect(getBorderRadiusValue()).toBe("16px");
  });
});

describe("getShadowValue", () => {
  it("returns 'none' for cardShadowIntensity='none'", () => {
    const { getShadowValue } = usePublicStyles(makeSettings({ cardShadowIntensity: "none" }), baseColors);
    expect(getShadowValue()).toBe("none");
  });

  it("returns subtle shadow for cardShadowIntensity='subtle'", () => {
    const { getShadowValue } = usePublicStyles(makeSettings({ cardShadowIntensity: "subtle" }), baseColors);
    expect(getShadowValue()).toBe("0 2px 8px rgba(0,0,0,0.08)");
  });

  it("returns medium shadow for cardShadowIntensity='medium' (default)", () => {
    const { getShadowValue } = usePublicStyles(makeSettings({ cardShadowIntensity: "medium" }), baseColors);
    expect(getShadowValue()).toBe("0 4px 16px rgba(0,0,0,0.12)");
  });

  it("returns strong shadow for cardShadowIntensity='strong'", () => {
    const { getShadowValue } = usePublicStyles(makeSettings({ cardShadowIntensity: "strong" }), baseColors);
    expect(getShadowValue()).toBe("0 8px 32px rgba(0,0,0,0.2)");
  });

  it("returns medium shadow as default for unknown cardShadowIntensity", () => {
    const { getShadowValue } = usePublicStyles(makeSettings({ cardShadowIntensity: "unknown" }), baseColors);
    expect(getShadowValue()).toBe("0 4px 16px rgba(0,0,0,0.12)");
  });
});

describe("getGradientStyle", () => {
  it("returns diagonal gradient for gradientDirection='diagonal' (default)", () => {
    const { getGradientStyle } = usePublicStyles(makeSettings({ gradientDirection: "diagonal" }), baseColors);
    expect(getGradientStyle("#000", "#fff")).toBe("linear-gradient(135deg, #000, #fff)");
  });

  it("returns horizontal gradient for gradientDirection='horizontal'", () => {
    const { getGradientStyle } = usePublicStyles(makeSettings({ gradientDirection: "horizontal" }), baseColors);
    expect(getGradientStyle("#aaa", "#bbb")).toBe("linear-gradient(90deg, #aaa, #bbb)");
  });

  it("returns vertical gradient for gradientDirection='vertical'", () => {
    const { getGradientStyle } = usePublicStyles(makeSettings({ gradientDirection: "vertical" }), baseColors);
    expect(getGradientStyle("#111", "#222")).toBe("linear-gradient(180deg, #111, #222)");
  });

  it("returns radial gradient for gradientDirection='radial'", () => {
    const { getGradientStyle } = usePublicStyles(makeSettings({ gradientDirection: "radial" }), baseColors);
    expect(getGradientStyle("#333", "#444")).toBe("radial-gradient(circle, #333, #444)");
  });

  it("returns diagonal gradient as default for unknown gradientDirection", () => {
    const { getGradientStyle } = usePublicStyles(makeSettings({ gradientDirection: "unknown" }), baseColors);
    expect(getGradientStyle("#x", "#y")).toBe("linear-gradient(135deg, #x, #y)");
  });

  it("standalone getGradientCss defaults to diagonal for undefined direction", () => {
    // BottomCTA/FloatingCTA call the pure export directly (no hook, no settings).
    expect(getGradientCss(undefined, "#000", "#fff")).toBe("linear-gradient(135deg, #000, #fff)");
    expect(getGradientCss("radial", "#000", "#fff")).toBe("radial-gradient(circle, #000, #fff)");
  });
});

describe("getButtonAnimationClass (section buttons)", () => {
  it("reads buttonAnimationType and applies it when default-on with no override", () => {
    const { getButtonAnimationClass } = usePublicStyles(
      makeSettings({ buttonAnimationType: "bounce", buttonAnimationDefault: true }),
      baseColors,
    );
    expect(getButtonAnimationClass()).toBe("animate-bounce");
  });

  it("per-button 'off' wins even when default is on", () => {
    const { getButtonAnimationClass } = usePublicStyles(
      makeSettings({ buttonAnimationType: "pulse-glow", buttonAnimationDefault: true }),
      baseColors,
    );
    expect(getButtonAnimationClass("off")).toBe("");
  });

  it("per-button 'on' wins even when default is off", () => {
    const { getButtonAnimationClass } = usePublicStyles(
      makeSettings({ buttonAnimationType: "pulse", buttonAnimationDefault: false }),
      baseColors,
    );
    expect(getButtonAnimationClass("on")).toBe("animate-pulse");
    // no override + default off → static
    expect(getButtonAnimationClass()).toBe("");
  });

  it("is independent of the Main CTA effect (getCtaAnimationClass reads ctaAnimationType)", () => {
    const api = usePublicStyles(
      makeSettings({ buttonAnimationType: "shake", ctaAnimationType: "heartbeat" }),
      baseColors,
    );
    expect(api.getButtonAnimationClass()).toBe("animate-shake");
    expect(api.getCtaAnimationClass()).toBe("animate-heartbeat");
  });

  it("the master Animation Intensity 'none' disables it entirely", () => {
    const { getButtonAnimationClass } = usePublicStyles(
      makeSettings({ animationStyle: "none", buttonAnimationDefault: true }),
      baseColors,
    );
    expect(getButtonAnimationClass("on")).toBe("");
  });
});

describe("getButtonStyle", () => {
  it("returns solid style with accent background by default", () => {
    const { getButtonStyle } = usePublicStyles(makeSettings({ buttonStyle: "solid" }), baseColors);
    const style = getButtonStyle();
    expect(style.backgroundColor).toBeTruthy();
    expect(style.color).toBe("#ffffff");
  });

  it("returns outline style with transparent background", () => {
    const { getButtonStyle } = usePublicStyles(makeSettings({ buttonStyle: "outline" }), baseColors);
    const style = getButtonStyle();
    expect(style.backgroundColor).toBe("transparent");
    expect(style.border).toBeTruthy();
  });

  it("returns gradient style with background property (not backgroundColor)", () => {
    const { getButtonStyle } = usePublicStyles(makeSettings({ buttonStyle: "gradient" }), baseColors);
    const style = getButtonStyle();
    expect(style.background).toBeTruthy();
    expect(style.background).toContain("linear-gradient");
    expect(style.backgroundColor).toBeUndefined();
  });

  it("gradient style uses buttonGradientStart/End when provided", () => {
    const colorsWithGradient = {
      ...baseColors,
      buttonGradientStart: "#aaaaaa",
      buttonGradientEnd: "#bbbbbb",
    };
    const { getButtonStyle } = usePublicStyles(makeSettings({ buttonStyle: "gradient" }), colorsWithGradient);
    const style = getButtonStyle();
    expect(style.background).toContain("aaaaaa");
    expect(style.background).toContain("bbbbbb");
  });

  it("always emits a concrete color for filled styles even when buttonText is empty", () => {
    // Regression: an empty buttonText must NOT yield `color: undefined`, or a
    // previously-set inline color (e.g. the outline accent) survives an
    // outline→solid/gradient toggle because React never overwrites it.
    const colorsNoText = { ...baseColors, buttonText: "" };
    const solid = usePublicStyles(makeSettings({ buttonStyle: "solid" }), colorsNoText).getButtonStyle();
    const gradient = usePublicStyles(makeSettings({ buttonStyle: "gradient" }), colorsNoText).getButtonStyle();
    expect(solid.color).toBe("var(--primary-foreground)");
    expect(gradient.color).toBe("var(--primary-foreground)");
    // And a provided buttonText is still honored verbatim.
    expect(
      usePublicStyles(makeSettings({ buttonStyle: "solid" }), baseColors).getButtonStyle().color,
    ).toBe("#ffffff");
  });

  it("gradient start falls back buttonGradientStart → gradientStart → primary", () => {
    const settings = makeSettings({ buttonStyle: "gradient" });
    // gradientStart (page token) wins over primary when no button override.
    const withToken = usePublicStyles(settings, { ...baseColors, gradientStart: "#cccccc" });
    expect(withToken.getButtonStyle().background).toContain("cccccc");
    // Button override still wins over the page token.
    const withOverride = usePublicStyles(settings, {
      ...baseColors,
      gradientStart: "#cccccc",
      buttonGradientStart: "#dddddd",
    });
    expect(withOverride.getButtonStyle().background).toContain("dddddd");
    // Neither set → primary.
    const bare = usePublicStyles(settings, baseColors);
    expect(bare.getButtonStyle().background).toContain(baseColors.primary.replace("#", ""));
  });
});
