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

  it("emits a hand-typed business website as an absolute https URL", () => {
    const schemas = buildSchemaOrgSchemas({
      page: basePage({
        business_name: "Acme Dance",
        business_website: "www.acme.test",
        business_type: "dance_event",
        start_date: "2027-03-01",
      }),
      origin: "https://example.com",
    });
    expect(schemas.find((s) => s["@type"] === "Organization")?.url).toBe("https://www.acme.test");
    expect(schemas.find((s) => s["@type"] === "DanceEvent")?.url).toBe("https://www.acme.test");
  });

  it("falls back to the origin when the business website is unusable", () => {
    const schemas = buildSchemaOrgSchemas({
      page: basePage({ business_name: "Acme Dance", business_website: "/contact" }),
      origin: "https://example.com",
    });
    expect(schemas.find((s) => s["@type"] === "Organization")?.url).toBe("https://example.com");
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
          { platform: "email", url: "hello@acme.com" }, // an address, not a profile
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

  describe("route-scoped FAQPage", () => {
    const info = (id: string, items: Array<{ title: unknown; content: unknown }>, show = true) =>
      ({ id, type: "info", show, content: { items } }) as unknown as Section;
    const faqOf = (sections: Section[] | undefined, page = basePage()) =>
      buildSchemaOrgSchemas({ page, sections, origin: "https://example.com" }).find(
        (s) => s["@type"] === "FAQPage",
      );

    it("builds a FAQPage from the visible info section of the route", () => {
      const faq = faqOf([info("s1", [{ title: "Q?", content: "<p>A!</p>" }])]);
      expect(faq).toBeDefined();
      expect(faq?.mainEntity).toEqual([
        { "@type": "Question", name: "Q?", acceptedAnswer: { "@type": "Answer", text: "A!" } },
      ]);
    });

    it("decodes entities once: an escaped tag stays literal, a real tag is stripped", () => {
      const faq = faqOf([
        info("s1", [
          { title: "Q&amp;A", content: "&amp;lt;b&amp;gt; and <b>bold</b> &amp; more" },
        ]),
      ]);
      expect(faq?.mainEntity).toEqual([
        {
          "@type": "Question",
          name: "Q&A",
          acceptedAnswer: { "@type": "Answer", text: "&lt;b&gt; and bold & more" },
        },
      ]);
    });

    it("emits NO FAQPage when the route has no sections (or none are passed)", () => {
      expect(faqOf([])).toBeUndefined();
      expect(faqOf(undefined)).toBeUndefined();
    });

    it("ignores the whole-document page.sections: only the route's sections count", () => {
      const docInfo = info("home-faq", [{ title: "Home Q", content: "Home A" }]);
      // Sub-page route passes its own sections (no info) → no FAQ even though the
      // document contains an info section elsewhere.
      expect(faqOf([], basePage({ sections: [docInfo] }))).toBeUndefined();
      // And the sub-page's own FAQ is used, not the document's first one.
      const faq = faqOf(
        [info("sub-faq", [{ title: "Sub Q", content: "Sub A" }])],
        basePage({ sections: [docInfo] }),
      );
      expect((faq?.mainEntity as Array<{ name: string }>).map((q) => q.name)).toEqual(["Sub Q"]);
    });

    it("concatenates items from several visible info sections, skipping hidden and non-info ones", () => {
      const faq = faqOf([
        info("a", [{ title: "Q1", content: "A1" }]),
        info("hidden", [{ title: "Hidden", content: "Hidden" }], false),
        { id: "t", type: "text", show: true, content: {} } as unknown as Section,
        info("b", [{ title: "Q2", content: "A2" }, { title: 5, content: "bad" }]),
      ]);
      expect((faq?.mainEntity as Array<{ name: string }>).map((q) => q.name)).toEqual(["Q1", "Q2"]);
    });

    it("emits no FAQPage when no info item yields a valid question and answer", () => {
      expect(faqOf([info("a", [{ title: "<p></p>", content: "A" }])])).toBeUndefined();
    });
  });

  describe("geo + opening hours (business block only)", () => {
    const biz = (overrides: Partial<Page> = {}) =>
      buildSchemaOrgSchemas({
        page: basePage({ business_name: "Clinica", business_type: "medical", ...overrides }),
        origin: "https://example.com",
      }).find((s) => s["@type"] === "MedicalBusiness");

    it("emits GeoCoordinates when both coordinates are valid (numbers or strings)", () => {
      expect(biz({ business_latitude: "38.8403", business_longitude: -0.1252 })?.geo).toEqual({
        "@type": "GeoCoordinates",
        latitude: 38.8403,
        longitude: -0.1252,
      });
    });

    it("accepts a decimal comma and surrounding whitespace", () => {
      expect(biz({ business_latitude: " 38,8403 ", business_longitude: "-0,1252" })?.geo).toMatchObject({
        latitude: 38.8403,
        longitude: -0.1252,
      });
    });

    it.each([
      ["only latitude", { business_latitude: "38.8" }],
      ["only longitude", { business_longitude: "1.5" }],
      ["blank strings", { business_latitude: "", business_longitude: "  " }],
      ["non-numeric", { business_latitude: "abc", business_longitude: "1" }],
      ["latitude out of range", { business_latitude: "91", business_longitude: "1" }],
      ["longitude out of range", { business_latitude: "10", business_longitude: "-181" }],
      ["Infinity", { business_latitude: Number.POSITIVE_INFINITY, business_longitude: 1 }],
      ["NaN", { business_latitude: Number.NaN, business_longitude: 1 }],
    ] as Array<[string, Partial<Page>]>)("omits geo for %s", (_name, overrides) => {
      expect(biz(overrides)).toBeDefined();
      expect(biz(overrides)).not.toHaveProperty("geo");
    });

    it("accepts the range boundaries", () => {
      expect(biz({ business_latitude: 90, business_longitude: -180 })?.geo).toMatchObject({
        latitude: 90,
        longitude: -180,
      });
    });

    it("emits one OpeningHoursSpecification per valid row, Monday-first", () => {
      const spec = biz({
        business_opening_hours: [
          { days: ["Friday", "Monday", "Tuesday"], opens: "09:00", closes: "13:30" },
          { days: ["Saturday"], opens: "10:00", closes: "14:00" },
        ],
      })?.openingHoursSpecification;
      expect(spec).toEqual([
        {
          "@type": "OpeningHoursSpecification",
          dayOfWeek: ["Monday", "Tuesday", "Friday"],
          opens: "09:00",
          closes: "13:30",
        },
        {
          "@type": "OpeningHoursSpecification",
          dayOfWeek: ["Saturday"],
          opens: "10:00",
          closes: "14:00",
        },
      ]);
    });

    it("skips invalid rows and unknown day names; omits the key when nothing survives", () => {
      const spec = biz({
        business_opening_hours: [
          { days: ["Monday"], opens: "9:00", closes: "13:00" }, // not zero-padded
          { days: ["Monday"], opens: "09:00", closes: "24:00" }, // out of range
          { days: ["Monday"], opens: "09:00", closes: "13:60" },
          { days: [], opens: "09:00", closes: "13:00" }, // no days
          { days: ["Lunes", "Funday"], opens: "09:00", closes: "13:00" }, // unknown days
          { days: ["Sunday", "Funday"], opens: "00:00", closes: "23:59" }, // kept, Funday dropped
          null as unknown as never,
        ],
      })?.openingHoursSpecification;
      expect(spec).toEqual([
        {
          "@type": "OpeningHoursSpecification",
          dayOfWeek: ["Sunday"],
          opens: "00:00",
          closes: "23:59",
        },
      ]);
      expect(
        biz({ business_opening_hours: [{ days: [], opens: "x", closes: "y" }] }),
      ).not.toHaveProperty("openingHoursSpecification");
    });

    it("tolerates a non-array business_opening_hours (raw exported JSON)", () => {
      const org = biz({ business_opening_hours: "Mon-Fri" as unknown as never });
      expect(org).toBeDefined();
      expect(org).not.toHaveProperty("openingHoursSpecification");
    });

    it("never emits geo/hours on event business types (org block or DanceEvent)", () => {
      const schemas = buildSchemaOrgSchemas({
        page: basePage({
          business_name: "Fest",
          business_type: "dance_event",
          start_date: "2026-10-01",
          business_latitude: "10",
          business_longitude: "10",
          business_opening_hours: [{ days: ["Monday"], opens: "09:00", closes: "10:00" }],
        }),
        origin: "https://example.com",
      });
      for (const s of schemas) {
        expect(s).not.toHaveProperty("geo");
        expect(s).not.toHaveProperty("openingHoursSpecification");
      }
    });

    it("never emits aggregateRating or hasOfferCatalog", () => {
      const org = biz({ business_latitude: "1", business_longitude: "1" });
      expect(org).not.toHaveProperty("aggregateRating");
      expect(org).not.toHaveProperty("hasOfferCatalog");
    });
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
