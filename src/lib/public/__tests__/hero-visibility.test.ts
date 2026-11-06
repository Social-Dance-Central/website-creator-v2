import { describe, it, expect } from "vitest";
import { heroHasContentBelowLogo, isHeroEffectivelyVisible } from "@/lib/public/hero-visibility";
import type { Page } from "@/types";

function page(overrides: Partial<Page>): Page {
  return {
    id: "p1",
    title: "",
    ...overrides,
  } as unknown as Page;
}

describe("isHeroEffectivelyVisible", () => {
  it("is false when the master toggle is explicitly off (even with content)", () => {
    expect(
      isHeroEffectivelyVisible(page({ show_hero_section: false, title: "Dance For Charity" })),
    ).toBe(false);
  });

  it("is false when show_hero_section is undefined and every content flag is off/empty", () => {
    // Mirrors the affected Dance For Charity page: hero image set but no visible content.
    expect(
      isHeroEffectivelyVisible(
        page({
          title: "Dance For Charity",
          tagline: "Dancing for a cause",
          location_text: "Brighton, United Kingdom",
          start_date: "2027-04-30",
          hero_image: "https://example.com/hero.jpg",
          hero_background_type: "image",
          main_cta_label: "Get your Tickets",
          show_hero_logo: false,
          show_hero_title: false,
          show_hero_tagline: false,
          show_hero_location: false,
          show_hero_dates: false,
          show_hero_buttons: false,
          show_media_card: false,
        }),
      ),
    ).toBe(false);
  });

  it("is true when the title is shown and non-empty (default show_hero_title)", () => {
    expect(isHeroEffectivelyVisible(page({ title: "Dance For Charity" }))).toBe(true);
  });

  it("is false when the title is shown but empty", () => {
    expect(isHeroEffectivelyVisible(page({ title: "   " }))).toBe(false);
  });

  it("counts each content sub-flag individually when enabled with content", () => {
    const base: Partial<Page> = {
      show_hero_title: false,
      show_hero_tagline: false,
      show_hero_location: false,
      show_hero_dates: false,
      show_hero_buttons: false,
      show_media_card: false,
      show_hero_logo: false,
    };
    expect(isHeroEffectivelyVisible(page({ ...base, show_hero_tagline: true, tagline: "x" }))).toBe(true);
    expect(isHeroEffectivelyVisible(page({ ...base, show_hero_location: true, location_text: "x" }))).toBe(true);
    expect(isHeroEffectivelyVisible(page({ ...base, show_hero_dates: true, end_date: "2027-05-02" }))).toBe(true);
    expect(isHeroEffectivelyVisible(page({ ...base, show_hero_logo: true, logo: "l.png" }))).toBe(true);
    // A home-page-only hero logo counts on its own (no main logo needed).
    expect(isHeroEffectivelyVisible(page({ ...base, show_hero_logo: true, hero_logo: "h.png" }))).toBe(true);
    expect(isHeroEffectivelyVisible(page({ ...base, show_hero_logo: true, hero_logo: "  " }))).toBe(false);
    expect(isHeroEffectivelyVisible(page({ ...base, show_hero_buttons: true, cta3_label: "Go" }))).toBe(true);
    expect(
      isHeroEffectivelyVisible(page({ ...base, show_media_card: true, hero_image: "h.jpg", hero_background_type: "image" })),
    ).toBe(true);
  });

  it("does NOT count a decorative background image alone as visible (D1)", () => {
    expect(
      isHeroEffectivelyVisible(
        page({
          show_hero_title: false,
          show_hero_tagline: false,
          show_hero_location: false,
          show_hero_dates: false,
          show_hero_buttons: false,
          show_media_card: false,
          hero_image: "https://example.com/hero.jpg",
          hero_background_type: "image",
        }),
      ),
    ).toBe(false);
  });

  it("ignores an enabled sub-flag when its underlying content is empty", () => {
    expect(
      isHeroEffectivelyVisible(
        page({
          show_hero_title: false,
          show_hero_tagline: true,
          tagline: "",
          show_hero_location: true,
          location_text: undefined,
          show_hero_buttons: true,
          main_cta_label: "",
        }),
      ),
    ).toBe(false);
  });
});

describe("heroHasContentBelowLogo", () => {
  it("is false when only the logo shows", () => {
    expect(
      heroHasContentBelowLogo(
        page({
          title: "Fest", tagline: "Tag", location_text: "Amsterdam", start_date: "2026-11-27",
          show_hero_logo: true, logo: "https://cdn.test/l.png",
          show_hero_title: false, show_hero_tagline: false, show_hero_location: false, show_hero_dates: false,
          show_hero_buttons: false,
        }),
      ),
    ).toBe(false);
  });

  it("is true when a title, tagline, info line or button renders below the logo", () => {
    expect(heroHasContentBelowLogo(page({ title: "Fest" }))).toBe(true);
    expect(heroHasContentBelowLogo(page({ show_hero_title: false, location_text: "Amsterdam" }))).toBe(true);
    expect(heroHasContentBelowLogo(page({ show_hero_title: false, main_cta_label: "Tickets" }))).toBe(true);
  });
});
