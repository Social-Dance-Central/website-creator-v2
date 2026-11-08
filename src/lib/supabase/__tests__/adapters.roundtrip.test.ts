/**
 * @file adapters.roundtrip.test.ts
 * @description Registry-keyed round-trip guard for the page adapters.
 *
 * The flat `Page` fields that live in the `hero_content` / `page_settings.settings`
 * jsonb are enumerated ONCE in the shared registries `HERO_CONTENT_FIELDS` and
 * `SETTINGS_JSONB_FIELDS` (server/shared/page-adapter.ts). The write side
 * (`appPageToDbWrites`) packs them in and the read side (`rpcResponseToAppPage`)
 * unpacks them out; both drive off those same registries. This test builds a page
 * with a unique sentinel value for every registry field, runs it through the true
 * save → (reconstructed DB rows) → load cycle, and asserts every field survives —
 * catching the exact class of data-loss bug this repo has hit repeatedly (cta3/cta4,
 * and the hero scroll-indicator fields that were written but never read back).
 *
 * A second block guards the other half of that class at the ITEM level: anything
 * `pageSchema.parse` strips is gone from the editor store's next save, so the
 * item schemas in src/schemas/common.ts must declare `animate`/`ctaAnimate` and
 * stay `.loose()`.
 */
import { describe, it, expect } from "vitest";
import {
  appPageToDbWrites,
  rpcResponseToAppPage,
  appSectionToDb,
  dbSectionToApp,
} from "@/lib/supabase/adapters";
import type { RpcFullPage } from "@/lib/supabase/adapters";
import type { DbSection } from "@shared/page-adapter";
import type { DbSectionForSave } from "@shared/save-full-page-payload";
import { HERO_CONTENT_FIELDS, SETTINGS_JSONB_FIELDS, SECTION_DESIGN_FIELDS } from "@shared/page-adapter";
import { pageSchema } from "@/schemas/page";
import type { Section } from "@/types";
import {
  attributeItemSchema,
  customDetailSchema,
  downloadFileSchema,
  faqItemSchema,
  footerLinkSchema,
  formFieldSchema,
  galleryImageSchema,
  highlightItemSchema,
  linkItemSchema,
  pricingTierSchema,
  socialLinkSchema,
  spamProtectionSchema,
  testimonialItemSchema,
} from "@/schemas/common";
import type { Page } from "@/types";

const REGISTRY_FIELDS = [...HERO_CONTENT_FIELDS, ...SETTINGS_JSONB_FIELDS];

/** A page with a unique sentinel for every registry field (values are copied
 *  verbatim by the adapters, so the sentinel type is irrelevant to the round-trip). */
function buildFullyPopulatedPage(): Page {
  const p: Record<string, unknown> = {
    id: "page-1",
    owner_id: "owner-1",
    slug: "test-slug",
    status: "draft",
    default_language: "en",
    hero_layout: "centered",
    social_links: [],
    sections: [],
  };
  for (const f of REGISTRY_FIELDS) p[f] = `val::${f}`;
  return p as Page;
}

/** Reconstruct the `get_full_page` RPC shape from the decomposed save writes,
 *  exactly as the DB would return them — so we exercise the real save→load cycle. */
function writesToRpc(writes: ReturnType<typeof appPageToDbWrites>): RpcFullPage {
  return {
    page: {
      id: "page-1",
      owner_id: "owner-1",
      slug: writes.page.slug,
      status: writes.page.status,
      default_locale: writes.page.default_locale,
      hero_layout: writes.page.hero_layout,
      hero_content: writes.page.hero_content,
      nav_mode: "",
      nav_links: [],
      social_links: writes.page.social_links ?? [],
      // Admin-guarded column; read directly from the column by the shared adapter.
      github_repo_name: writes.page.github_repo_name,
      created_at: "2026-01-01T00:00:00Z",
      updated_at: "2026-01-01T00:00:00Z",
    },
    settings: {
      meta_title: writes.settings.meta_title,
      meta_description: writes.settings.meta_description,
      og_image_url: writes.settings.og_image_url,
      favicon_url: writes.settings.favicon_url,
      settings: writes.settings.settings,
    },
    sections: [],
    translations: [],
    blog_posts: [],
  } as unknown as RpcFullPage;
}

describe("page adapter round-trip: every registry field survives save → load", () => {
  const original = buildFullyPopulatedPage();
  const roundTripped = rpcResponseToAppPage(
    writesToRpc(appPageToDbWrites(original)),
  ) as unknown as Record<string, unknown>;

  it.each([...REGISTRY_FIELDS])("round-trips %s", (field) => {
    expect(roundTripped[field]).toBe(`val::${field}`);
  });
});

// ---------------------------------------------------------------------------
// Registry ⊆ pageSchema guard.
//
// The round-trip test above feeds `buildFullyPopulatedPage()` straight to
// `appPageToDbWrites`, bypassing `pageSchema.parse` entirely — but the editor's
// real save path (src/lib/supabase/queries.ts fetchPage) parses every page
// through `pageSchema` first. If a field is added to HERO_CONTENT_FIELDS or
// SETTINGS_JSONB_FIELDS but forgotten in `pageSchema`, the round-trip test
// above stays green while `pageSchema.parse` silently strips the field on the
// very next save — this repo's recurring silent-data-loss class. This test
// asserts every registry field is declared on `pageSchema` so that class of
// bug fails loudly here instead.
// ---------------------------------------------------------------------------

describe("registry fields are declared in pageSchema (else editor save strips them)", () => {
  const declared = new Set(Object.keys(pageSchema.shape));

  it.each([...REGISTRY_FIELDS])("%s is declared in pageSchema", (field) => {
    expect(declared.has(field)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Section-level `design` jsonb round-trip.
//
// The `design` jsonb is a second, independent field registry
// (`SECTION_DESIGN_FIELDS`, server/shared/page-adapter.ts) covering the same
// class of risk as HERO_CONTENT_FIELDS/SETTINGS_JSONB_FIELDS above: the write
// side (`appSectionToDb`) and read side (`dbSectionToApp`) must stay in sync or
// a field silently stops round-tripping. This builds a section with a unique
// sentinel value for every registry field and runs it through the real
// save -> (reconstructed DB row) -> load cycle.
// ---------------------------------------------------------------------------

/** A section with a unique sentinel for every SECTION_DESIGN_FIELDS entry.
 *  Layout "card" is not a card-grid layout, so the legacy card-grid background
 *  migration in dbSectionToApp is a no-op and every field passes through
 *  verbatim — irrelevant to this guard's sentinel-typed values. */
function buildFullyPopulatedSection(): Section {
  const s: Record<string, unknown> = {
    id: "sect-1",
    type: "about",
    layout: "card",
    sort_order: 0,
    show: true,
    label: "Section",
    content: {},
  };
  for (const f of SECTION_DESIGN_FIELDS) s[f] = `val::${f}`;
  return s as unknown as Section;
}

/** Reconstruct the DB `sections` row shape from the decomposed save write,
 *  exactly as the DB would return it — so we exercise the real save->load cycle. */
function writeToDbSection(write: DbSectionForSave): DbSection {
  return {
    ...write,
    page_id: "page-1",
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
  } as DbSection;
}

describe("section adapter round-trip: every SECTION_DESIGN_FIELDS field survives save → load", () => {
  const original = buildFullyPopulatedSection();
  const roundTripped = dbSectionToApp(
    writeToDbSection(appSectionToDb(original)),
  ) as unknown as Record<string, unknown>;

  it.each([...SECTION_DESIGN_FIELDS])("round-trips %s", (field) => {
    expect(roundTripped[field]).toBe(`val::${field}`);
  });
});

// ---------------------------------------------------------------------------
// Item-level survival through the strict page parse.
//
// `fetchPage` (src/lib/supabase/queries.ts) hands the *parsed* page to the
// editor store, so anything `pageSchema.parse` strips is gone from the next
// save — while the export worker never parses and keeps it. That asymmetry is
// what made per-button `animate`/`ctaAnimate` (written by LinksEditor /
// PricingEditor via src/schemas/button.ts) vanish on reload. The item schemas in
// src/schemas/common.ts now declare those fields AND are `.loose()`, so
// unknown future keys survive too.
// ---------------------------------------------------------------------------

const SECTION_BASE = {
  id: "sect-1",
  label: "Section",
  show: true,
  sort_order: 0,
  layout: "card",
} as const;

/** Minimal valid page carrying a single section. */
function pageWithSection(section: Record<string, unknown>): Record<string, unknown> {
  return {
    id: "page-1",
    owner_id: "owner-1",
    slug: "test-slug",
    social_links: [],
    sections: [section],
  };
}

/** Parse through the real strict schema and hand back the single section. */
function parseSingleSection(section: Record<string, unknown>): Record<string, unknown> {
  const parsed = pageSchema.parse(pageWithSection(section));
  return (parsed.sections as unknown as Record<string, unknown>[])[0]!;
}

describe("item schemas survive the strict page parse", () => {
  it("keeps a pricing tier's ctaAnimate (and unknown future keys)", () => {
    const section = parseSingleSection({
      ...SECTION_BASE,
      type: "pricing",
      content: {
        tiers: [
          {
            name: "Pro",
            price: 10,
            features: ["a"],
            ctaLabel: "Buy",
            ctaType: "url",
            ctaTarget: "https://example.com",
            ctaStyle: "solid",
            ctaAnimate: "on",
            ctaFutureField: "keep-me",
          },
        ],
      },
    });

    const tier = (section.content as Record<string, unknown[]>).tiers![0] as Record<string, unknown>;
    expect(tier.ctaAnimate).toBe("on");
    expect(tier.ctaFutureField).toBe("keep-me");
  });

  it("keeps a link item's animate (and unknown future keys)", () => {
    const section = parseSingleSection({
      ...SECTION_BASE,
      type: "links",
      content: {
        links: [
          {
            label: "Book",
            target: "https://example.com",
            type: "url",
            style: "outline",
            animate: "off",
            linkFutureField: "keep-me",
          },
        ],
      },
    });

    const link = (section.content as Record<string, unknown[]>).links![0] as Record<string, unknown>;
    expect(link.animate).toBe("off");
    expect(link.linkFutureField).toBe("keep-me");
  });

  it("keeps a button section's buttonAnimate", () => {
    const section = parseSingleSection({
      ...SECTION_BASE,
      type: "button",
      content: {
        buttonLabel: "Go",
        buttonType: "url",
        buttonTarget: "https://example.com",
        buttonAnimate: "on",
      },
    });

    expect((section.content as Record<string, unknown>).buttonAnimate).toBe("on");
  });

  it("keeps a highlight item's id (Slice 2 — stable ids) through the strict page parse", () => {
    const section = parseSingleSection({
      ...SECTION_BASE,
      type: "highlights",
      content: {
        highlights: [{ id: "highlight-1", text: "Fast", icon: "sparkles" }],
      },
    });

    const highlight = (section.content as Record<string, unknown[]>).highlights![0] as Record<string, unknown>;
    expect(highlight.id).toBe("highlight-1");
  });

  it.each([
    ["socialLinkSchema", socialLinkSchema, { platform: "instagram", url: "https://x.test" }],
    ["footerLinkSchema", footerLinkSchema, { label: "Legal", type: "url", target: "/legal" }],
    ["galleryImageSchema", galleryImageSchema, { url: "https://x.test/a.jpg" }],
    [
      "downloadFileSchema",
      downloadFileSchema,
      { url: "https://x.test/a.pdf", name: "A", fileName: "a.pdf" },
    ],
    ["formFieldSchema", formFieldSchema, { id: "f1", label: "Name", type: "text" }],
    ["spamProtectionSchema", spamProtectionSchema, {}],
    ["highlightItemSchema", highlightItemSchema, { text: "Hi" }],
    ["faqItemSchema", faqItemSchema, { title: "Q", content: "A" }],
    ["attributeItemSchema", attributeItemSchema, { label: "Salsa" }],
    ["linkItemSchema", linkItemSchema, { label: "Book", target: "/x", type: "url" }],
    ["testimonialItemSchema", testimonialItemSchema, { quote: "Great" }],
    ["pricingTierSchema", pricingTierSchema, { name: "Pro", price: 1, features: [] }],
    ["customDetailSchema", customDetailSchema, {}],
  ])("%s is passthrough — an unknown future key is not stripped", (_label, schema, minimal) => {
    const parsed = schema.parse({ ...minimal, futureField: "keep-me" }) as Record<string, unknown>;
    expect(parsed.futureField).toBe("keep-me");
  });
});

// ---------------------------------------------------------------------------
// Local-SEO structured data: geo + opening hours (real shapes, not sentinels).
//
// `business_opening_hours` is an array of row objects (the other registry fields
// are scalars), so it needs its own real-shape guard: the adapters must copy it
// verbatim through settings jsonb, and the strict page parse must keep every row
// key (incl. the stable `id`) on reload.
// ---------------------------------------------------------------------------

describe("business geo + opening hours survive save → load → pageSchema.parse", () => {
  const hours = [
    { id: "h1", days: ["Monday", "Tuesday", "Thursday"], opens: "09:00", closes: "13:30" },
    { id: "h2", days: ["Saturday"], opens: "10:00", closes: "14:00" },
  ];
  const original = {
    id: "page-1",
    owner_id: "owner-1",
    slug: "test-slug",
    status: "draft",
    default_language: "en",
    hero_layout: "centered",
    social_links: [],
    sections: [],
    business_latitude: "38.8403",
    business_longitude: -0.1252,
    business_opening_hours: hours,
  } as unknown as Page;

  const roundTripped = rpcResponseToAppPage(
    writesToRpc(appPageToDbWrites(original)),
  ) as unknown as Record<string, unknown>;

  it("is stored in the settings jsonb registry, not dropped", () => {
    expect(SETTINGS_JSONB_FIELDS).toEqual(
      expect.arrayContaining(["business_latitude", "business_longitude", "business_opening_hours"]),
    );
  });

  it("round-trips the exact values", () => {
    expect(roundTripped.business_latitude).toBe("38.8403");
    expect(roundTripped.business_longitude).toBe(-0.1252);
    expect(roundTripped.business_opening_hours).toEqual(hours);
  });

  it("keeps every row key through the strict page parse (editor reload path)", () => {
    const parsed = pageSchema.parse(roundTripped);
    expect(parsed.business_latitude).toBe("38.8403");
    expect(parsed.business_longitude).toBe(-0.1252);
    expect(parsed.business_opening_hours).toEqual(hours);
  });
});

describe("app backend public settings, published app address + festival time zone survive save → load → pageSchema.parse", () => {
  const values = {
    app_notifications: true,
    app_wristbands: true,
    app_accounts: true,
    app_wristband_url: "https://social.bachatabeyond.com",
    app_backend_url: "https://abcdefghijklmnopqrst.supabase.co",
    app_backend_anon_key: "sb_publishable_abc123",
    app_push_public_key: `B${"A".repeat(86)}`,
    app_published_url: "https://bachata-beyond-2026-production.up.railway.app",
    app_manage_url: "https://bachata-beyond-2026-staff.up.railway.app",
    app_timezone: "Europe/Madrid",
  };
  const original = {
    id: "page-1",
    owner_id: "owner-1",
    slug: "test-slug",
    status: "draft",
    default_language: "en",
    hero_layout: "centered",
    social_links: [],
    sections: [],
    ...values,
  } as unknown as Page;

  const roundTripped = rpcResponseToAppPage(
    writesToRpc(appPageToDbWrites(original)),
  ) as unknown as Record<string, unknown>;

  it("is stored in the settings jsonb registry, not dropped", () => {
    expect(SETTINGS_JSONB_FIELDS).toEqual(expect.arrayContaining(Object.keys(values)));
  });

  it("keeps the exact values through the strict page parse (editor reload path)", () => {
    expect(pageSchema.parse(roundTripped)).toMatchObject(values);
  });

  it("drops an over-long app address instead of failing the page load", () => {
    const tooLong = `https://${"a".repeat(200)}.com`;
    for (const field of ["app_published_url", "app_manage_url", "app_wristband_url", "app_backend_url"]) {
      const result = pageSchema.safeParse({ ...roundTripped, [field]: tooLong });
      expect(result.success).toBe(true);
      expect(result.success && (result.data as Record<string, unknown>)[field]).toBeUndefined();
    }
  });
});
