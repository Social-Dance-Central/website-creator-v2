import { describe, it, expect } from "vitest";
import { pageSchema, lenientPageSchema, APP_IDENTITY_MAX } from "../page";
import { buildSection } from "@/test/fixtures/all-sections-page";

function minimalPage(overrides: Record<string, unknown> = {}) {
  return {
    id: "page-1",
    owner_id: "owner-1",
    ...overrides,
  };
}

describe("pageSchema", () => {
  it("round-trips a fully valid page", () => {
    const raw = minimalPage({
      title: "My Page",
      sections: [buildSection("about", 0)],
      social_links: [{ platform: "instagram", url: "https://instagram.com/x" }],
    });

    const result = pageSchema.parse(raw);
    expect(result.id).toBe("page-1");
    expect(result.owner_id).toBe("owner-1");
    expect(result.title).toBe("My Page");
    expect(result.sections).toHaveLength(1);
    expect(result.sections?.[0]?.type).toBe("about");
  });

  it("keeps a saved hidden-scoreboard order, dropping bad ids, and never fails on a malformed one", () => {
    expect(pageSchema.parse(minimalPage({ app_scores_hidden_order: ["b", 3, "", "a"] })).app_scores_hidden_order).toEqual(["b", "a"]);
    expect(pageSchema.parse(minimalPage({ app_scores_hidden_order: "b,a" })).app_scores_hidden_order).toBeUndefined();
    expect(pageSchema.parse(minimalPage({ app_scores_hidden_image: "https://cdn.example/a.png" })).app_scores_hidden_image).toBe(
      "https://cdn.example/a.png",
    );
  });

  it("accepts local-SEO fields (business_type, structured address)", () => {
    const result = pageSchema.parse(
      minimalPage({
        business_name: "Acme",
        business_type: "physiotherapy",
        business_locality: "Madrid",
        business_region: "Community of Madrid",
        business_postal_code: "28001",
        business_country: "ES",
      }),
    );
    expect(result.business_type).toBe("physiotherapy");
    expect(result.business_locality).toBe("Madrid");
    expect(result.business_country).toBe("ES");
  });

  it("fails the whole page when a section is malformed", () => {
    const raw = minimalPage({
      sections: [{ id: "bad", type: "totally_new_type", content: {} }], // missing base fields (label/show/sort_order/layout)
    });

    const result = pageSchema.safeParse(raw);
    expect(result.success).toBe(false);
  });

  it("still passes STRICT pageSchema when a translation carries a rich section-content override (unknown keys + item arrays)", () => {
    // A page whose only "issue" is a translator-authored override with legacy/unknown
    // keys and a nested item array must NOT demote to the lenient read path — the
    // named sectionContentOverrideSchema (src/schemas/translation.ts) stays
    // `.loose()` + all-optional specifically so this never fails strict.
    const section = buildSection("about", 0);
    const richContentOverride = {
      title: "Titre",
      text: "Bonjour",
      // Legacy/unknown key — must round-trip via passthrough.
      buttonAnimate: "pulse",
      // Nested item array (e.g. FAQ items) — must round-trip untouched.
      items: [{ id: "item-1", question: "Q", answer: "A" }],
    };
    const raw = minimalPage({
      title: "My Page",
      sections: [section],
      translations: {
        fr: {
          title: "Ma Page",
          sections: {
            [section.id]: {
              label: "À propos",
              content: richContentOverride,
            },
          },
        },
      },
    });

    const result = pageSchema.safeParse(raw);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.translations?.fr?.sections?.[section.id]?.content).toEqual(
        richContentOverride,
      );
    }
  });
});

describe("lenientPageSchema", () => {
  it("degrades a single malformed/unknown-type section instead of failing the whole page", () => {
    const goodSection = buildSection("about", 0);
    const unknownSection = {
      id: "sec-unknown",
      label: "Mystery",
      show: true,
      sort_order: 1,
      layout: "card",
      type: "totally_new_type",
      content: { foo: "bar" },
    };

    const raw = minimalPage({
      title: "Degraded Page",
      sections: [goodSection, unknownSection],
    });

    const result = lenientPageSchema.parse(raw);
    expect(result.sections).toHaveLength(2);
    expect(result.sections?.[0]?.type).toBe("about");

    const degraded = result.sections?.[1];
    expect(degraded?.type).toBe("totally_new_type");
    expect(degraded?.id).toBe("sec-unknown");
    expect(degraded?.content).toEqual({ foo: "bar" });
  });

  it("still fails when the degraded section is missing required base fields", () => {
    const raw = minimalPage({
      sections: [{ type: "totally_new_type", content: {} }], // no id/label/show/sort_order/layout
    });

    const result = lenientPageSchema.safeParse(raw);
    expect(result.success).toBe(false);
  });
});

describe("pageSchema — business geo + opening hours", () => {
  it("accepts string or numeric coordinates and opening-hours rows (with passthrough keys)", () => {
    const result = pageSchema.parse(
      minimalPage({
        business_latitude: "38.8403",
        business_longitude: -0.1252,
        business_opening_hours: [
          { id: "r1", days: ["Monday", "Friday"], opens: "09:00", closes: "13:00", extra: 1 },
        ],
      }),
    );
    expect(result.business_latitude).toBe("38.8403");
    expect(result.business_longitude).toBe(-0.1252);
    expect(result.business_opening_hours).toEqual([
      { id: "r1", days: ["Monday", "Friday"], opens: "09:00", closes: "13:00", extra: 1 },
    ]);
  });

  it("rejects a malformed opening-hours row shape (missing times)", () => {
    expect(
      pageSchema.safeParse(minimalPage({ business_opening_hours: [{ days: ["Monday"] }] })).success,
    ).toBe(false);
  });
});

describe("app identity field bounds", () => {
  const long = (n: number) => "x".repeat(n);

  it("keeps values within the bounds untouched", () => {
    const fields = {
      app_name: long(APP_IDENTITY_MAX.name),
      app_short_name: long(APP_IDENTITY_MAX.shortName),
      app_icon: `https://cdn.test/${long(APP_IDENTITY_MAX.icon - 17)}`,
      app_theme_color: long(APP_IDENTITY_MAX.color),
      app_splash_color: "#112233",
    };
    expect(pageSchema.parse(minimalPage(fields))).toMatchObject(fields);
  });

  it("degrades an over-long stored value instead of failing the page load (strict AND lenient)", () => {
    const raw = minimalPage({
      app_name: long(500),
      app_short_name: long(500),
      app_icon: `https://cdn.test/${long(5000)}`,
      app_theme_color: long(500),
      app_splash_color: long(500),
    });
    for (const schema of [pageSchema, lenientPageSchema]) {
      const result = schema.safeParse(raw);
      expect(result.success).toBe(true);
      if (!result.success) continue;
      // Free text is cut to the bound; URLs and colours (a cut would corrupt them) are dropped.
      expect(result.data.app_name).toBe(long(APP_IDENTITY_MAX.name));
      expect(result.data.app_short_name).toBe(long(APP_IDENTITY_MAX.shortName));
      expect(result.data.app_icon).toBeUndefined();
      expect(result.data.app_theme_color).toBeUndefined();
      expect(result.data.app_splash_color).toBeUndefined();
    }
  });

  it("never splits a surrogate pair when cutting a name", () => {
    const result = pageSchema.parse(minimalPage({ app_name: "😀".repeat(100) }));
    expect(Array.from(result.app_name ?? "")).toHaveLength(APP_IDENTITY_MAX.name);
    expect(result.app_name).toBe("😀".repeat(APP_IDENTITY_MAX.name));
  });

  it("still accepts the fields unset and rejects non-strings", () => {
    expect(pageSchema.parse(minimalPage()).app_name).toBeUndefined();
    expect(pageSchema.safeParse(minimalPage({ app_name: 5 })).success).toBe(false);
  });
});

describe("app address / key field bounds", () => {
  const fields = {
    app_wristband_url: `https://${"a".repeat(200)}.com`,
    app_backend_url: `https://${"a".repeat(200)}.com`,
    app_published_url: `https://${"a".repeat(200)}.com`,
    app_backend_anon_key: "k".repeat(3000),
    app_push_public_key: "k".repeat(300),
    app_timezone: "Z".repeat(100),
  };

  it("loads a page with an over-long value (strict AND lenient) with the field dropped", () => {
    for (const schema of [pageSchema, lenientPageSchema]) {
      const result = schema.safeParse(minimalPage(fields));
      expect(result.success).toBe(true);
      if (!result.success) continue;
      for (const key of Object.keys(fields)) {
        expect((result.data as Record<string, unknown>)[key]).toBeUndefined();
      }
    }
  });

  it("keeps in-bound values untouched", () => {
    const ok = { app_wristband_url: "https://social.example.com", app_timezone: "Europe/Madrid" };
    expect(pageSchema.parse(minimalPage(ok))).toMatchObject(ok);
  });
});
