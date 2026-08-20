import {
  exportFullPageToJson,
  convertV2FullPage,
  importFullPage,
  isV2FullPageExport,
  FULL_PAGE_EXPORT_KIND,
} from "@/lib/full-page-transfer";
import type { BlogPost, Page } from "@/types";

/** A v2 page with an anchor section, a scroll-button pointing at it, and CTAs. */
const V2_PAGE = {
  id: "old-page-id",
  owner_id: "old-owner",
  slug: "old-slug",
  created_at: "2020-01-01T00:00:00Z",
  updated_at: "2020-02-02T00:00:00Z",
  page_views: 999,
  title: "Mi Página",
  tagline: "Baila con nosotros",
  status: "published",
  hero_layout: "centered",
  font_heading: "Unbounded",
  font_body: "Open Sans",
  color_primary: "#ff0000",
  color_card: "#111111",
  color_text_secondary: "#222222",
  cookie_consent_enabled: true,
  main_cta_target: "a1", // points at the about section (old id)
  floating_cta_target: "https://example.com", // not a section id → untouched
  social_links: [{ platform: "instagram", url: "https://instagram.com/x" }],
  sections: [
    {
      id: "a1",
      type: "about",
      label: "Sobre nosotros",
      layout: "card",
      show: true,
      content: { text: "<p>hola</p>" },
    },
    {
      id: "b1",
      type: "button",
      label: "Ir",
      layout: "card",
      show: true,
      content: { buttonType: "scroll", buttonTarget: "a1", buttonLabel: "Salta" },
    },
  ],
} as unknown as Page;

const BLOG_POST: BlogPost = {
  id: "old-post-id",
  page_id: "old-page-id",
  slug: "hello-world",
  title: "Hello world",
  content: "<p>post</p>",
  featured_image: null,
  excerpt: "an excerpt",
  author: "Rodrigo",
  tags: ["dance"],
  published: true,
  published_at: "2021-01-01T00:00:00Z",
  created_at: "2021-01-01T00:00:00Z",
  updated_at: "2021-01-01T00:00:00Z",
};

const UUID_RE = /^[0-9a-f-]{36}$/i;

describe("exportFullPageToJson", () => {
  it("wraps the page + blog posts with a version/kind discriminator", () => {
    const parsed = JSON.parse(exportFullPageToJson(V2_PAGE, [BLOG_POST])) as Record<string, unknown>;
    expect(parsed.version).toBe(1);
    expect(parsed.kind).toBe(FULL_PAGE_EXPORT_KIND);
    expect((parsed.page as Record<string, unknown>).title).toBe("Mi Página");
    expect((parsed.page as { sections: unknown[] }).sections).toHaveLength(2);
    expect(parsed.blogPosts).toHaveLength(1);
  });
});

describe("isV2FullPageExport", () => {
  it("matches the wrapped kind + a nested page object", () => {
    expect(isV2FullPageExport({ kind: FULL_PAGE_EXPORT_KIND, page: {} })).toBe(true);
    expect(isV2FullPageExport({ page: { title: "x" } })).toBe(true);
  });

  it("does not match a bare flat page, arrays, or non-objects", () => {
    expect(isV2FullPageExport({ title: "x", color_primary: "#fff" })).toBe(false);
    expect(isV2FullPageExport([{ page: {} }])).toBe(false);
    expect(isV2FullPageExport(null)).toBe(false);
  });
});

describe("convertV2FullPage — round-trip", () => {
  const json = exportFullPageToJson(V2_PAGE, [BLOG_POST]);
  const { updates, sectionCount, warnings, blogPosts } = convertV2FullPage(json);
  const u = updates as Record<string, unknown>;

  it("preserves settings / hero / colors / fonts", () => {
    expect(u.title).toBe("Mi Página");
    expect(u.color_primary).toBe("#ff0000");
    expect(u.color_card).toBe("#111111");
    expect(u.font_heading).toBe("Unbounded");
    expect(u.cookie_consent_enabled).toBe(true);
    expect(warnings).toEqual([]);
  });

  it("drops identity / system / slug fields", () => {
    expect(u.id).toBeUndefined();
    expect(u.owner_id).toBeUndefined();
    expect(u.created_at).toBeUndefined();
    expect(u.updated_at).toBeUndefined();
    expect(u.page_views).toBeUndefined();
    expect(u.slug).toBeUndefined();
  });

  it("keeps the same section count with fresh UUID ids", () => {
    expect(sectionCount).toBe(2);
    const sections = updates.sections ?? [];
    for (const s of sections) {
      expect(s.id).toMatch(UUID_RE);
      expect(s.id).not.toBe("a1");
      expect(s.id).not.toBe("b1");
    }
  });

  it("remaps a page-level scroll CTA target to the new section id", () => {
    const about = (updates.sections ?? []).find((s) => s.label === "Sobre nosotros");
    expect(about).toBeDefined();
    expect(u.main_cta_target).toBe(about?.id);
    expect(u.main_cta_target).toMatch(UUID_RE);
  });

  it("remaps a section button's scroll target to the new section id", () => {
    const about = (updates.sections ?? []).find((s) => s.label === "Sobre nosotros");
    const button = (updates.sections ?? []).find((s) => s.type === "button");
    const content = button?.content as Record<string, unknown>;
    expect(content.buttonTarget).toBe(about?.id);
  });

  it("leaves non-section CTA targets (URLs) untouched", () => {
    expect(u.floating_cta_target).toBe("https://example.com");
  });

  it("gives blog posts fresh ids, keeps slugs, leaves page_id for the caller", () => {
    expect(blogPosts).toHaveLength(1);
    const [post] = blogPosts;
    expect(post).toBeDefined();
    if (!post) return;
    expect(post.id).toMatch(UUID_RE);
    expect(post.id).not.toBe("old-post-id");
    expect(post.slug).toBe("hello-world");
    expect(post.page_id).toBe("old-page-id"); // caller overwrites
  });

  it("throws on invalid JSON", () => {
    expect(() => convertV2FullPage("not json")).toThrow(/Invalid JSON/i);
  });
});

describe("importFullPage — auto-detection", () => {
  it("routes a v2 export through the v2 importer (with blog posts)", () => {
    const json = exportFullPageToJson(V2_PAGE, [BLOG_POST]);
    const result = importFullPage(json);
    expect(result.sectionCount).toBe(2);
    expect(result.blogPosts).toHaveLength(1);
  });

  it("still imports a legacy v1 full-page file (no blog posts)", () => {
    const V1_FULL_PAGE = {
      id: "v1-id",
      slug: "v1-slug",
      title: "V1 Page",
      color_card_background: "#111111", // v1 rename source
      sections: [
        { id: 1, type: "about", label: "x", layout: "card", show: true, content: { text: "<p>hi</p>" } },
      ],
    };
    const result = importFullPage(JSON.stringify(V1_FULL_PAGE));
    const u = result.updates as Record<string, unknown>;
    expect(u.title).toBe("V1 Page");
    expect(u.color_card).toBe("#111111"); // v1→v2 rename applied
    expect(u.id).toBeUndefined();
    expect(result.blogPosts).toEqual([]);
  });

  it("throws on invalid JSON and on an unrecognized shape", () => {
    expect(() => importFullPage("not json")).toThrow(/Invalid JSON/i);
    expect(() => importFullPage(JSON.stringify([1, 2, 3]))).toThrow(/Invalid format/i);
  });
});
