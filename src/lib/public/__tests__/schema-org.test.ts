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

  it("L-2b: does not throw when social_links is not an array (tolerant of runtime-bad data)", () => {
    const schemas = buildSchemaOrgSchemas({
      page: basePage({
        business_name: "Acme Dance",
        // Exported sites render page JSON raw (never Zod-parsed), so this can
        // be anything at runtime even though the type says SocialLink[].
        social_links: "not-an-array" as unknown as Page["social_links"],
      }),
      origin: "https://example.com",
    });
    const org = schemas.find((s) => s["@type"] === "Organization");
    expect(org?.sameAs).toBeUndefined();
  });

  it("L-2b: drops non-object/url-less entries instead of throwing", () => {
    const schemas = buildSchemaOrgSchemas({
      page: basePage({
        business_name: "Acme Dance",
        social_links: [
          { platform: "instagram", url: "https://instagram.com/acme" },
          null,
          "not-an-object",
          { platform: "facebook" }, // no url
          { platform: "tiktok", url: "https://tiktok.com/@acme" },
        ] as unknown as Page["social_links"],
      }),
      origin: "https://example.com",
    });
    const org = schemas.find((s) => s["@type"] === "Organization");
    expect(org?.sameAs).toEqual([
      "https://instagram.com/acme",
      "https://tiktok.com/@acme",
    ]);
  });

  it("keeps @type Organization and a bare streetAddress when no local-SEO fields are set", () => {
    const schemas = buildSchemaOrgSchemas({
      page: basePage({ business_name: "Acme Dance", business_address: "123 Main St" }),
      origin: "https://example.com",
    });
    const org = schemas.find((s) => ["Organization"].includes(s["@type"] as string));
    expect(org?.["@type"]).toBe("Organization");
    expect(org?.address).toEqual({ "@type": "PostalAddress", streetAddress: "123 Main St" });
  });

  it("maps business_type to the matching schema.org @type", () => {
    const schemas = buildSchemaOrgSchemas({
      page: basePage({ business_name: "Physio Clinic", business_type: "physiotherapy" }),
      origin: "https://example.com",
    });
    const org = schemas.find((s) => s["@type"] === "Physiotherapy");
    expect(org).toBeDefined();
  });

  it("falls back to Organization for an unknown business_type", () => {
    const schemas = buildSchemaOrgSchemas({
      page: basePage({ business_name: "Acme", business_type: "not-a-real-type" }),
      origin: "https://example.com",
    });
    expect(schemas.some((s) => s["@type"] === "Organization")).toBe(true);
  });

  it("emits a full PostalAddress when structured address parts are present", () => {
    const schemas = buildSchemaOrgSchemas({
      page: basePage({
        business_name: "Acme",
        business_type: "local_business",
        business_address: "123 Main St",
        business_locality: "Springfield",
        business_region: "IL",
        business_postal_code: "62704",
        business_country: "US",
      }),
      origin: "https://example.com",
    });
    const org = schemas.find((s) => s["@type"] === "LocalBusiness");
    expect(org?.address).toEqual({
      "@type": "PostalAddress",
      streetAddress: "123 Main St",
      addressLocality: "Springfield",
      addressRegion: "IL",
      postalCode: "62704",
      addressCountry: "US",
    });
  });

  it("emits a DanceEvent (from hero dates/location) for an event business_type", () => {
    const schemas = buildSchemaOrgSchemas({
      page: basePage({
        business_name: "Bachata Fest",
        business_type: "dance_event",
        start_date: "2026-10-01",
        end_date: "2026-10-03",
        location_text: "Barcelona, Spain",
        business_address: "Gran Via 1",
        business_locality: "Barcelona",
      }),
      origin: "https://example.com",
    });
    const event = schemas.find((s) => s["@type"] === "DanceEvent");
    expect(event).toMatchObject({
      "@type": "DanceEvent",
      name: "Bachata Fest",
      startDate: "2026-10-01",
      endDate: "2026-10-03",
      eventStatus: "https://schema.org/EventScheduled",
      organizer: { "@type": "Organization", name: "Bachata Fest" },
    });
    expect(event?.location).toEqual({
      "@type": "Place",
      name: "Barcelona, Spain",
      address: {
        "@type": "PostalAddress",
        streetAddress: "Gran Via 1",
        addressLocality: "Barcelona",
      },
    });
  });

  it("keeps the Organization @type as Organization (not DanceEvent) for an event type", () => {
    const schemas = buildSchemaOrgSchemas({
      page: basePage({
        business_name: "Bachata Fest",
        business_type: "dance_event",
        start_date: "2026-10-01",
      }),
      origin: "https://example.com",
    });
    const org = schemas.find((s) => s.name === "Bachata Fest" && s["@type"] === "Organization");
    expect(org).toBeDefined();
    expect(schemas.some((s) => s["@type"] === "DanceEvent")).toBe(true);
  });

  it("omits the DanceEvent when an event type has no start_date", () => {
    const schemas = buildSchemaOrgSchemas({
      page: basePage({ business_name: "Bachata Fest", business_type: "dance_event" }),
      origin: "https://example.com",
    });
    expect(schemas.some((s) => s["@type"] === "DanceEvent")).toBe(false);
  });

  it("does not emit a DanceEvent for a non-event type even with a start_date", () => {
    const schemas = buildSchemaOrgSchemas({
      page: basePage({
        business_name: "Studio",
        business_type: "dance_school",
        start_date: "2026-10-01",
      }),
      origin: "https://example.com",
    });
    expect(schemas.some((s) => s["@type"] === "DanceEvent")).toBe(false);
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
