import {
  exportFullPageToJson,
  convertFullPage,
} from "@/lib/full-page-transfer";
import { FULL_PAGE_EXPORT_KIND } from "@shared/page-adapter";
import type { BlogPost, Page } from "@/types";

/** A page with an anchor section, a scroll-button pointing at it, and CTAs. */
const PAGE = {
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
      content: { buttonType: "scroll-to-section", buttonTarget: "a1", buttonLabel: "Salta" },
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
    const parsed = JSON.parse(exportFullPageToJson(PAGE, [BLOG_POST])) as Record<string, unknown>;
    expect(parsed.version).toBe(1);
    expect(parsed.kind).toBe(FULL_PAGE_EXPORT_KIND);
    expect((parsed.page as Record<string, unknown>).title).toBe("Mi Página");
    expect((parsed.page as { sections: unknown[] }).sections).toHaveLength(2);
    expect(parsed.blogPosts).toHaveLength(1);
  });
});

describe("convertFullPage — round-trip", () => {
  const json = exportFullPageToJson(PAGE, [BLOG_POST]);
  const { updates, sectionCount, warnings, blogPosts } = convertFullPage(json);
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
});

describe("convertFullPage — section translation remap", () => {
  // A page whose `fr` translations are keyed by the OLD section ids, plus an
  // override targeting a section that isn't in the import (must be dropped).
  const PAGE_WITH_TRANSLATIONS = {
    ...(PAGE as unknown as Record<string, unknown>),
    translations: {
      fr: {
        sections: {
          a1: { label: "Sur nous", content: { text: "<p>bonjour</p>" } },
          "ghost-section": { label: "orphelin" },
        },
      },
    },
  } as unknown as Page;

  const { updates } = convertFullPage(exportFullPageToJson(PAGE_WITH_TRANSLATIONS, []));
  const u = updates as Record<string, unknown>;
  const about = (updates.sections ?? []).find((s) => s.label === "Sobre nosotros");
  const frSections = (u.translations as Record<string, { sections: Record<string, unknown> }>).fr
    ?.sections as Record<string, unknown>;

  it("re-keys section translations from the old id to the new section id", () => {
    expect(about?.id).toMatch(UUID_RE);
    expect(frSections[about!.id]).toEqual({
      label: "Sur nous",
      content: { text: "<p>bonjour</p>" },
    });
    // The stale key is gone — a projection would otherwise reject with
    // "Translation targets a missing section" (SQLSTATE 22023).
    expect(frSections.a1).toBeUndefined();
  });

  it("drops a translation override whose section is not in the import", () => {
    expect(frSections["ghost-section"]).toBeUndefined();
    expect(Object.keys(frSections)).toEqual([about!.id]);
  });
});

describe("convertFullPage — errors & edge cases", () => {
  it("throws on invalid JSON", () => {
    expect(() => convertFullPage("not json")).toThrow(/Invalid JSON/i);
  });

  it("throws on an unrecognized (non-object) shape", () => {
    expect(() => convertFullPage(JSON.stringify([1, 2, 3]))).toThrow(/Invalid format/i);
  });

  it("accepts a bare (unwrapped) page object with no blog posts", () => {
    const bare = JSON.stringify({ title: "Bare", color_primary: "#00ff00", sections: [] });
    const result = convertFullPage(bare);
    const u = result.updates as Record<string, unknown>;
    expect(u.title).toBe("Bare");
    expect(result.blogPosts).toEqual([]);
  });

  it("skips fields with the wrong type instead of failing the whole import", () => {
    const bad = JSON.stringify({ page: { title: "ok", color_primary: 12345, sections: [] } });
    const result = convertFullPage(bad);
    const u = result.updates as Record<string, unknown>;
    expect(u.title).toBe("ok");
    expect(u.color_primary).toBeUndefined();
    expect(result.warnings).toContain("color_primary");
  });

  it("keeps each survey's backend id, but a repeated one gets its own", () => {
    const survey = (id: string, surveyId: string) =>
      ({ id, show: true, type: "survey", label: id, layout: "card", content: { survey_id: surveyId, steps: [] } });
    const result = convertFullPage(JSON.stringify({
      title: "T",
      sections: [survey("a", "feedback"), survey("b", "feedback"), survey("c", "staff")],
    }));
    const ids = (result.updates.sections ?? []).map((s) => (s.content as Record<string, unknown>).survey_id);
    expect(ids[0]).toBe("feedback");
    expect(ids[1]).toMatch(/^feedback-[a-z0-9]{6}$/);
    expect(ids[2]).toBe("staff");
  });
});
