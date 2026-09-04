import { describe, it, expect } from "vitest";
import {
  resolveSwitcherPlacement,
  buildLanguageSwitcherSlots,
  type SwitcherColors,
} from "../language-switcher-slots";
import type { Page } from "@/types";

const COLORS: SwitcherColors = {
  navText: "#fff",
  nav: "#000",
  text: "#111",
  background: "#eee",
};

function page(overrides: Partial<Page> = {}): Page {
  return { enable_language_picker: true, ...overrides } as Page;
}

const TWO = ["en", "es"];

describe("resolveSwitcherPlacement", () => {
  it("returns null when the master toggle is off (default)", () => {
    expect(resolveSwitcherPlacement(page({ enable_language_picker: undefined }), TWO)).toBeNull();
    expect(resolveSwitcherPlacement(page({ enable_language_picker: false }), TWO)).toBeNull();
  });

  it("returns null with a single language even when enabled", () => {
    expect(resolveSwitcherPlacement(page(), ["en"])).toBeNull();
  });

  it("returns null for the hidden position", () => {
    expect(resolveSwitcherPlacement(page({ language_switcher_position: "hidden" }), TWO)).toBeNull();
  });

  it("defaults to navbar and honors each explicit position", () => {
    expect(resolveSwitcherPlacement(page(), TWO)).toBe("navbar");
    for (const pos of ["navbar", "hero", "footer", "floating"] as const) {
      expect(resolveSwitcherPlacement(page({ language_switcher_position: pos }), TWO)).toBe(pos);
    }
  });
});

describe("buildLanguageSwitcherSlots", () => {
  const base = {
    enabledLanguages: TWO,
    currentLanguage: "en",
    onLanguageChange: () => {},
    colors: COLORS,
  };

  it("produces only navbarProps for the navbar placement, with style + colors", () => {
    const slots = buildLanguageSwitcherSlots({
      ...base,
      page: page({ language_switcher_position: "navbar", language_switcher_style: "flags-only" }),
    });
    expect(slots.placement).toBe("navbar");
    expect(slots.navbarProps?.languageSwitcherStyle).toBe("flags-only");
    expect(slots.navbarProps?.languageSwitcherTextColor).toBe(COLORS.navText);
    expect(slots.navbarProps?.languageSwitcherBgColor).toBe(COLORS.nav);
    expect(slots.heroNode).toBeNull();
    expect(slots.footerNode).toBeNull();
    expect(slots.floatingNode).toBeNull();
  });

  it("custom colors override the defaults", () => {
    const slots = buildLanguageSwitcherSlots({
      ...base,
      page: page({ language_switcher_text_color: "#abcabc", language_switcher_bg_color: "#123123" }),
    });
    expect(slots.navbarProps?.languageSwitcherTextColor).toBe("#abcabc");
    expect(slots.navbarProps?.languageSwitcherBgColor).toBe("#123123");
  });

  it("builds a hero node only for the hero placement", () => {
    const slots = buildLanguageSwitcherSlots({
      ...base,
      page: page({ language_switcher_position: "hero" }),
    });
    expect(slots.heroNode).not.toBeNull();
    expect(slots.navbarProps).toBeNull();
    expect(slots.footerNode).toBeNull();
    expect(slots.floatingNode).toBeNull();
  });

  it("builds a footer node only for the footer placement", () => {
    const slots = buildLanguageSwitcherSlots({
      ...base,
      page: page({ language_switcher_position: "footer" }),
    });
    expect(slots.footerNode).not.toBeNull();
    expect(slots.heroNode).toBeNull();
  });

  it("builds a floating node only for the floating placement", () => {
    const slots = buildLanguageSwitcherSlots({
      ...base,
      page: page({ language_switcher_position: "floating" }),
    });
    expect(slots.floatingNode).not.toBeNull();
    expect(slots.navbarProps).toBeNull();
  });

  it("returns all-null when disabled", () => {
    const slots = buildLanguageSwitcherSlots({
      ...base,
      page: page({ enable_language_picker: false }),
    });
    expect(slots.placement).toBeNull();
    expect(slots.navbarProps).toBeNull();
    expect(slots.heroNode).toBeNull();
    expect(slots.footerNode).toBeNull();
    expect(slots.floatingNode).toBeNull();
  });
});
