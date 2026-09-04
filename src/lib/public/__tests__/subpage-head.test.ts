import { describe, it, expect } from "vitest";
import {
  isAdvancedSeoEnabled,
  subPageHeadFields,
} from "@/lib/public/subpage-head";
import type { Page, Section } from "@/types";

const page = {
  title: "Acme Co",
  seo_title: "Acme Co — Site SEO",
  seo_description: "Site-wide description",
} as unknown as Page;

function mainSection(content: Record<string, unknown>): Section {
  return {
    id: "s1",
    type: "metadata",
    label: "Contact",
    content,
  } as unknown as Section;
}

describe("isAdvancedSeoEnabled", () => {
  it("is false for undefined / empty content", () => {
    expect(isAdvancedSeoEnabled(undefined)).toBe(false);
    expect(isAdvancedSeoEnabled({})).toBe(false);
  });

  it("honors an explicit boolean flag over any legacy heuristic", () => {
    expect(isAdvancedSeoEnabled({ advanced_seo: true })).toBe(true);
    // Explicit false wins even when overrides are present.
    expect(
      isAdvancedSeoEnabled({ advanced_seo: false, seo_title: "x", noindex: true }),
    ).toBe(false);
  });

  it("treats legacy pages (no flag) with existing overrides as enabled", () => {
    expect(isAdvancedSeoEnabled({ seo_title: "Legacy" })).toBe(true);
    expect(isAdvancedSeoEnabled({ seo_description: "Legacy" })).toBe(true);
    expect(isAdvancedSeoEnabled({ noindex: true })).toBe(true);
  });
});

describe("subPageHeadFields — Advanced SEO gating", () => {
  it("uses the per-page override when Advanced SEO is enabled", () => {
    const fields = subPageHeadFields(
      page,
      mainSection({
        advanced_seo: true,
        seo_title: "Custom Title",
        seo_description: "Custom description",
      }),
    );
    expect(fields.title).toBe("Custom Title");
    expect(fields.description).toBe("Custom description");
  });

  it("ignores the per-page override when Advanced SEO is disabled", () => {
    const fields = subPageHeadFields(
      page,
      mainSection({
        advanced_seo: false,
        seo_title: "Custom Title",
        seo_description: "Custom description",
      }),
    );
    // Falls back to the synthesized "<label> | <siteTitle>" and site-wide SEO.
    expect(fields.title).toBe("Contact | Acme Co — Site SEO");
    expect(fields.description).toBe("Site-wide description");
  });
});
