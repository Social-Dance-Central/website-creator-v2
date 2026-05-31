import { isV1FullPage, convertV1FullPage } from "@/lib/v1-page-import";

const V1_FULL_PAGE = {
  id: "old-page-id",
  owner_id: "old-owner",
  slug: "old-slug",
  created_at: "2020-01-01T00:00:00Z",
  page_views: 999,
  title: "Mi Página",
  tagline: "Baila con nosotros",
  status: "published",
  hero_layout: "centered",
  font_heading: "Unbounded",
  font_body: "Open Sans",
  // renamed-in-v2 fields
  color_card_background: "#111111",
  color_secondary_text: "#222222",
  color_footer_background: "#333333",
  og_image: "https://example.com/og.jpg",
  color_primary: "#ff0000",
  cookie_consent_enabled: true,
  social_links: [{ platform: "instagram", url: "https://instagram.com/x" }],
  sections: [
    {
      id: 1000,
      show: true,
      type: "button",
      label: "Contáctanos",
      layout: "full-width",
      content: {
        buttonType: "whatsapp",
        buttonLabel: "Escríbenos",
        buttonTarget: "+34 600",
        formTitle: "Apúntate",
        notificationEmail: "x@example.com",
        fields: [{ id: "f1", type: "text", label: "Nombre", required: true }],
      },
      navigation_mode: "menu",
    },
  ],
};

const SECTIONS_ONLY = {
  exportVersion: "1.0",
  exportDate: "2026-01-01T00:00:00Z",
  sectionCount: 1,
  sections: [{ id: 1, type: "about", label: "x", layout: "card", show: true, content: { text: "<p>hi</p>" } }],
};

describe("isV1FullPage", () => {
  it("detects a full page object", () => {
    expect(isV1FullPage(V1_FULL_PAGE)).toBe(true);
  });

  it("returns false for a sections-only export", () => {
    expect(isV1FullPage(SECTIONS_ONLY)).toBe(false);
  });

  it("returns false for arrays and non-objects", () => {
    expect(isV1FullPage([{ id: 1 }])).toBe(false);
    expect(isV1FullPage("nope")).toBe(false);
    expect(isV1FullPage(null)).toBe(false);
  });
});

describe("convertV1FullPage", () => {
  const { updates, sectionCount, warnings } = convertV1FullPage(JSON.stringify(V1_FULL_PAGE));
  const u = updates as Record<string, unknown>;

  it("applies v1→v2 field renames", () => {
    expect(u.color_card).toBe("#111111");
    expect(u.color_text_secondary).toBe("#222222");
    expect(u.color_footer).toBe("#333333");
    expect(u.seo_image).toBe("https://example.com/og.jpg");
  });

  it("keeps known page fields", () => {
    expect(u.title).toBe("Mi Página");
    expect(u.color_primary).toBe("#ff0000");
    expect(u.font_heading).toBe("Unbounded");
    expect(u.cookie_consent_enabled).toBe(true);
  });

  it("drops identity / system / slug fields", () => {
    expect(u.id).toBeUndefined();
    expect(u.owner_id).toBeUndefined();
    expect(u.created_at).toBeUndefined();
    expect(u.page_views).toBeUndefined();
    expect(u.slug).toBeUndefined();
  });

  it("converts sections (button → button + form) with fresh UUID ids", () => {
    expect(sectionCount).toBe(2);
    const sections = updates.sections ?? [];
    expect(sections.map((s) => s.type).sort()).toEqual(["button", "form"]);
    for (const s of sections) {
      expect(s.id).toMatch(/^[0-9a-f-]{36}$/i);
    }
  });

  it("reports no warnings for a clean file", () => {
    expect(warnings).toEqual([]);
  });

  it("throws on a sections-only file with a helpful message", () => {
    expect(() => convertV1FullPage(JSON.stringify(SECTIONS_ONLY))).toThrow(/full v1 page export/i);
  });

  it("throws on invalid JSON", () => {
    expect(() => convertV1FullPage("not json")).toThrow(/Invalid JSON/i);
  });

  it("skips fields with the wrong type instead of failing the whole import", () => {
    const bad = { title: "ok", color_primary: 12345, sections: [] };
    const res = convertV1FullPage(JSON.stringify(bad));
    const ru = res.updates as Record<string, unknown>;
    expect(ru.title).toBe("ok");
    expect(ru.color_primary).toBeUndefined();
    expect(res.warnings).toContain("color_primary");
  });
});

describe("convertV1FullPage — scroll-target remapping", () => {
  const V1_WITH_TARGETS = {
    title: "T",
    main_cta_type: "scroll-to-section",
    main_cta_target: "555", // points at the about section below (by old id)
    floating_cta_type: "url",
    floating_cta_target: "https://example.com", // not a section id → untouched
    sections: [
      { id: 555, type: "about", label: "Target", layout: "card", show: true, content: { text: "<p>hi</p>" } },
      {
        id: 777,
        type: "button",
        label: "Go",
        layout: "card",
        show: true,
        content: { buttonType: "scroll", buttonTarget: "555", buttonLabel: "Jump" },
      },
    ],
  };

  const { updates } = convertV1FullPage(JSON.stringify(V1_WITH_TARGETS));
  const u = updates as Record<string, unknown>;
  const target = (updates.sections ?? []).find((s) => s.label === "Target");

  it("remaps a page-level scroll CTA target to the new section id", () => {
    expect(target).toBeDefined();
    expect(u.main_cta_target).toBe(target?.id);
    expect(u.main_cta_target).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it("remaps a section button's scroll target to the new section id", () => {
    const button = (updates.sections ?? []).find((s) => s.type === "button");
    const content = button?.content as Record<string, unknown>;
    expect(content.buttonTarget).toBe(target?.id);
  });

  it("leaves non-section CTA targets (URLs) untouched", () => {
    expect(u.floating_cta_target).toBe("https://example.com");
  });
});
