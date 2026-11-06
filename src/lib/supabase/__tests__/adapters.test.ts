import { describe, it, expect } from "vitest";
import { dbSectionToApp, appSectionToDb, rpcResponseToAppPage, appPageToDbWrites } from "../adapters";
import type { RpcFullPage } from "../adapters";
import type { DbSection } from "@shared/page-adapter";
import { pageSchema } from "@/schemas/page";
import type { Section } from "@/types";

// ---------------------------------------------------------------------------
// Helpers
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

function makeRpcFullPage(sectionsOverride: RpcFullPage["sections"] = []): RpcFullPage {
  return {
    page: {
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
      // Canonical admin-guarded column — the source of truth for the export repo.
      github_repo_name: "my-org/my-repo",
    },
    settings: {
      meta_title: "SEO Title",
      meta_description: "SEO Description",
      og_image_url: "https://example.com/og.png",
      google_analytics_id: null,
      custom_domain: null,
      settings: {
        color_primary: "#ff0000",
        font_heading: "Inter",
        business_name: "ACME",
        // Legacy settings-jsonb copy — must be IGNORED now (the column above wins).
        github_repo_name: "stale/settings-copy",
      },
    },
    sections: sectionsOverride,
    translations: [
      {
        locale: "es",
        hero_content: { title: "Mi Evento", tagline: "El mejor evento" },
        meta_title: "SEO ES",
        meta_description: "Descripción SEO",
      },
    ],
    blog_posts: [],
  };
}

// ---------------------------------------------------------------------------
// dbSectionToApp
// ---------------------------------------------------------------------------

describe("dbSectionToApp", () => {
  it("maps visible→show and drops page_id/created_at/updated_at", () => {
    const db = makeDbSection({ visible: false });
    const app = dbSectionToApp(db);
    expect(app.show).toBe(false);
    expect((app as Record<string, unknown>)["visible"]).toBeUndefined();
    expect((app as Record<string, unknown>)["page_id"]).toBeUndefined();
    expect((app as Record<string, unknown>)["created_at"]).toBeUndefined();
    expect((app as Record<string, unknown>)["updated_at"]).toBeUndefined();
  });

  it("passes label and description through", () => {
    const db = makeDbSection({ label: "My Section", description: "A description" });
    const app = dbSectionToApp(db);
    expect(app.label).toBe("My Section");
    expect(app.description).toBe("A description");
  });

  it("bg_type=default: no background_type set", () => {
    const db = makeDbSection({ bg_type: "default" });
    const app = dbSectionToApp(db);
    expect(app.background_type).toBeUndefined();
  });

  it("bg_type=solid: maps bg_value to background_color", () => {
    const db = makeDbSection({ bg_type: "solid", bg_value: "#123456" });
    const app = dbSectionToApp(db);
    expect(app.background_type).toBe("solid");
    expect(app.background_color).toBe("#123456");
    expect(app.background_image).toBeUndefined();
    expect(app.background_video).toBeUndefined();
  });

  it("bg_type=gradient: maps bg_value to background_color", () => {
    const db = makeDbSection({ bg_type: "gradient", bg_value: "#aabbcc" });
    const app = dbSectionToApp(db);
    expect(app.background_type).toBe("gradient");
    expect(app.background_color).toBe("#aabbcc");
  });

  it("bg_type=image: maps bg_value to background_image", () => {
    const db = makeDbSection({ bg_type: "image", bg_value: "https://example.com/img.jpg" });
    const app = dbSectionToApp(db);
    expect(app.background_type).toBe("image");
    expect(app.background_image).toBe("https://example.com/img.jpg");
    expect(app.background_color).toBeUndefined();
  });

  it("bg_type=video: maps bg_value to background_video", () => {
    const db = makeDbSection({ bg_type: "video", bg_value: "https://example.com/vid.mp4" });
    const app = dbSectionToApp(db);
    expect(app.background_type).toBe("video");
    expect(app.background_video).toBe("https://example.com/vid.mp4");
  });

  it("extracts design fields from design jsonb", () => {
    const db = makeDbSection({
      design: {
        card_style: "borderless",
        title_alignment: "center",
        title_color: "#ff0000",
        subtitle_color: "#00ff00",
        show_title: false,
        show_subtitle: false,
        gradient_start: "#fff",
        gradient_end: "#000",
        overlay_opacity: 0.5,
        navigation_mode: "submenu",
        parent_section_id: "parent-1",
        page_slug: "about",
        hidden_location: "main",
        hidden_parent_id: "hp-1",
        divider_type: "wave",
        divider_color: "#eee",
        divider_intensity: "subtle",
      },
    });
    const app = dbSectionToApp(db);
    expect(app.card_style).toBe("borderless");
    expect(app.title_alignment).toBe("center");
    expect(app.title_color).toBe("#ff0000");
    expect(app.subtitle_color).toBe("#00ff00");
    expect(app.show_title).toBe(false);
    expect(app.show_subtitle).toBe(false);
    expect(app.gradient_start).toBe("#fff");
    expect(app.gradient_end).toBe("#000");
    expect(app.overlay_opacity).toBe(0.5);
    expect(app.navigation_mode).toBe("submenu");
    expect(app.parent_section_id).toBe("parent-1");
    expect(app.page_slug).toBe("about");
    expect(app.hidden_location).toBe("main");
    expect(app.hidden_parent_id).toBe("hp-1");
    expect(app.divider_type).toBe("wave");
    expect(app.divider_color).toBe("#eee");
    expect(app.divider_intensity).toBe("subtle");
  });

  it("passes id, type, layout, sort_order, content through", () => {
    const db = makeDbSection({ id: "s99", type: "highlights", layout: "full-width", sort_order: 5 });
    const app = dbSectionToApp(db);
    expect(app.id).toBe("s99");
    expect(app.type).toBe("highlights");
    expect(app.layout).toBe("full-width");
    expect(app.sort_order).toBe(5);
  });

  it("extracts card background fields from design jsonb", () => {
    const db = makeDbSection({
      layout: "card",
      design: {
        card_background_type: "transparent",
        card_background_color: "#123456",
        card_gradient_start: "#111",
        card_gradient_end: "#222",
        card_background_image: "https://card.img",
        card_background_video: "https://card.vid",
        card_overlay_opacity: 40,
      },
    });
    const app = dbSectionToApp(db);
    expect(app.card_background_type).toBe("transparent");
    expect(app.card_background_color).toBe("#123456");
    expect(app.card_gradient_start).toBe("#111");
    expect(app.card_gradient_end).toBe("#222");
    expect(app.card_background_image).toBe("https://card.img");
    expect(app.card_background_video).toBe("https://card.vid");
    expect(app.card_overlay_opacity).toBe(40);
  });
});

// ---------------------------------------------------------------------------
// Card-background migration (read-time shim in dbSectionToApp)
// ---------------------------------------------------------------------------

describe("dbSectionToApp card-grid background (line bg and card bg are independent)", () => {
  it("reads a card-grid image line background as a line background (no card-slot move)", () => {
    const db = makeDbSection({
      layout: "card-third",
      bg_type: "image",
      bg_value: "https://bg.example/img.jpg",
      design: { overlay_opacity: 30 },
    });
    const app = dbSectionToApp(db);
    // The line background is read as a line background, not moved onto the card.
    expect(app.background_type).toBe("image");
    expect(app.background_image).toBe("https://bg.example/img.jpg");
    expect(app.overlay_opacity).toBe(30);
    expect(app.card_background_type).toBeUndefined();
  });

  it("reads a solid card-grid line background as a line background", () => {
    const db = makeDbSection({
      layout: "card-half",
      bg_type: "solid",
      bg_value: "#abcdef",
    });
    const app = dbSectionToApp(db);
    expect(app.background_type).toBe("solid");
    expect(app.background_color).toBe("#abcdef");
    expect(app.card_background_type).toBeUndefined();
  });

  it("reads the card background from the design jsonb alongside a line background", () => {
    const db = makeDbSection({
      layout: "card-third",
      bg_type: "solid",
      bg_value: "#111111",
      design: { card_background_type: "image", card_background_image: "https://c.img" },
    });
    const app = dbSectionToApp(db);
    // Card background comes straight from the design jsonb...
    expect(app.card_background_type).toBe("image");
    expect(app.card_background_image).toBe("https://c.img");
    // ...and the line background comes from bg_type/bg_value, independently.
    expect(app.background_type).toBe("solid");
    expect(app.background_color).toBe("#111111");
  });

  it("does NOT migrate single-card or full-width layouts", () => {
    const single = dbSectionToApp(
      makeDbSection({ layout: "card", bg_type: "image", bg_value: "https://s.img" }),
    );
    expect(single.background_type).toBe("image");
    expect(single.background_image).toBe("https://s.img");
    expect(single.card_background_type).toBeUndefined();

    const full = dbSectionToApp(
      makeDbSection({ layout: "full-width", bg_type: "solid", bg_value: "#020202" }),
    );
    expect(full.background_type).toBe("solid");
    expect(full.card_background_type).toBeUndefined();
  });

  it("leaves a card-grid section with a default background untouched", () => {
    const app = dbSectionToApp(makeDbSection({ layout: "card-quarter", bg_type: "default" }));
    expect(app.background_type).toBeUndefined();
    expect(app.card_background_type).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// appSectionToDb
// ---------------------------------------------------------------------------

describe("appSectionToDb", () => {
  function makeAppSection(overrides: Partial<Section> = {}): Section {
    return {
      id: "sect-app-1",
      type: "about",
      label: "About",
      show: true,
      sort_order: 0,
      layout: "card",
      content: { bio: "world" },
      ...overrides,
    } as Section;
  }

  it("maps show→visible", () => {
    const db = appSectionToDb(makeAppSection({ show: false }));
    expect(db.visible).toBe(false);
  });

  it("maps background_type→bg_type with default fallback", () => {
    const db = appSectionToDb(makeAppSection());
    expect(db.bg_type).toBe("default");
  });

  it("solid: picks background_color for bg_value", () => {
    const db = appSectionToDb(makeAppSection({ background_type: "solid", background_color: "#abcdef" }));
    expect(db.bg_type).toBe("solid");
    expect(db.bg_value).toBe("#abcdef");
  });

  it("gradient: picks background_color for bg_value", () => {
    const db = appSectionToDb(makeAppSection({ background_type: "gradient", background_color: "#112233" }));
    expect(db.bg_type).toBe("gradient");
    expect(db.bg_value).toBe("#112233");
  });

  it("image: picks background_image for bg_value", () => {
    const db = appSectionToDb(makeAppSection({ background_type: "image", background_image: "https://img.example" }));
    expect(db.bg_type).toBe("image");
    expect(db.bg_value).toBe("https://img.example");
  });

  it("video: picks background_video for bg_value", () => {
    const db = appSectionToDb(makeAppSection({ background_type: "video", background_video: "https://vid.example" }));
    expect(db.bg_type).toBe("video");
    expect(db.bg_value).toBe("https://vid.example");
  });

  it("packs design fields into design jsonb", () => {
    const db = appSectionToDb(
      makeAppSection({
        card_style: "borderless",
        title_alignment: "right",
        title_color: "#ff0000",
        subtitle_color: "#00ff00",
        show_title: false,
        show_subtitle: false,
        divider_type: "zigzag",
        divider_intensity: "strong",
      }),
    );
    expect(db.design["card_style"]).toBe("borderless");
    expect(db.design["title_alignment"]).toBe("right");
    expect(db.design["title_color"]).toBe("#ff0000");
    expect(db.design["subtitle_color"]).toBe("#00ff00");
    expect(db.design["show_title"]).toBe(false);
    expect(db.design["show_subtitle"]).toBe(false);
    expect(db.design["divider_type"]).toBe("zigzag");
    expect(db.design["divider_intensity"]).toBe("strong");
  });

  it("passes id, type, layout, sort_order, label, description, content through", () => {
    const db = appSectionToDb(makeAppSection({ id: "s-42", sort_order: 3, label: "Highlights", description: "Desc" }));
    expect(db.id).toBe("s-42");
    expect(db.sort_order).toBe(3);
    expect(db.label).toBe("Highlights");
    expect(db.description).toBe("Desc");
  });
});

// ---------------------------------------------------------------------------
// Round-trip
// ---------------------------------------------------------------------------

describe("round-trip dbSectionToApp → appSectionToDb", () => {
  it("preserves core fields for a solid background section", () => {
    const original = makeDbSection({
      bg_type: "solid",
      bg_value: "#ff0000",
      label: "Hero",
      description: "A hero section",
      design: { card_style: "borderless", overlay_opacity: 0.7 },
    });

    const app = dbSectionToApp(original);
    const roundTripped = appSectionToDb(app);

    expect(roundTripped.id).toBe(original.id);
    expect(roundTripped.type).toBe(original.type);
    expect(roundTripped.layout).toBe(original.layout);
    expect(roundTripped.sort_order).toBe(original.sort_order);
    expect(roundTripped.visible).toBe(original.visible);
    expect(roundTripped.label).toBe(original.label);
    expect(roundTripped.description).toBe(original.description);
    expect(roundTripped.bg_type).toBe(original.bg_type);
    expect(roundTripped.bg_value).toBe(original.bg_value);
    expect(roundTripped.design["card_style"]).toBe("borderless");
    expect(roundTripped.design["overlay_opacity"]).toBe(0.7);
  });

  it("preserves image background round-trip", () => {
    const original = makeDbSection({ bg_type: "image", bg_value: "https://cdn.example/bg.jpg" });
    const app = dbSectionToApp(original);
    const db = appSectionToDb(app);
    expect(db.bg_type).toBe("image");
    expect(db.bg_value).toBe("https://cdn.example/bg.jpg");
  });

  it("preserves full_width_inset through the design jsonb round-trip", () => {
    const original = makeDbSection({ layout: "full-width", design: { full_width_inset: "large" } });
    const app = dbSectionToApp(original);
    expect(app.full_width_inset).toBe("large");
    const db = appSectionToDb(app);
    expect(db.design["full_width_inset"]).toBe("large");
  });
});

// ---------------------------------------------------------------------------
// Mobile line-background image (rides in the design jsonb — bg_value holds the
// single desktop URL, so the mobile variant must NOT be lost on save/load).
// ---------------------------------------------------------------------------

describe("background_image_mobile (design jsonb)", () => {
  it("dbSectionToApp reads background_image_mobile from design jsonb", () => {
    const app = dbSectionToApp(
      makeDbSection({
        bg_type: "image",
        bg_value: "https://cdn.example/desktop.jpg",
        design: { background_image_mobile: "https://cdn.example/mobile.jpg" },
      }),
    );
    expect(app.background_image).toBe("https://cdn.example/desktop.jpg");
    expect(app.background_image_mobile).toBe("https://cdn.example/mobile.jpg");
  });

  it("appSectionToDb packs background_image_mobile into design jsonb (not bg_value)", () => {
    const db = appSectionToDb({
      id: "s-mob",
      type: "about",
      label: "About",
      show: true,
      sort_order: 0,
      layout: "card",
      content: {},
      background_type: "image",
      background_image: "https://cdn.example/desktop.jpg",
      background_image_mobile: "https://cdn.example/mobile.jpg",
    } as Section);
    expect(db.bg_value).toBe("https://cdn.example/desktop.jpg");
    expect(db.design["background_image_mobile"]).toBe("https://cdn.example/mobile.jpg");
  });

  it("survives a full dbSectionToApp → appSectionToDb → dbSectionToApp round-trip", () => {
    const original = makeDbSection({
      bg_type: "image",
      bg_value: "https://cdn.example/desktop.jpg",
      design: { background_image_mobile: "https://cdn.example/mobile.jpg" },
    });
    const readBack = dbSectionToApp({
      ...original,
      ...appSectionToDb(dbSectionToApp(original)),
    } as DbSection);
    expect(readBack.background_image).toBe("https://cdn.example/desktop.jpg");
    expect(readBack.background_image_mobile).toBe("https://cdn.example/mobile.jpg");
  });
});

// ---------------------------------------------------------------------------
// rpcResponseToAppPage
// ---------------------------------------------------------------------------

describe("rpcResponseToAppPage", () => {
  it("produces a valid page structure from mock RPC data", () => {
    const rpc = makeRpcFullPage([
      {
        section: makeDbSection(),
        translations: [],
      },
    ]);

    const page = rpcResponseToAppPage(rpc);

    expect(page.id).toBe("page-1");
    expect(page.owner_id).toBe("user-1");
    expect(page.slug).toBe("my-event");
    expect(page.status).toBe("draft");
    expect(page.title).toBe("My Event");
    expect(page.tagline).toBe("The best event");
    expect(page.logo).toBe("https://example.com/logo.png");
    expect(page.seo_title).toBe("SEO Title");
    expect(page.seo_description).toBe("SEO Description");
    expect(page.seo_image).toBe("https://example.com/og.png");
    expect(page.color_primary).toBe("#ff0000");
    expect(page.font_heading).toBe("Inter");
    expect(page.business_name).toBe("ACME");
    expect(page.github_repo_name).toBe("my-org/my-repo");
    expect(page.default_language).toBe("en");
    expect(page.sections).toHaveLength(1);
    expect(page.social_links).toEqual([{ platform: "instagram", url: "https://instagram.com/me" }]);
  });

  it("converts translations array to record keyed by locale", () => {
    const rpc = makeRpcFullPage();
    const page = rpcResponseToAppPage(rpc);
    expect(page.translations).toBeDefined();
    expect(page.translations?.["es"]).toBeDefined();
    expect(page.translations?.["es"]?.title).toBe("Mi Evento");
    expect(page.translations?.["es"]?.seo_title).toBe("SEO ES");
  });

  it("handles null settings gracefully", () => {
    const rpc: RpcFullPage = { ...makeRpcFullPage(), settings: null };
    const page = rpcResponseToAppPage(rpc);
    expect(page.seo_title).toBeUndefined();
    expect(page.color_primary).toBeUndefined();
  });

  it("reads PostHog analytics fields from the settings jsonb", () => {
    const base = makeRpcFullPage();
    const inner = (base.settings as { settings: Record<string, unknown> }).settings;
    inner["posthog_enabled"] = true;
    inner["posthog_api_key"] = "phc_abc123";
    inner["posthog_api_host"] = "https://eu.i.posthog.com";
    const page = rpcResponseToAppPage(base);
    expect(page.posthog_enabled).toBe(true);
    expect(page.posthog_api_key).toBe("phc_abc123");
    expect(page.posthog_api_host).toBe("https://eu.i.posthog.com");
  });

  it("reads Meta Pixel fields from the settings jsonb", () => {
    const base = makeRpcFullPage();
    const inner = (base.settings as { settings: Record<string, unknown> }).settings;
    inner["meta_pixel_enabled"] = true;
    inner["meta_pixel_id"] = "123456789";
    const page = rpcResponseToAppPage(base);
    expect(page.meta_pixel_enabled).toBe(true);
    expect(page.meta_pixel_id).toBe("123456789");
  });

  it("reads Google tags (GA4 + Ads) fields from the settings jsonb", () => {
    const base = makeRpcFullPage();
    const inner = (base.settings as { settings: Record<string, unknown> }).settings;
    inner["google_tags_enabled"] = true;
    inner["ga4_measurement_id"] = "G-ABC123";
    inner["google_ads_id"] = "AW-987654";
    inner["google_ads_conversion_label"] = "abcDEF";
    inner["google_ads_phone_conversion_label"] = "telXYZ";
    inner["ga4_lead_event"] = "generar_lead";
    const page = rpcResponseToAppPage(base);
    expect(page.google_tags_enabled).toBe(true);
    expect(page.ga4_measurement_id).toBe("G-ABC123");
    expect(page.google_ads_id).toBe("AW-987654");
    expect(page.google_ads_conversion_label).toBe("abcDEF");
    expect(page.google_ads_phone_conversion_label).toBe("telXYZ");
    expect(page.ga4_lead_event).toBe("generar_lead");
  });

  it("handles empty sections array", () => {
    const rpc = makeRpcFullPage([]);
    const page = rpcResponseToAppPage(rpc);
    expect(page.sections).toHaveLength(0);
  });

  it("handles empty translations array", () => {
    const rpc: RpcFullPage = { ...makeRpcFullPage(), translations: [] };
    const page = rpcResponseToAppPage(rpc);
    expect(page.translations).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// appPageToDbWrites
// ---------------------------------------------------------------------------

describe("appPageToDbWrites", () => {
  function makeAppPage(): Parameters<typeof appPageToDbWrites>[0] {
    return {
      id: "page-1",
      owner_id: "user-1",
      slug: "my-event",
      status: "published",
      hero_layout: "centered",
      title: "My Event",
      tagline: "The best",
      logo: "https://logo.example",
      seo_title: "SEO Title",
      seo_description: "SEO Desc",
      seo_image: "https://og.example",
      color_primary: "#aabbcc",
      font_heading: "Roboto",
      default_language: "en",
      sections: [],
    };
  }

  it("decomposes into page, settings, sections", () => {
    const { page, settings, sections } = appPageToDbWrites(makeAppPage());
    expect(page).toBeDefined();
    expect(settings).toBeDefined();
    expect(sections).toBeDefined();
    expect(Array.isArray(sections)).toBe(true);
  });

  it("page object contains only pages_v2 columns (no seo_title etc.)", () => {
    const { page } = appPageToDbWrites(makeAppPage());
    expect(page["seo_title"]).toBeUndefined();
    expect(page["color_primary"]).toBeUndefined();
    expect(page["slug"]).toBe("my-event");
    expect(page["status"]).toBe("published");
    expect(page["default_locale"]).toBe("en");
  });

  it("packs hero fields into hero_content jsonb", () => {
    const { page } = appPageToDbWrites(makeAppPage());
    const heroContent = page["hero_content"] as Record<string, unknown>;
    expect(heroContent["title"]).toBe("My Event");
    expect(heroContent["tagline"]).toBe("The best");
    expect(heroContent["logo"]).toBe("https://logo.example");
  });

  it("settings contains meta_title from seo_title", () => {
    const { settings } = appPageToDbWrites(makeAppPage());
    expect(settings["meta_title"]).toBe("SEO Title");
    expect(settings["meta_description"]).toBe("SEO Desc");
    expect(settings["og_image_url"]).toBe("https://og.example");
  });

  it("packs color and font fields into settings.settings jsonb", () => {
    const { settings } = appPageToDbWrites(makeAppPage());
    const inner = settings["settings"] as Record<string, unknown>;
    expect(inner["color_primary"]).toBe("#aabbcc");
    expect(inner["font_heading"]).toBe("Roboto");
  });

  it("packs PostHog analytics fields into settings.settings jsonb", () => {
    const appPage = {
      ...makeAppPage(),
      posthog_enabled: true,
      posthog_api_key: "phc_abc123",
      posthog_api_host: "https://eu.i.posthog.com",
    };
    const { settings } = appPageToDbWrites(appPage);
    const inner = settings["settings"] as Record<string, unknown>;
    expect(inner["posthog_enabled"]).toBe(true);
    expect(inner["posthog_api_key"]).toBe("phc_abc123");
    expect(inner["posthog_api_host"]).toBe("https://eu.i.posthog.com");
  });

  it("packs Meta Pixel fields into settings.settings jsonb", () => {
    const appPage = {
      ...makeAppPage(),
      meta_pixel_enabled: true,
      meta_pixel_id: "123456789",
    };
    const { settings } = appPageToDbWrites(appPage);
    const inner = settings["settings"] as Record<string, unknown>;
    expect(inner["meta_pixel_enabled"]).toBe(true);
    expect(inner["meta_pixel_id"]).toBe("123456789");
  });

  it("packs Google tags (GA4 + Ads) fields into settings.settings jsonb", () => {
    const appPage = {
      ...makeAppPage(),
      google_tags_enabled: true,
      ga4_measurement_id: "G-ABC123",
      google_ads_id: "AW-987654",
      google_ads_conversion_label: "abcDEF",
      google_ads_phone_conversion_label: "telXYZ",
      ga4_lead_event: "generar_lead",
    };
    const { settings } = appPageToDbWrites(appPage);
    const inner = settings["settings"] as Record<string, unknown>;
    expect(inner["google_tags_enabled"]).toBe(true);
    expect(inner["ga4_measurement_id"]).toBe("G-ABC123");
    expect(inner["google_ads_id"]).toBe("AW-987654");
    expect(inner["google_ads_conversion_label"]).toBe("abcDEF");
    expect(inner["google_ads_phone_conversion_label"]).toBe("telXYZ");
    expect(inner["ga4_lead_event"]).toBe("generar_lead");
  });

  it("maps sections through appSectionToDb", () => {
    const appPage = makeAppPage();
    appPage.sections = [
      {
        id: "s1",
        type: "about",
        label: "About",
        show: true,
        sort_order: 0,
        layout: "card",
        content: { bio: "" },
      } as NonNullable<Parameters<typeof appPageToDbWrites>[0]["sections"]>[0],
    ];
    const { sections } = appPageToDbWrites(appPage);
    expect(sections).toHaveLength(1);
    expect(sections[0]!.id).toBe("s1");
    expect(sections[0]!.visible).toBe(true);
    expect((sections[0] as unknown as Record<string, unknown>)["show"]).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// Newly-added Page fields: write → read round-trip
// ---------------------------------------------------------------------------

describe("appPageToDbWrites — new parity fields placement", () => {
  function makeAppPageWithNewFields(): Parameters<typeof appPageToDbWrites>[0] {
    return {
      id: "page-2",
      owner_id: "user-2",
      slug: "new-fields-event",
      status: "draft",
      hero_layout: "centered",
      title: "Parity Event",
      tagline: "Testing new fields",
      logo: "https://logo.example/2",
      // SEO new fields
      focus_keyword: "test keyword",
      canonical_url: "https://canonical.example/page",
      robots_follow: false,
      og_title: "OG Custom Title",
      og_description: "OG Custom Description",
      og_image_alt: "OG image alt text",
      twitter_card_type: "summary_large_image",
      // Colors new fields
      color_gradient_end: "#112233",
      color_glow: "#aabbcc",
      color_hero_overlay: "#334455",
      color_button_text: "#ffffff",
      color_link: "#0088ff",
      // Hero new field
      hero_image_alt: "hero alt text",
      sections: [],
    };
  }

  it("places SEO new fields inside settings.settings jsonb", () => {
    const { settings } = appPageToDbWrites(makeAppPageWithNewFields());
    const inner = settings["settings"] as Record<string, unknown>;
    expect(inner["focus_keyword"]).toBe("test keyword");
    expect(inner["canonical_url"]).toBe("https://canonical.example/page");
    expect(inner["robots_follow"]).toBe(false);
    expect(inner["og_title"]).toBe("OG Custom Title");
    expect(inner["og_description"]).toBe("OG Custom Description");
    expect(inner["og_image_alt"]).toBe("OG image alt text");
    expect(inner["twitter_card_type"]).toBe("summary_large_image");
  });

  it("places color new fields inside settings.settings jsonb", () => {
    const { settings } = appPageToDbWrites(makeAppPageWithNewFields());
    const inner = settings["settings"] as Record<string, unknown>;
    expect(inner["color_gradient_end"]).toBe("#112233");
    expect(inner["color_glow"]).toBe("#aabbcc");
    expect(inner["color_hero_overlay"]).toBe("#334455");
    expect(inner["color_button_text"]).toBe("#ffffff");
    expect(inner["color_link"]).toBe("#0088ff");
  });

  it("places hero_image_alt inside page.hero_content jsonb", () => {
    const { page } = appPageToDbWrites(makeAppPageWithNewFields());
    const heroContent = page["hero_content"] as Record<string, unknown>;
    expect(heroContent["hero_image_alt"]).toBe("hero alt text");
  });

  it("does not bleed SEO/color new fields into the page row", () => {
    const { page } = appPageToDbWrites(makeAppPageWithNewFields());
    expect(page["focus_keyword"]).toBeUndefined();
    expect(page["canonical_url"]).toBeUndefined();
    expect(page["robots_follow"]).toBeUndefined();
    expect(page["og_title"]).toBeUndefined();
    expect(page["og_description"]).toBeUndefined();
    expect(page["og_image_alt"]).toBeUndefined();
    expect(page["twitter_card_type"]).toBeUndefined();
    expect(page["color_gradient_end"]).toBeUndefined();
    expect(page["color_glow"]).toBeUndefined();
    expect(page["color_hero_overlay"]).toBeUndefined();
    expect(page["color_button_text"]).toBeUndefined();
    expect(page["color_link"]).toBeUndefined();
  });
});

describe("rpcResponseToAppPage — new parity fields round-trip", () => {
  function makeRpcWithNewFields(): RpcFullPage {
    const base = makeRpcFullPage();
    return {
      ...base,
      page: {
        ...base.page,
        hero_content: {
          ...base.page.hero_content,
          hero_image_alt: "hero alt text",
        },
      },
      settings: {
        ...base.settings!,
        settings: {
          ...base.settings!.settings,
          // SEO new fields
          focus_keyword: "test keyword",
          canonical_url: "https://canonical.example/page",
          robots_follow: false,
          og_title: "OG Custom Title",
          og_description: "OG Custom Description",
          og_image_alt: "OG image alt text",
          twitter_card_type: "summary_large_image",
          // Colors new fields
          color_gradient_end: "#112233",
          color_glow: "#aabbcc",
          color_hero_overlay: "#334455",
          color_button_text: "#ffffff",
          color_link: "#0088ff",
        },
      },
    };
  }

  it("reads SEO new fields from settings.settings jsonb", () => {
    const page = rpcResponseToAppPage(makeRpcWithNewFields());
    expect(page.focus_keyword).toBe("test keyword");
    expect(page.canonical_url).toBe("https://canonical.example/page");
    expect(page.robots_follow).toBe(false);
    expect(page.og_title).toBe("OG Custom Title");
    expect(page.og_description).toBe("OG Custom Description");
    expect(page.og_image_alt).toBe("OG image alt text");
    expect(page.twitter_card_type).toBe("summary_large_image");
  });

  it("reads color new fields from settings.settings jsonb", () => {
    const page = rpcResponseToAppPage(makeRpcWithNewFields());
    expect(page.color_gradient_end).toBe("#112233");
    expect(page.color_glow).toBe("#aabbcc");
    expect(page.color_hero_overlay).toBe("#334455");
    expect(page.color_button_text).toBe("#ffffff");
    expect(page.color_link).toBe("#0088ff");
  });

  it("reads hero_image_alt from hero_content jsonb", () => {
    const page = rpcResponseToAppPage(makeRpcWithNewFields());
    expect(page.hero_image_alt).toBe("hero alt text");
  });

  it("full write→read round-trip preserves all new fields", () => {
    // Simulate: take app page, write to DB shape, re-read with rpcResponseToAppPage
    const appPageInput: Parameters<typeof appPageToDbWrites>[0] = {
      id: "page-rt",
      owner_id: "user-rt",
      slug: "round-trip",
      status: "draft",
      hero_layout: "centered",
      title: "Round Trip",
      hero_image_alt: "hero alt round trip",
      hero_image: "https://cdn.example/hero-desktop.jpg",
      hero_image_mobile: "https://cdn.example/hero-mobile.jpg",
      focus_keyword: "kw",
      canonical_url: "https://canon.example",
      robots_follow: true,
      og_title: "OG RT",
      og_description: "OG RT desc",
      og_image_alt: "og alt rt",
      twitter_card_type: "summary",
      color_gradient_end: "#aabbcc",
      color_glow: "#bbccdd",
      color_hero_overlay: "#ccddee",
      color_button_text: "#ddeeff",
      color_link: "#eeffaa",
      sections: [],
    };

    const { page: dbPage, settings: dbSettings } = appPageToDbWrites(appPageInput);

    // Reconstruct an RPC response from the written DB values
    const rpcResponse: RpcFullPage = {
      page: {
        id: "page-rt",
        owner_id: "user-rt",
        slug: "round-trip",
        status: "draft",
        default_locale: "en",
        hero_layout: "centered",
        hero_content: dbPage["hero_content"] as Record<string, unknown>,
        nav_mode: "menu",
        nav_links: [],
        social_links: [],
        custom_css: null,
        custom_head_html: null,
        published_at: null,
        created_at: "2024-01-01T00:00:00Z",
        updated_at: "2024-01-01T00:00:00Z",
        theme_id: null,
      },
      settings: {
        meta_title: dbSettings["meta_title"] as string | null,
        meta_description: dbSettings["meta_description"] as string | null,
        og_image_url: dbSettings["og_image_url"] as string | null,
        google_analytics_id: null,
        custom_domain: null,
        settings: dbSettings["settings"] as Record<string, unknown>,
      },
      sections: [],
      translations: [],
      blog_posts: [],
    };

    const readBack = rpcResponseToAppPage(rpcResponse);

    expect(readBack.hero_image_alt).toBe("hero alt round trip");
    expect(readBack.hero_image).toBe("https://cdn.example/hero-desktop.jpg");
    expect(readBack.hero_image_mobile).toBe("https://cdn.example/hero-mobile.jpg");
    expect(readBack.focus_keyword).toBe("kw");
    expect(readBack.canonical_url).toBe("https://canon.example");
    expect(readBack.robots_follow).toBe(true);
    expect(readBack.og_title).toBe("OG RT");
    expect(readBack.og_description).toBe("OG RT desc");
    expect(readBack.og_image_alt).toBe("og alt rt");
    expect(readBack.twitter_card_type).toBe("summary");
    expect(readBack.color_gradient_end).toBe("#aabbcc");
    expect(readBack.color_glow).toBe("#bbccdd");
    expect(readBack.color_hero_overlay).toBe("#ccddee");
    expect(readBack.color_button_text).toBe("#ddeeff");
    expect(readBack.color_link).toBe("#eeffaa");
  });
});

// Guards against the write/read allow-lists (adapters.ts settingsFields +
// page-adapter.ts rpcResponseToAppPage) drifting out of sync. Every hero CTA
// slot's label/type/target/style must survive a full write→read round-trip;
// a missing read mapping silently drops the field and then deletes it on
// re-save (regression: cta3/cta4 base fields were never read back).
describe("hero CTA settings write→read round-trip", () => {
  it("preserves all 4 hero CTA slots (label/type/target/style)", () => {
    const appPageInput: Parameters<typeof appPageToDbWrites>[0] = {
      id: "page-cta",
      owner_id: "user-cta",
      slug: "cta-round-trip",
      status: "draft",
      hero_layout: "centered",
      title: "CTA Round Trip",
      show_hero_buttons: true,
      main_cta_label: "Main",
      main_cta_target: "https://main.example",
      main_cta_type: "url",
      main_cta_style: "solid",
      secondary_cta_label: "Second",
      secondary_cta_target: "https://second.example",
      secondary_cta_type: "url",
      secondary_cta_style: "outline",
      cta3_label: "Third",
      cta3_target: "https://third.example",
      cta3_type: "url",
      cta3_style: "secondary",
      cta4_label: "Fourth",
      cta4_target: "https://fourth.example",
      cta4_type: "whatsapp",
      cta4_style: "gradient",
      bottom_cta_style: "outline",
      floating_cta_style: "gradient",
      sections: [],
    } as Parameters<typeof appPageToDbWrites>[0];

    const { settings: dbSettings } = appPageToDbWrites(appPageInput);

    const rpcResponse: RpcFullPage = {
      ...makeRpcFullPage(),
      settings: {
        meta_title: null,
        meta_description: null,
        og_image_url: null,
        google_analytics_id: null,
        custom_domain: null,
        settings: dbSettings["settings"] as Record<string, unknown>,
      },
    };

    const readBack = rpcResponseToAppPage(rpcResponse);

    expect(readBack.show_hero_buttons).toBe(true);
    for (const [prefix, style] of [
      ["main_cta", "solid"],
      ["secondary_cta", "outline"],
      ["cta3", "secondary"],
      ["cta4", "gradient"],
    ] as const) {
      expect(readBack[`${prefix}_label` as keyof typeof readBack]).toBe(
        appPageInput[`${prefix}_label` as keyof typeof appPageInput],
      );
      expect(readBack[`${prefix}_target` as keyof typeof readBack]).toBe(
        appPageInput[`${prefix}_target` as keyof typeof appPageInput],
      );
      expect(readBack[`${prefix}_type` as keyof typeof readBack]).toBe(
        appPageInput[`${prefix}_type` as keyof typeof appPageInput],
      );
      expect(readBack[`${prefix}_style` as keyof typeof readBack]).toBe(style);
    }
    // Bottom + floating CTA per-button styles share the same two allow-lists.
    expect(readBack.bottom_cta_style).toBe("outline");
    expect(readBack.floating_cta_style).toBe("gradient");
  });
});

describe("show_footer_branding round-trip", () => {
  function makeAppPage(
    showFooterBranding: boolean | undefined,
  ): Parameters<typeof appPageToDbWrites>[0] {
    return {
      id: "page-fb",
      owner_id: "user-fb",
      slug: "footer-branding",
      status: "draft",
      hero_layout: "centered",
      title: "Footer Branding",
      show_footer_branding: showFooterBranding,
      sections: [],
    };
  }

  it("packs show_footer_branding into settings.settings jsonb when set to false", () => {
    const { settings, page } = appPageToDbWrites(makeAppPage(false));
    const inner = settings["settings"] as Record<string, unknown>;
    expect(inner["show_footer_branding"]).toBe(false);
    // Must not bleed into the page row
    expect(page["show_footer_branding"]).toBeUndefined();
  });

  it("omits show_footer_branding from settings when undefined (defaults to shown)", () => {
    const { settings } = appPageToDbWrites(makeAppPage(undefined));
    const inner = settings["settings"] as Record<string, unknown>;
    expect(inner["show_footer_branding"]).toBeUndefined();
  });

  it("reads show_footer_branding back from settings.settings jsonb", () => {
    const base = makeRpcFullPage();
    const rpc: RpcFullPage = {
      ...base,
      settings: {
        ...base.settings!,
        settings: { ...base.settings!.settings, show_footer_branding: false },
      },
    };
    expect(rpcResponseToAppPage(rpc).show_footer_branding).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Edge cases: missing optional fields
// ---------------------------------------------------------------------------

describe("edge cases", () => {
  it("dbSectionToApp handles empty design jsonb", () => {
    const db = makeDbSection({ design: {} });
    const app = dbSectionToApp(db);
    expect(app.card_style).toBeUndefined();
    expect(app.overlay_opacity).toBeUndefined();
    expect(app.navigation_mode).toBeUndefined();
  });

  it("appSectionToDb handles missing optional fields gracefully", () => {
    const minimal: Section = {
      id: "s-min",
      type: "about",
      label: "",
      show: true,
      sort_order: 0,
      layout: "card",
      content: { bio: "" },
    } as Section;
    const db = appSectionToDb(minimal);
    expect(db.description).toBeNull();
    expect(db.bg_value).toBeNull();
    expect(db.design).toEqual({});
  });

  it("rpcResponseToAppPage handles section with full design jsonb", () => {
    const rpc = makeRpcFullPage([
      {
        section: makeDbSection({
          bg_type: "gradient",
          bg_value: "#ff0000",
          design: { gradient_start: "#ff0000", gradient_end: "#0000ff", card_style: "borderless" },
        }),
        translations: [],
      },
    ]);
    const page = rpcResponseToAppPage(rpc);
    const section = page.sections?.[0];
    expect(section?.background_type).toBe("gradient");
    expect(section?.gradient_start).toBe("#ff0000");
    expect(section?.gradient_end).toBe("#0000ff");
    expect(section?.card_style).toBe("borderless");
  });
});

// ---------------------------------------------------------------------------
// Per-language content: appPageToDbWrites → rpcResponseToAppPage round-trip.
// Guards the multi-language persistence gap: translations must serialize into the
// p_translations payload on save AND fold back onto page.translations on load.
// ---------------------------------------------------------------------------

describe("translations write→read round-trip", () => {
  function makeAppPageWithTranslations(): Parameters<typeof appPageToDbWrites>[0] {
    return {
      id: "page-1",
      owner_id: "user-1",
      slug: "multi-lang",
      status: "draft",
      sections: [
        {
          id: "sect-1",
          type: "about",
          label: "About",
          show: true,
          sort_order: 0,
          layout: "card",
          content: { bio: "Hello" },
        },
      ],
      translations: {
        es: {
          title: "Título ES",
          tagline: "Lema ES",
          main_cta_label: "Reservar",
          seo_title: "SEO ES",
          seo_description: "Desc ES",
          sections: {
            "sect-1": {
              label: "Acerca",
              description: "Descripción",
              content: { bio: "Hola" },
            },
          },
        },
      },
    } as Parameters<typeof appPageToDbWrites>[0];
  }

  it("serializes page + section translations into the p_translations payload", () => {
    const { translations } = appPageToDbWrites(makeAppPageWithTranslations());

    expect(translations.page).toHaveLength(1);
    const pageTr = translations.page[0]!;
    expect(pageTr).toMatchObject({
      locale: "es",
      meta_title: "SEO ES",
      meta_description: "Desc ES",
    });
    // Page-level non-SEO fields live in hero_content; SEO goes to the columns,
    // and `sections` must NOT leak into hero_content.
    expect(pageTr.hero_content).toMatchObject({
      title: "Título ES",
      tagline: "Lema ES",
      main_cta_label: "Reservar",
    });
    const heroContent = pageTr.hero_content as Record<string, unknown>;
    expect(heroContent.seo_title).toBeUndefined();
    expect(heroContent.sections).toBeUndefined();

    expect(translations.sections).toHaveLength(1);
    expect(translations.sections[0]).toEqual({
      section_id: "sect-1",
      locale: "es",
      content: { bio: "Hola" },
      label: "Acerca",
      description: "Descripción",
    });
  });

  it("recovers all translated content through rpcResponseToAppPage", () => {
    const { translations } = appPageToDbWrites(makeAppPageWithTranslations());

    // Synthesize the get_full_page read shape from exactly what save produced.
    const rpc: RpcFullPage = {
      ...makeRpcFullPage([
        {
          section: makeDbSection({ id: "sect-1", content: { bio: "Hello" } }),
          translations: translations.sections
            .filter((s) => s.section_id === "sect-1")
            .map((s) => ({
              locale: s.locale as string,
              content: s.content as Record<string, unknown>,
              label: s.label as string | null,
              description: s.description as string | null,
            })),
        },
      ]),
      translations: translations.page.map((p) => ({
        locale: p.locale as string,
        hero_content: p.hero_content as Record<string, unknown>,
        meta_title: p.meta_title as string | null,
        meta_description: p.meta_description as string | null,
      })),
    };

    const page = rpcResponseToAppPage(rpc);
    const es = page.translations?.["es"];
    expect(es).toBeDefined();
    expect(es?.title).toBe("Título ES");
    expect(es?.tagline).toBe("Lema ES");
    // Non-standard translatable page field round-trips via the hero_content spread.
    expect(es?.main_cta_label).toBe("Reservar");
    expect(es?.seo_title).toBe("SEO ES");
    expect(es?.seo_description).toBe("Desc ES");
    // Section-level override folded back under sections[sectionId].
    expect(es?.sections?.["sect-1"]).toEqual({
      content: { bio: "Hola" },
      label: "Acerca",
      description: "Descripción",
    });
  });
});


it("round-trips all 1,000 gallery images through save JSON and reload schemas without losing order or captions", () => {
  const images = Array.from({ length: 1000 }, (_, i) => ({
    url: `https://cdn.test/${String(i)}.jpg`, altText: `Alt ${String(i)}`, caption: `Caption ${String(i)}`,
  }));
  const rpc = makeRpcFullPage([{ section: makeDbSection({ type: "enhanced_gallery", layout: "full-width", content: { enhancedGalleryImages: images } }), translations: [] }]);
  const loaded = pageSchema.parse(rpcResponseToAppPage(rpc));
  const writes = appPageToDbWrites(loaded);
  // The actual wire/storage boundary is JSON, not an in-memory object alias.
  const stored = JSON.parse(JSON.stringify(writes.sections[0])) as Parameters<typeof makeDbSection>[0];
  const reloaded = pageSchema.parse(rpcResponseToAppPage(makeRpcFullPage([{ section: makeDbSection(stored), translations: [] }])));
  const gallery = reloaded.sections?.[0];
  if (gallery?.type !== "enhanced_gallery") throw new Error("Gallery was not preserved");
  expect(gallery.content.enhancedGalleryImages).toEqual(images);
});
