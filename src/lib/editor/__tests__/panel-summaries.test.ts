import { describe, it, expect } from "vitest";
import type { Page } from "@/types";
import { THEME_PRESETS } from "@/components/editor/panels/ThemesEditor";
import {
  COLOUR_FIELD_COUNT,
  colourSummary,
  consentDependentSummary,
  presetSummary,
  typographySummary,
  githubSummary,
  assignedSectionsSummary,
} from "../panel-summaries";

function makePage(overrides: Partial<Page> = {}): Page {
  return { id: "p1", ...overrides } as Page;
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
      const preset = THEME_PRESETS[0];
      const page = makePage({
        color_primary: preset.colors.color_primary,
        color_background: preset.colors.color_background,
      });
      const count = THEME_PRESETS.length.toString();
      expect(presetSummary(page)).toBe(`${preset.name} · ${count} presets`);
    });

    it("reports Custom when colours match no preset", () => {
      const page = makePage({ color_primary: "#abcabc", color_background: "#010203" });
      const count = THEME_PRESETS.length.toString();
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
});
