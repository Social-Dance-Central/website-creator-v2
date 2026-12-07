import { describe, it, expect } from "vitest";
import type { Page, Section } from "@/types";
import { COLOR_PRESETS } from "@/lib/editor/color-presets";
import {
  COLOUR_FIELD_COUNT,
  colourSummary,
  consentDependentSummary,
  presetSummary,
  typographySummary,
  githubSummary,
  assignedSectionsSummary,
  pageSettingsSummary,
  advancedSeoSummary,
  sectionTypeSummary,
  sectionContentSummary,
  titleStyleSummary,
  cardBackgroundSummary,
} from "../panel-summaries";

function makePage(overrides: Partial<Page> = {}): Page {
  return { id: "p1", ...overrides } as Page;
}

function makeNode(overrides: Partial<Section> = {}): Section {
  return { id: "s1", type: "metadata", show: true, ...overrides } as Section;
}

describe("panel-summaries", () => {
  describe("colourSummary", () => {
    it("reports the field count with no overrides on a bare page", () => {
      expect(colourSummary(makePage())).toBe("21 fields");
      expect(COLOUR_FIELD_COUNT).toBe(21);
    });

    it("counts three explicit colours as overridden", () => {
      const page = makePage({
        color_primary: "#111111",
        color_background: "#ffffff",
        color_accent: "#ff0000",
      });
      expect(colourSummary(page)).toBe("21 fields · 3 overridden");
    });

    it("ignores empty-string colours", () => {
      const page = makePage({ color_primary: "" });
      expect(colourSummary(page)).toBe("21 fields");
    });
  });

  describe("typographySummary", () => {
    it("falls back to the default pairing", () => {
      expect(typographySummary(makePage())).toBe("Outfit + Inter");
    });

    it("renders the page's own fonts", () => {
      expect(
        typographySummary(makePage({ font_heading: "Poppins", font_body: "Roboto" })),
      ).toBe("Poppins + Roboto");
    });
  });

  describe("presetSummary", () => {
    it("identifies a preset from its primary + background", () => {
      const preset = COLOR_PRESETS[0]!;
      const page = makePage({
        color_primary: preset.colors.color_primary,
        color_background: preset.colors.color_background,
      });
      const count = COLOR_PRESETS.length.toString();
      expect(presetSummary(page)).toBe(`${preset.name} · ${count} presets`);
    });

    it("reports Custom when colours match no preset", () => {
      const page = makePage({ color_primary: "#abcabc", color_background: "#010203" });
      const count = COLOR_PRESETS.length.toString();
      expect(presetSummary(page)).toBe(`Custom · ${count} presets`);
    });
  });

  describe("consentDependentSummary", () => {
    it("returns 'Needs cookie banner' when consent is explicitly disabled", () => {
      const page = makePage({ cookie_consent_enabled: false });
      expect(consentDependentSummary(page, true)).toBe("Needs cookie banner");
    });

    it("returns On/Off based on the feature flag when the banner is available", () => {
      expect(consentDependentSummary(makePage(), true)).toBe("On");
      expect(consentDependentSummary(makePage(), false)).toBe("Off");
    });
  });

  describe("githubSummary", () => {
    it("returns 'Not set' with no repo", () => {
      expect(githubSummary(makePage())).toBe("Not set");
    });
    it("returns the repo name when set", () => {
      expect(githubSummary(makePage({ github_repo_name: "my-site" }))).toBe("my-site");
    });
  });

  describe("assignedSectionsSummary", () => {
    it("returns 'None' at zero and a count otherwise", () => {
      expect(assignedSectionsSummary(0)).toBe("None");
      expect(assignedSectionsSummary(4)).toBe("4 assigned");
    });
  });

  describe("pageSettingsSummary", () => {
    it("returns the URL when a page owns a slug", () => {
      expect(
        pageSettingsSummary(makeNode({ navigation_mode: "page", page_slug: "workshops" })),
      ).toBe("/workshops");
      expect(
        pageSettingsSummary(makeNode({ navigation_mode: "hidden", page_slug: "secret" })),
      ).toBe("/secret");
    });

    it("falls back to the kind label without a slug", () => {
      expect(pageSettingsSummary(makeNode({ navigation_mode: "page" }))).toBe("Sub-page");
      expect(pageSettingsSummary(makeNode({ navigation_mode: "submenu" }))).toBe("Submenu");
      expect(pageSettingsSummary(makeNode({ navigation_mode: "hidden" }))).toBe("Hidden page");
    });

    it("says a hidden page is not published, whatever its kind", () => {
      expect(pageSettingsSummary(makeNode({ navigation_mode: "page", page_slug: "workshops", show: false }))).toBe("Not published");
      expect(pageSettingsSummary(makeNode({ navigation_mode: "external", show: false }))).toBe("Not published");
    });

    it("ignores a slug on a submenu (no own URL)", () => {
      expect(
        pageSettingsSummary(makeNode({ navigation_mode: "submenu", page_slug: "ignored" })),
      ).toBe("Submenu");
    });
  });

  describe("advancedSeoSummary", () => {
    it("maps the enable flag to On/Off", () => {
      expect(advancedSeoSummary(true)).toBe("On");
      expect(advancedSeoSummary(false)).toBe("Off");
    });
  });

  describe("sectionTypeSummary", () => {
    function makeSection(overrides: Partial<Section> = {}): Section {
      return { id: "s1", type: "about", layout: "card", content: {}, ...overrides } as Section;
    }

    it("combines the type label and layout label", () => {
      expect(
        sectionTypeSummary(makeSection({ type: "enhanced_gallery", layout: "card-half" })),
      ).toBe("Enhanced Gallery · 2 Cards");
    });

    it("falls back to just the type label for an unknown layout", () => {
      expect(
        sectionTypeSummary(makeSection({ type: "about", layout: "mystery" as Section["layout"] })),
      ).toBe("About");
    });
  });

  describe("sectionContentSummary", () => {
    function makeSection(content: Record<string, unknown>, type = "enhanced_gallery"): Section {
      return { id: "s1", type, layout: "card", content } as Section;
    }

    it("counts the first populated collection in content", () => {
      expect(sectionContentSummary(makeSection({ images: [1, 2, 3, 4, 5, 6] }))).toBe(
        "6 images",
      );
    });

    it("humanises underscored collection keys", () => {
      expect(
        sectionContentSummary(makeSection({ pricing_tiers: [1, 2, 3] }, "pricing")),
      ).toBe("3 pricing tiers");
    });

    it("humanises camelCase collection keys", () => {
      expect(
        sectionContentSummary(makeSection({ carouselImages: [1, 2, 3, 4, 5] }, "image_carousel")),
      ).toBe("5 carousel images");
      expect(
        sectionContentSummary(makeSection({ enhancedGalleryImages: [1, 2] })),
      ).toBe("2 enhanced gallery images");
    });

    it("falls back to the type label when there is no collection", () => {
      expect(sectionContentSummary(makeSection({ text: "hi" }, "about"))).toBe("About");
    });

    it("ignores empty arrays and falls back to the type label", () => {
      expect(sectionContentSummary(makeSection({ images: [] }, "enhanced_gallery"))).toBe("Enhanced Gallery");
    });
  });

  describe("titleStyleSummary", () => {
    function makeSection(overrides: Partial<Section> = {}): Section {
      return { id: "s1", type: "about", layout: "card", content: {}, ...overrides } as Section;
    }

    it("defaults to H2 · left", () => {
      expect(titleStyleSummary(makeSection())).toBe("H2 · left");
    });

    it("uppercases the heading level and echoes the alignment", () => {
      expect(
        titleStyleSummary(makeSection({ title_heading_level: "h1", title_alignment: "center" })),
      ).toBe("H1 · center");
    });
  });

  describe("cardBackgroundSummary", () => {
    function makeSection(overrides: Partial<Section> = {}): Section {
      return { id: "s1", type: "about", layout: "card", content: {}, ...overrides } as Section;
    }

    it("returns Default when unset or explicitly default", () => {
      expect(cardBackgroundSummary(makeSection())).toBe("Default");
      expect(cardBackgroundSummary(makeSection({ card_background_type: "default" }))).toBe(
        "Default",
      );
    });

    it("capitalises a set background type", () => {
      expect(cardBackgroundSummary(makeSection({ card_background_type: "gradient" }))).toBe(
        "Gradient",
      );
      expect(cardBackgroundSummary(makeSection({ card_background_type: "image" }))).toBe(
        "Image",
      );
    });
  });
});
