import { describe, it, expect } from "vitest";
import {
  normalizeButtonStyle,
  normalizeActionType,
  normalizeAnimate,
  shouldAnimateButton,
  buttonConfigFromButtonSection,
  buttonConfigToButtonSection,
  buttonConfigFromPricingTier,
  pricingTierFromButtonConfig,
  buttonConfigFromLinkItem,
  linkItemFromButtonConfig,
  heroButtonsFromPage,
  heroButtonConfigFromPage,
  heroButtonToPageFields,
} from "../button";

describe("normalizeButtonStyle", () => {
  it("maps legacy 'primary' to 'solid'", () => {
    expect(normalizeButtonStyle("primary")).toBe("solid");
  });

  it("passes through the canonical superset", () => {
    expect(normalizeButtonStyle("solid")).toBe("solid");
    expect(normalizeButtonStyle("outline")).toBe("outline");
    expect(normalizeButtonStyle("secondary")).toBe("secondary");
    expect(normalizeButtonStyle("gradient")).toBe("gradient");
  });

  it("returns undefined for unrecognized / empty / non-string input", () => {
    expect(normalizeButtonStyle("bogus")).toBeUndefined();
    expect(normalizeButtonStyle("")).toBeUndefined();
    expect(normalizeButtonStyle(undefined)).toBeUndefined();
    expect(normalizeButtonStyle(null)).toBeUndefined();
    expect(normalizeButtonStyle(42)).toBeUndefined();
  });
});

describe("normalizeActionType", () => {
  it("maps legacy 'scroll' to 'scroll-to-section'", () => {
    expect(normalizeActionType("scroll")).toBe("scroll-to-section");
  });

  it("passes through the canonical vocabulary", () => {
    expect(normalizeActionType("url")).toBe("url");
    expect(normalizeActionType("whatsapp")).toBe("whatsapp");
    expect(normalizeActionType("scroll-to-section")).toBe("scroll-to-section");
  });

  it("returns undefined for unrecognized / non-string input", () => {
    expect(normalizeActionType("bogus")).toBeUndefined();
    expect(normalizeActionType(undefined)).toBeUndefined();
    expect(normalizeActionType(null)).toBeUndefined();
    expect(normalizeActionType(7)).toBeUndefined();
  });
});

describe("buttonConfigFromButtonSection", () => {
  it("reads flat button* keys and normalizes legacy values", () => {
    expect(
      buttonConfigFromButtonSection({
        buttonLabel: "Go",
        buttonType: "scroll",
        buttonTarget: "sec-1",
        buttonStyle: "primary",
        buttonSubtitle: "sub",
      }),
    ).toEqual({
      label: "Go",
      type: "scroll-to-section",
      target: "sec-1",
      style: "solid",
      subtitle: "sub",
    });
  });

  it("yields undefined fields for missing / non-string values", () => {
    expect(buttonConfigFromButtonSection({})).toEqual({
      label: undefined,
      type: undefined,
      target: undefined,
      style: undefined,
      subtitle: undefined,
    });
  });
});

describe("buttonConfigToButtonSection", () => {
  it("writes only defined keys back to flat button* keys", () => {
    expect(buttonConfigToButtonSection({ label: "Go", style: "gradient" })).toEqual({
      buttonLabel: "Go",
      buttonStyle: "gradient",
    });
  });

  it("round-trips a canonical config", () => {
    const cfg = {
      label: "Buy",
      type: "whatsapp" as const,
      target: "+123",
      style: "outline" as const,
      subtitle: "now",
    };
    const flat = buttonConfigToButtonSection(cfg);
    expect(buttonConfigFromButtonSection(flat)).toEqual(cfg);
  });

  it("emits an explicit undefined for a present-but-undefined key (clear semantics)", () => {
    // "Page default" in the editor sends { style: undefined }; the key must
    // survive so the store clears the field instead of ignoring the patch.
    const out = buttonConfigToButtonSection({ style: undefined });
    expect(Object.keys(out)).toEqual(["buttonStyle"]);
    expect(out.buttonStyle).toBeUndefined();
  });

  it("omits keys absent from the patch", () => {
    expect(Object.keys(buttonConfigToButtonSection({ label: "Go" }))).toEqual(["buttonLabel"]);
  });
});

describe("normalizeAnimate", () => {
  it("passes through on/off and maps anything else to undefined", () => {
    expect(normalizeAnimate("on")).toBe("on");
    expect(normalizeAnimate("off")).toBe("off");
    expect(normalizeAnimate("page-default")).toBeUndefined();
    expect(normalizeAnimate(undefined)).toBeUndefined();
    expect(normalizeAnimate("yes")).toBeUndefined();
  });
});

describe("shouldAnimateButton", () => {
  it("on/off override the default; undefined follows it", () => {
    expect(shouldAnimateButton("on", false)).toBe(true);
    expect(shouldAnimateButton("off", true)).toBe(false);
    expect(shouldAnimateButton(undefined, true)).toBe(true);
    expect(shouldAnimateButton(undefined, false)).toBe(false);
  });
});

describe("per-button animate round-trips (section surfaces)", () => {
  it("button section: buttonAnimate ⇄ config.animate", () => {
    expect(buttonConfigFromButtonSection({ buttonAnimate: "off" }).animate).toBe("off");
    expect(buttonConfigToButtonSection({ animate: "on" })).toEqual({ buttonAnimate: "on" });
    // explicit clear (Default) survives as a present-but-undefined key
    const cleared = buttonConfigToButtonSection({ animate: undefined });
    expect(Object.keys(cleared)).toEqual(["buttonAnimate"]);
    expect(cleared.buttonAnimate).toBeUndefined();
  });

  it("pricing tier: ctaAnimate ⇄ config.animate", () => {
    expect(buttonConfigFromPricingTier({ ctaAnimate: "on" }).animate).toBe("on");
    expect(pricingTierFromButtonConfig({ animate: "off" })).toEqual({ ctaAnimate: "off" });
  });

  it("link item: animate ⇄ config.animate", () => {
    expect(buttonConfigFromLinkItem({ animate: "off" }).animate).toBe("off");
    expect(linkItemFromButtonConfig({ animate: "on" })).toEqual({ animate: "on" });
  });
});

describe("pricing tier adapters", () => {
  it("reads a tier's flat cta* keys with normalization (legacy type)", () => {
    expect(
      buttonConfigFromPricingTier({
        ctaLabel: "Buy",
        ctaType: "scroll",
        ctaTarget: "sec-1",
        ctaStyle: "primary",
      }),
    ).toEqual({ label: "Buy", type: "scroll-to-section", target: "sec-1", style: "solid" });
  });

  it("defaults to an all-undefined config for an empty tier", () => {
    expect(buttonConfigFromPricingTier({})).toEqual({
      label: undefined,
      type: undefined,
      target: undefined,
      style: undefined,
    });
  });

  it("writes only present keys back to flat cta* keys", () => {
    expect(pricingTierFromButtonConfig({ label: "Go", style: "gradient" })).toEqual({
      ctaLabel: "Go",
      ctaStyle: "gradient",
    });
  });

  it("emits an explicit undefined for a present-but-undefined style (clear semantics)", () => {
    const out = pricingTierFromButtonConfig({ style: undefined });
    expect(Object.keys(out)).toEqual(["ctaStyle"]);
    expect(out.ctaStyle).toBeUndefined();
  });

  it("round-trips a canonical config", () => {
    const cfg = { label: "Buy", type: "whatsapp" as const, target: "+123", style: "outline" as const };
    expect(buttonConfigFromPricingTier(pricingTierFromButtonConfig(cfg))).toEqual(cfg);
  });
});

describe("link item adapters", () => {
  it("reads a link item with normalization (legacy type)", () => {
    expect(
      buttonConfigFromLinkItem({ label: "Chat", type: "whatsapp", target: "+1", style: "secondary" }),
    ).toEqual({ label: "Chat", type: "whatsapp", target: "+1", style: "secondary" });
  });

  it("writes only present keys back to the link item's keys", () => {
    expect(linkItemFromButtonConfig({ label: "Go", style: "outline" })).toEqual({
      label: "Go",
      style: "outline",
    });
  });

  it("emits an explicit undefined for a present-but-undefined style (clear semantics)", () => {
    const out = linkItemFromButtonConfig({ style: undefined });
    expect(Object.keys(out)).toEqual(["style"]);
    expect(out.style).toBeUndefined();
  });

  it("round-trips a canonical config", () => {
    const cfg = { label: "Go", type: "url" as const, target: "https://x", style: "gradient" as const };
    expect(buttonConfigFromLinkItem(linkItemFromButtonConfig(cfg))).toEqual(cfg);
  });
});

describe("hero slot adapters", () => {
  it("reads the four hero slots (main/secondary/cta3/cta4) with normalization", () => {
    const page = {
      main_cta_label: "Main",
      main_cta_type: "url",
      main_cta_target: "https://a.example",
      main_cta_style: "gradient",
      secondary_cta_label: "Second",
      secondary_cta_type: "scroll",
      secondary_cta_target: "sec-2",
      secondary_cta_style: "primary",
      cta3_label: "Three",
      cta4_label: "Four",
    };
    const buttons = heroButtonsFromPage(page);
    expect(buttons).toHaveLength(4);
    expect(buttons[0]).toEqual({
      label: "Main",
      type: "url",
      target: "https://a.example",
      style: "gradient",
    });
    // legacy "scroll" → "scroll-to-section", legacy "primary" → "solid"
    expect(buttons[1]).toEqual({
      label: "Second",
      type: "scroll-to-section",
      target: "sec-2",
      style: "solid",
    });
    expect(buttons[2]?.label).toBe("Three");
    expect(buttons[3]?.label).toBe("Four");
  });

  it("heroButtonConfigFromPage reads a single slot by prefix", () => {
    expect(
      heroButtonConfigFromPage({ cta3_label: "X", cta3_type: "whatsapp" }, "cta3"),
    ).toEqual({ label: "X", type: "whatsapp", target: undefined, style: undefined });
  });

  it("heroButtonToPageFields writes only defined keys under the prefix", () => {
    expect(heroButtonToPageFields("secondary_cta", { style: "secondary" })).toEqual({
      secondary_cta_style: "secondary",
    });
    expect(
      heroButtonToPageFields("main_cta", { label: "Hi", type: "url", target: "x", style: "solid" }),
    ).toEqual({
      main_cta_label: "Hi",
      main_cta_type: "url",
      main_cta_target: "x",
      main_cta_style: "solid",
    });
  });

  it("heroButtonToPageFields emits an explicit undefined clear for a present-but-undefined style", () => {
    const out = heroButtonToPageFields("cta3", { style: undefined });
    expect(Object.keys(out)).toEqual(["cta3_style"]);
    expect(out.cta3_style).toBeUndefined();
  });
});
