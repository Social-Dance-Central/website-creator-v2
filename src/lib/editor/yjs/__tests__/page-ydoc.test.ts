import { describe, expect, it } from "vitest";

import { appPageToDbWrites } from "@/lib/supabase/adapters";
import {
  QUARANTINE_FLAG_KEY,
  QUARANTINE_RAW_KEY,
  quarantineSection,
} from "@/schemas/section";
import type { Page, Section } from "@/types";

import {
  applyPageToYDoc,
  pageToYDoc,
  yDocToPage,
} from "../page-ydoc";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeSection(over: Partial<Section> & { id: string }): Section {
  return {
    label: "Section",
    show: true,
    sort_order: 0,
    layout: "card",
    type: "about",
    content: { heading: "Heading", body: "Body" },
    ...over,
  } as unknown as Section;
}

/** Empty / minimal page — only required fields + an empty sections array. */
const minimalPage: Page = {
  id: "page-min",
  owner_id: "owner-1",
  sections: [],
};

/** Full page with many scalar fields, opaque array/record fields, and several
 *  sections spanning types + optional-field coverage. */
const fullPage: Page = {
  id: "page-full",
  owner_id: "owner-1",
  version: 7,
  slug: "home",
  title: "Home",
  tagline: "Welcome",
  status: "published",
  attributes: ["a", "b", "c"],
  hero_layout: "centered",
  show_hero_scroll_indicator: true,
  hero_blur: 0,
  color_primary: "#112233",
  robots_index: false,
  cookie_consent_enabled: true,
  default_language: "en",
  enabled_languages: ["en", "es"],
  social_links: [
    { platform: "instagram", url: "https://ig/x", extra: "keep-me" },
    { platform: "x", url: "https://x/y" },
  ],
  footer_links: [{ label: "Terms", type: "url", target: "/terms" }],
  sections: [
    makeSection({
      id: "s1",
      type: "about",
      content: { heading: "About", body: "Text", nested: { z: 1, a: 2, m: 3 } },
    }),
    makeSection({
      id: "s2",
      type: "image",
      layout: "full-width",
      description: "an image",
      background_type: "solid",
      background_color: "#000000",
      content: { url: "https://img/1", altText: "alt" },
    }),
    makeSection({
      id: "s3",
      type: "highlights",
      show: false,
      sort_order: 2,
      content: { items: [{ text: "one" }, { text: "two" }] },
    }),
  ],
};

/** Page carrying a `translations` record (opaque, stored by reference). */
const translationsPage: Page = {
  id: "page-tr",
  owner_id: "owner-1",
  default_language: "en",
  translations: {
    es: {
      title: "Inicio",
      seo_title: "Inicio SEO",
      seo_description: "desc",
      sections: {
        s1: { label: "Sobre", description: "desc", content: { heading: "Sobre" } },
      },
    },
  },
  sections: [makeSection({ id: "s1" })],
};

/** Page whose only section is a quarantined blob (built via the real quarantine
 *  path) — its extra `__quarantined` / `__rawSection` keys must survive verbatim. */
const rawQuarantined = {
  id: "q1",
  type: "mystery",
  content: "not-an-object",
  weird_key: { deeply: { nested: [1, 2, 3] } },
  another: null,
};
const quarantinedSection = quarantineSection(rawQuarantined, 0);
const quarantinePage: Page = {
  id: "page-q",
  owner_id: "owner-1",
  sections: [quarantinedSection as unknown as Section],
};

/** Page mixing present + ABSENT optional fields; the absent ones must stay absent
 *  (never materialized as null/undefined) after a round-trip. */
const mixedPage: Page = {
  id: "page-mixed",
  owner_id: "owner-1",
  title: "Present title",
  color_primary: "#abcdef",
  robots_index: true,
  // tagline / slug / status / hero_layout deliberately ABSENT.
  sections: [makeSection({ id: "s1" })],
};

const corpus: Array<{ name: string; page: Page }> = [
  { name: "minimal", page: minimalPage },
  { name: "full", page: fullPage },
  { name: "translations", page: translationsPage },
  { name: "quarantine", page: quarantinePage },
  { name: "mixed present/absent", page: mixedPage },
];

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("page-ydoc round-trip identity", () => {
  for (const { name, page } of corpus) {
    it(`round-trips ${name} identically`, () => {
      expect(yDocToPage(pageToYDoc(page))).toEqual(page);
    });
  }

  it("keeps a quarantined section's raw keys verbatim", () => {
    const rt = yDocToPage(pageToYDoc(quarantinePage));
    const section = rt.sections?.[0] as unknown as Record<string, unknown>;
    expect(section[QUARANTINE_FLAG_KEY]).toBe(true);
    expect(section[QUARANTINE_RAW_KEY]).toEqual(rawQuarantined);
    // The normalized quarantined shape survives verbatim (id/type preserved).
    expect(section).toEqual(quarantinedSection);
  });

  it("keeps ABSENT optional fields absent (not null/undefined)", () => {
    const rt = yDocToPage(pageToYDoc(mixedPage));
    expect(rt).not.toHaveProperty("tagline");
    expect(rt).not.toHaveProperty("slug");
    expect(rt).not.toHaveProperty("status");
    expect(rt).not.toHaveProperty("hero_layout");
    // Present ones survive.
    expect(rt.title).toBe("Present title");
    expect(rt.robots_index).toBe(true);
  });
});

describe("page-ydoc digest parity (protects the server md5 no-op guard)", () => {
  for (const { name, page } of corpus) {
    it(`appPageToDbWrites is identical after a round-trip for ${name}`, () => {
      const rt = yDocToPage(pageToYDoc(page));
      expect(appPageToDbWrites(rt)).toEqual(appPageToDbWrites(page));
    });
  }
});

describe("page-ydoc order preservation", () => {
  it("preserves section order", () => {
    const rt = yDocToPage(pageToYDoc(fullPage));
    expect(rt.sections?.map((s) => s.id)).toEqual(["s1", "s2", "s3"]);
  });

  it("preserves a content object's key order", () => {
    const content = { heading: "H", body: "B", nested: { z: 1, a: 2, m: 3 } };
    const page: Page = {
      id: "page-order",
      owner_id: "owner-1",
      sections: [makeSection({ id: "s1", content })],
    };
    const rt = yDocToPage(pageToYDoc(page));
    const rtContent = (rt.sections?.[0] as unknown as { content: Record<string, unknown> })
      .content;
    expect(Object.keys(rtContent)).toEqual(["heading", "body", "nested"]);
    expect(Object.keys(rtContent.nested as Record<string, unknown>)).toEqual(["z", "a", "m"]);
  });
});

describe("applyPageToYDoc replaces prior contents", () => {
  it("applying page B into a doc that held page A yields B", () => {
    const doc = pageToYDoc(fullPage);
    applyPageToYDoc(doc, minimalPage);
    expect(yDocToPage(doc)).toEqual(minimalPage);

    applyPageToYDoc(doc, translationsPage);
    expect(yDocToPage(doc)).toEqual(translationsPage);
  });
});
