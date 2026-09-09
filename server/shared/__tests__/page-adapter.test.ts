// @vitest-environment node
import { describe, it, expect } from "vitest";

import { rpcResponseToAppPage, dbSectionToApp } from "../page-adapter.js";
import type {
  DbSection,
  RpcFullPage,
  RpcSectionEntry,
  RpcPageRow,
  RpcSettingsRow,
} from "../page-adapter.js";

// ---------------------------------------------------------------------------
// Fixture helpers
// ---------------------------------------------------------------------------

function makeDbSection(overrides: Partial<DbSection> = {}): DbSection {
  return {
    id: "sect-1",
    page_id: "page-1",
    type: "about",
    layout: "card",
    sort_order: 0,
    visible: true,
    label: "About",
    description: null,
    bg_type: "default",
    bg_value: null,
    content: { bio: "hello" },
    design: {},
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

function makeSectionEntry(overrides: Partial<DbSection> = {}): RpcSectionEntry {
  return { section: makeDbSection(overrides), translations: [] };
}

function makePageRow(overrides: Partial<RpcPageRow> = {}): RpcPageRow {
  return {
    id: "page-1",
    owner_id: "user-1",
    slug: "my-event",
    status: "draft",
    default_locale: "en",
    hero_layout: "centered",
    hero_content: {
      title: "My Event",
      tagline: "The best event",
      logo: "https://example.com/logo.png",
    },
    nav_mode: "menu",
    nav_links: [],
    social_links: [{ platform: "instagram", url: "https://instagram.com/me" }],
    custom_css: null,
    custom_head_html: null,
    published_at: null,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
    theme_id: null,
    ...overrides,
  };
}

function makeSettingsRow(overrides: Partial<RpcSettingsRow> = {}): RpcSettingsRow {
  return {
    meta_title: "SEO Title",
    meta_description: "SEO Description",
    og_image_url: "https://example.com/og.png",
    favicon_url: null,
    google_analytics_id: null,
    custom_domain: null,
    settings: {
      color_primary: "#ff0000",
      font_heading: "Inter",
      business_name: "ACME",
      github_repo_name: "my-org/my-repo",
    },
    ...overrides,
  };
}

function makeRpcFullPage(sections: RpcSectionEntry[] = []): RpcFullPage {
  return {
    page: makePageRow(),
    settings: makeSettingsRow(),
    sections,
    translations: [],
    blog_posts: [],
  };
}

// ---------------------------------------------------------------------------
// SECTION-DROP GUARD (headline regression test)
// ---------------------------------------------------------------------------

describe("rpcResponseToAppPage — section-drop guard", () => {
  it("preserves every section's id/type/sort_order 1:1 and in order for N sections", () => {
    const sectionSpecs = [
      { id: "s-1", type: "hero", sort_order: 0 },
      { id: "s-2", type: "about", sort_order: 1 },
      { id: "s-3", type: "gallery", sort_order: 2 },
      { id: "s-4", type: "pricing", sort_order: 3 },
      { id: "s-5", type: "footer-cta", sort_order: 4 },
    ];
    const entries = sectionSpecs.map((spec) =>
      makeSectionEntry({ id: spec.id, type: spec.type, sort_order: spec.sort_order }),
    );
    const rpc = makeRpcFullPage(entries);

    const page = rpcResponseToAppPage(rpc);
    const sections = page.sections as Array<Record<string, unknown>>;

    expect(Array.isArray(sections)).toBe(true);
    expect(sections).toHaveLength(sectionSpecs.length);

    sections.forEach((section, i) => {
      expect(section.id).toBe(sectionSpecs[i]!.id);
      expect(section.type).toBe(sectionSpecs[i]!.type);
      expect(section.sort_order).toBe(sectionSpecs[i]!.sort_order);
    });
  });
});

// ---------------------------------------------------------------------------
// dbSectionToApp: bg_type/bg_value resolution, design extraction, show, cleanup
// ---------------------------------------------------------------------------

describe("dbSectionToApp", () => {
  it("bg_type=solid maps bg_value to background_color", () => {
    const app = dbSectionToApp(makeDbSection({ bg_type: "solid", bg_value: "#123456" }));
    expect(app.background_type).toBe("solid");
    expect(app.background_color).toBe("#123456");
    expect(app.background_image).toBeUndefined();
    expect(app.background_video).toBeUndefined();
  });

  it("bg_type=gradient maps bg_value to background_color", () => {
    const app = dbSectionToApp(makeDbSection({ bg_type: "gradient", bg_value: "#aabbcc" }));
    expect(app.background_type).toBe("gradient");
    expect(app.background_color).toBe("#aabbcc");
  });

  it("bg_type=image maps bg_value to background_image", () => {
    const app = dbSectionToApp(
      makeDbSection({ bg_type: "image", bg_value: "https://example.com/img.jpg" }),
    );
    expect(app.background_type).toBe("image");
    expect(app.background_image).toBe("https://example.com/img.jpg");
    expect(app.background_color).toBeUndefined();
  });

  it("bg_type=video maps bg_value to background_video", () => {
    const app = dbSectionToApp(
      makeDbSection({ bg_type: "video", bg_value: "https://example.com/vid.mp4" }),
    );
    expect(app.background_type).toBe("video");
    expect(app.background_video).toBe("https://example.com/vid.mp4");
  });

  it("bg_type=default produces no background_type", () => {
    const app = dbSectionToApp(makeDbSection({ bg_type: "default", bg_value: null }));
    expect(app.background_type).toBeUndefined();
    expect(app.background_color).toBeUndefined();
    expect(app.background_image).toBeUndefined();
    expect(app.background_video).toBeUndefined();
  });

  it("extracts design jsonb fields (card_style, title_alignment, gradient_start)", () => {
    const app = dbSectionToApp(
      makeDbSection({
        design: {
          card_style: "borderless",
          title_alignment: "center",
          gradient_start: "#fff000",
        },
      }),
    );
    expect(app.card_style).toBe("borderless");
    expect(app.title_alignment).toBe("center");
    expect(app.gradient_start).toBe("#fff000");
  });

  it("maps visible: true to show: true", () => {
    const app = dbSectionToApp(makeDbSection({ visible: true }));
    expect(app.show).toBe(true);
  });

  it("maps visible: false to show: false", () => {
    const app = dbSectionToApp(makeDbSection({ visible: false }));
    expect(app.show).toBe(false);
  });

  it("strips keys whose resolved value is undefined", () => {
    const app = dbSectionToApp(makeDbSection({ bg_type: "default", bg_value: null, design: {} }));
    // background_color/image/video and every unset design field must not appear
    // as own keys on the returned object at all (filtered, not just undefined).
    expect(Object.prototype.hasOwnProperty.call(app, "background_color")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(app, "background_image")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(app, "background_video")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(app, "card_style")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(app, "background_type")).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Card-grid background migration (idempotent, page-adapter.ts ~210-231)
// ---------------------------------------------------------------------------

describe("dbSectionToApp — card-grid background migration", () => {
  it("moves an in-line solid background into the card slot for card-half and resets the line bg", () => {
    const app = dbSectionToApp(
      makeDbSection({ layout: "card-half", bg_type: "solid", bg_value: "#abcdef" }),
    );
    expect(app.card_background_type).toBe("solid");
    expect(app.card_background_color).toBe("#abcdef");
    expect(app.background_type).toBeUndefined();
    expect(app.background_color).toBeUndefined();
  });

  it("moves an in-line background for card-third and card-quarter layouts", () => {
    const third = dbSectionToApp(
      makeDbSection({ layout: "card-third", bg_type: "image", bg_value: "https://img.example/a.jpg" }),
    );
    expect(third.card_background_type).toBe("image");
    expect(third.card_background_image).toBe("https://img.example/a.jpg");
    expect(third.background_type).toBeUndefined();

    const quarter = dbSectionToApp(
      makeDbSection({ layout: "card-quarter", bg_type: "video", bg_value: "https://vid.example/a.mp4" }),
    );
    expect(quarter.card_background_type).toBe("video");
    expect(quarter.card_background_video).toBe("https://vid.example/a.mp4");
    expect(quarter.background_type).toBeUndefined();
  });

  it("does not migrate when card_background_type is already set (idempotent no-op)", () => {
    // Construct a section shaped as already-migrated app output: a real line
    // background still present (as dbSectionToApp reads raw DB rows, not its
    // own output) PLUS an existing card_background_type in the design jsonb.
    // Running dbSectionToApp again must leave the existing card background
    // untouched instead of overwriting it with the line background.
    const db = makeDbSection({
      layout: "card-third",
      bg_type: "solid",
      bg_value: "#111111",
      design: { card_background_type: "image", card_background_image: "https://already.example/c.img" },
    });

    const firstPass = dbSectionToApp(db);
    expect(firstPass.card_background_type).toBe("image");
    expect(firstPass.card_background_image).toBe("https://already.example/c.img");
    // Line background is untouched because migration guard did not fire.
    expect(firstPass.background_type).toBe("solid");
    expect(firstPass.background_color).toBe("#111111");

    // Re-running on an equivalent already-migrated row is a no-op: identical output.
    const secondPass = dbSectionToApp(db);
    expect(secondPass).toEqual(firstPass);
  });

  it("does not migrate non-card-grid layouts even with a real background", () => {
    const app = dbSectionToApp(
      makeDbSection({ layout: "full-width", bg_type: "solid", bg_value: "#020202" }),
    );
    expect(app.background_type).toBe("solid");
    expect(app.background_color).toBe("#020202");
    expect(app.card_background_type).toBeUndefined();
  });

  it("does not migrate a card-grid layout with a default (no) background", () => {
    const app = dbSectionToApp(makeDbSection({ layout: "card-quarter", bg_type: "default" }));
    expect(app.background_type).toBeUndefined();
    expect(app.card_background_type).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// rpcResponseToAppPage: field unpacking
// ---------------------------------------------------------------------------

describe("rpcResponseToAppPage — field unpacking", () => {
  it("reads HERO_CONTENT_FIELDS values from page.hero_content", () => {
    const rpc = makeRpcFullPage([
      makeSectionEntry(),
    ]);
    rpc.page.hero_content = {
      ...rpc.page.hero_content,
      title: "Hero Title",
      tagline: "Hero Tagline",
      hero_image: "https://example.com/hero.jpg",
      show_hero_scroll_indicator: true,
      hero_scroll_icon: "chevron",
    };

    const page = rpcResponseToAppPage(rpc);
    expect(page.title).toBe("Hero Title");
    expect(page.tagline).toBe("Hero Tagline");
    expect(page.hero_image).toBe("https://example.com/hero.jpg");
    expect(page.show_hero_scroll_indicator).toBe(true);
    expect(page.hero_scroll_icon).toBe("chevron");
  });

  it("reads SETTINGS_JSONB_FIELDS values from settings.settings", () => {
    const rpc = makeRpcFullPage([]);
    rpc.settings = makeSettingsRow({
      settings: {
        color_primary: "#ff00ff",
        font_heading: "Poppins",
        business_name: "My Biz",
        main_cta_label: "Book now",
      },
    });

    const page = rpcResponseToAppPage(rpc);
    expect(page.color_primary).toBe("#ff00ff");
    expect(page.font_heading).toBe("Poppins");
    expect(page.business_name).toBe("My Biz");
    expect(page.main_cta_label).toBe("Book now");
  });

  it("reads default_language from page.default_locale", () => {
    const rpc = makeRpcFullPage([]);
    rpc.page = makePageRow({ default_locale: "es" });
    const page = rpcResponseToAppPage(rpc);
    expect(page.default_language).toBe("es");
  });

  it("reads SEO fields from the settings meta columns", () => {
    const rpc = makeRpcFullPage([]);
    rpc.settings = makeSettingsRow({
      meta_title: "My SEO Title",
      meta_description: "My SEO Description",
      og_image_url: "https://example.com/og2.png",
    });
    const page = rpcResponseToAppPage(rpc);
    expect(page.seo_title).toBe("My SEO Title");
    expect(page.seo_description).toBe("My SEO Description");
    expect(page.seo_image).toBe("https://example.com/og2.png");
  });
});

// ---------------------------------------------------------------------------
// Per-locale section overrides
// ---------------------------------------------------------------------------

describe("rpcResponseToAppPage — per-locale section overrides", () => {
  it("folds a section translation into translations[locale].sections[sectionId]", () => {
    const entry: RpcSectionEntry = {
      section: makeDbSection({ id: "sect-42" }),
      translations: [
        {
          locale: "fr",
          content: { bio: "Bonjour" },
          label: "À propos",
          description: "Une description",
        },
      ],
    };
    const rpc = makeRpcFullPage([entry]);

    const page = rpcResponseToAppPage(rpc);
    const translations = page.translations as Record<string, { sections?: Record<string, unknown> }>;
    expect(translations).toBeDefined();
    expect(translations["fr"]).toBeDefined();
    expect(translations["fr"]!.sections?.["sect-42"]).toEqual({
      content: { bio: "Bonjour" },
      label: "À propos",
      description: "Une description",
    });
  });
});

// ---------------------------------------------------------------------------
// Robustness
// ---------------------------------------------------------------------------

describe("rpcResponseToAppPage — robustness", () => {
  it("tolerates settings: null without throwing", () => {
    const rpc = makeRpcFullPage([]);
    rpc.settings = null;
    expect(() => rpcResponseToAppPage(rpc)).not.toThrow();
    const page = rpcResponseToAppPage(rpc);
    expect(page.seo_title).toBeUndefined();
    expect(page.color_primary).toBeUndefined();
  });

  it("returns an empty array (not undefined) for sections: []", () => {
    const rpc = makeRpcFullPage([]);
    const page = rpcResponseToAppPage(rpc);
    expect(page.sections).toEqual([]);
    expect(Array.isArray(page.sections)).toBe(true);
  });
});
