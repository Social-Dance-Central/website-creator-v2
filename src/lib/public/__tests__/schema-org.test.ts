import { describe, it, expect } from "vitest";
import { buildSchemaOrgSchemas, getOgLocale } from "@/lib/public/schema-org";
import type { Page, Section } from "@/types";

function basePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "My Title",
    tagline: "My Tagline",
    ...overrides,
  } as Page;
}

describe("buildSchemaOrgSchemas", () => {
  it("always emits a WebSite schema with the site title/description and origin", () => {
    const schemas = buildSchemaOrgSchemas({
      page: basePage({ seo_title: "SEO T", seo_description: "SEO D" }),
      origin: "https://example.com",
    });
    const website = schemas.find((s) => s["@type"] === "WebSite");
    expect(website).toMatchObject({
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: "SEO T",
      description: "SEO D",
      url: "https://example.com",
    });
  });

  it("omits the Organization schema when there is no business name", () => {
    const schemas = buildSchemaOrgSchemas({ page: basePage(), origin: "https://example.com" });
    expect(schemas.some((s) => s["@type"] === "Organization")).toBe(false);
  });

  it("emits an Organization schema (with logo + socials) when business_name is set", () => {
    const schemas = buildSchemaOrgSchemas({
      page: basePage({
        business_name: "Acme Dance",
        business_email: "hi@acme.test",
        social_links: [{ platform: "instagram", url: "https://instagram.com/acme" }],
      }),
      logo: "https://cdn.example.com/logo.png",
      origin: "https://example.com",
    });
    const org = schemas.find((s) => s["@type"] === "Organization");
    expect(org).toMatchObject({
      "@type": "Organization",
      name: "Acme Dance",
      email: "hi@acme.test",
      logo: "https://cdn.example.com/logo.png",
      sameAs: ["https://instagram.com/acme"],
    });
  });

  it("adds inLanguage + availableLanguage for multi-language sites", () => {
    const schemas = buildSchemaOrgSchemas({
      page: basePage(),
      currentLanguage: "es",
      enabledLanguages: ["es", "en"],
      origin: "https://example.com",
    });
    const website = schemas.find((s) => s["@type"] === "WebSite");
    expect(website?.inLanguage).toBe("es");
    expect(website?.availableLanguage).toEqual([
      { "@type": "Language", name: "es" },
      { "@type": "Language", name: "en" },
    ]);
  });

  it("builds a FAQPage schema from the first visible info section", () => {
    const sections = [
      {
        id: "s1",
        type: "info",
        show: true,
        content: { items: [{ title: "Q?", content: "<p>A!</p>" }] },
      },
    ] as unknown as Section[];
    const schemas = buildSchemaOrgSchemas({
      page: basePage({ sections }),
      origin: "https://example.com",
    });
    const faq = schemas.find((s) => s["@type"] === "FAQPage");
    expect(faq).toBeDefined();
    expect((faq?.mainEntity as unknown[]).length).toBe(1);
  });
});

describe("getOgLocale", () => {
  it("maps known language codes to their OG locale", () => {
    expect(getOgLocale("en")).toBe("en_US");
    expect(getOgLocale("es")).toBe("es_ES");
    expect(getOgLocale("fr")).toBe("fr_FR");
    expect(getOgLocale("no")).toBe("nb_NO");
  });

  it("falls back to lang_LANG for unknown codes", () => {
    expect(getOgLocale("xx")).toBe("xx_XX");
  });
});
