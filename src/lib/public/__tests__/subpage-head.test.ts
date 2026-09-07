import { describe, it, expect } from "vitest";
import {
  isAdvancedSeoEnabled,
  subPageHeadFields,
  resolveSubPageCanonical,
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
    expect(isAdvancedSeoEnabled({ canonical_url: "https://x.com" })).toBe(true);
  });
});

describe("resolveSubPageCanonical", () => {
  const basePage = { canonical_url: "https://acme.com" } as unknown as Page;

  it("emits the per-page override verbatim (trimmed) when Advanced SEO is on", () => {
    expect(
      resolveSubPageCanonical(
        basePage,
        { advanced_seo: true, canonical_url: "  https://acme.es/otra-pagina  " },
        "eventos",
      ),
    ).toBe("https://acme.es/otra-pagina");
  });

  it("auto-enables when only a canonical override is set (legacy, no flag)", () => {
    expect(
      resolveSubPageCanonical(basePage, { canonical_url: "https://acme.es/x" }, "eventos"),
    ).toBe("https://acme.es/x");
  });

  it("ignores the override when Advanced SEO is explicitly off → derives base + slug", () => {
    expect(
      resolveSubPageCanonical(
        basePage,
        { advanced_seo: false, canonical_url: "https://acme.es/x" },
        "eventos",
      ),
    ).toBe("https://acme.com/eventos");
  });

  it("ignores a blank / whitespace-only override → derives base + slug", () => {
    expect(
      resolveSubPageCanonical(basePage, { advanced_seo: true, canonical_url: "   " }, "eventos"),
    ).toBe("https://acme.com/eventos");
  });

  it("derives base + slug when no override is present, trimming trailing slashes", () => {
    expect(
      resolveSubPageCanonical(
        { canonical_url: "https://acme.com/" } as unknown as Page,
        {},
        "eventos",
      ),
    ).toBe("https://acme.com/eventos");
    // Home page (empty slug) → base + "/".
    expect(resolveSubPageCanonical(basePage, {}, "")).toBe("https://acme.com/");
    expect(resolveSubPageCanonical(basePage, {}, undefined)).toBe("https://acme.com/");
  });

  it("returns undefined when there is no override and no site base", () => {
    expect(resolveSubPageCanonical(undefined, undefined, "eventos")).toBeUndefined();
    expect(resolveSubPageCanonical({} as unknown as Page, {}, "eventos")).toBeUndefined();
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
