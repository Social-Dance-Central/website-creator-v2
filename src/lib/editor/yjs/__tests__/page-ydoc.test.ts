import { describe, expect, it } from "vitest";
import * as Y from "yjs";

import { appPageToDbWrites } from "@/lib/supabase/adapters";
import {
  QUARANTINE_FLAG_KEY,
  QUARANTINE_RAW_KEY,
  quarantineSection,
} from "@/schemas/section";
import type { Page, Section } from "@/types";
import {
  removePrimitiveArrayItem,
  replacePrimitiveArrayItem,
} from "@/lib/editor/primitive-array-identity";

import {
  applyPageToYDoc,
  pageToYDoc,
  syncStructuredMap,
  yDocToPage,
} from "../page-ydoc";
import { normalizePageForYDoc } from "../page-normalization";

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

  it("preserves section and stable array-item identities while reconciling", () => {
    const page = {
      ...minimalPage,
      sections: [makeSection({
        id: "s1",
        content: { items: [{ id: "a", text: "A" }, { id: "b", text: "B" }] },
      })],
    } as Page;
    const doc = pageToYDoc(page);
    const section = doc.getArray<Y.Map<unknown>>("sections").get(0);
    const content = section.get("content") as Y.Map<unknown>;
    const items = content.get("items") as Y.Array<unknown>;
    const firstItem = items.get(0);

    applyPageToYDoc(doc, {
      ...page,
      sections: [makeSection({
        id: "s1",
        label: "Changed",
        content: { items: [{ id: "a", text: "Edited" }, { id: "b", text: "B" }] },
      })],
    });

    expect(doc.getArray<Y.Map<unknown>>("sections").get(0)).toBe(section);
    expect(section.get("content")).toBe(content);
    expect((content.get("items") as Y.Array<unknown>).get(0)).toBe(firstItem);
    expect((firstItem as Y.Map<unknown>).get("text")).toBe("Edited");
  });

  it("densifies fractional collaboration ranks before returning a database-facing page", () => {
    const doc = pageToYDoc({
      ...minimalPage,
      sections: [
        makeSection({ id: "a", sort_order: 0 }),
        makeSection({ id: "inserted", sort_order: 0.5 }),
        makeSection({ id: "b", sort_order: 1 }),
      ],
    } as Page);

    const page = yDocToPage(doc);
    expect(page.sections?.map((section) => section.id)).toEqual(["a", "inserted", "b"]);
    expect(page.sections?.map((section) => section.sort_order)).toEqual([0, 1, 2]);
  });
});

describe("page-ydoc concurrent convergence", () => {
  function peers(page: Page): [Y.Doc, Y.Doc, Uint8Array, Uint8Array] {
    const seed = pageToYDoc(page);
    const update = Y.encodeStateAsUpdate(seed);
    const left = new Y.Doc();
    const right = new Y.Doc();
    Y.applyUpdate(left, update);
    Y.applyUpdate(right, update);
    return [left, right, Y.encodeStateVector(left), Y.encodeStateVector(right)];
  }

  it("preserves a section edit made concurrently with a reorder", () => {
    const [left, right, leftVector, rightVector] = peers(fullPage);
    const leftSection = left.getArray<Y.Map<unknown>>("sections").toArray()
      .find((section) => section.get("id") === "s1")!;
    leftSection.set("label", "Edited concurrently");

    const rightSections = right.getArray<Y.Map<unknown>>("sections").toArray();
    const desired = ["s3", "s1", "s2"];
    for (const section of rightSections) {
      section.set("sort_order", desired.indexOf(String(section.get("id"))));
    }

    Y.applyUpdate(left, Y.encodeStateAsUpdate(right, rightVector));
    Y.applyUpdate(right, Y.encodeStateAsUpdate(left, leftVector));

    expect(yDocToPage(left)).toEqual(yDocToPage(right));
    expect(yDocToPage(left).sections?.map((section) => section.id)).toEqual(desired);
    expect(yDocToPage(left).sections?.find((section) => section.id === "s1")?.label)
      .toBe("Edited concurrently");
  });

  it("merges edits to different translated sections instead of replacing the blob", () => {
    const page: Page = {
      id: "translations-concurrent",
      owner_id: "owner-1",
      translations: {
        es: {
          sections: {
            s1: { content: { heading: "Uno" } },
            s2: { content: { heading: "Dos" } },
          },
        },
      },
      sections: [makeSection({ id: "s1" }), makeSection({ id: "s2", sort_order: 1 })],
    };
    const [left, right, leftVector, rightVector] = peers(page);
    const leftTranslations = left.getMap("meta").get("translations") as Y.Map<unknown>;
    const rightTranslations = right.getMap("meta").get("translations") as Y.Map<unknown>;
    syncStructuredMap(leftTranslations, {
      es: { sections: {
        s1: { content: { heading: "Edit one" } },
        s2: { content: { heading: "Dos" } },
      } },
    });
    syncStructuredMap(rightTranslations, {
      es: { sections: {
        s1: { content: { heading: "Uno" } },
        s2: { content: { heading: "Edit two" } },
      } },
    });

    Y.applyUpdate(left, Y.encodeStateAsUpdate(right, rightVector));
    Y.applyUpdate(right, Y.encodeStateAsUpdate(left, leftVector));

    expect(yDocToPage(left)).toEqual(yDocToPage(right));
    expect(yDocToPage(left).translations?.es?.sections?.s1?.content?.heading).toBe("Edit one");
    expect(yDocToPage(left).translations?.es?.sections?.s2?.content?.heading).toBe("Edit two");
  });

  it("preserves a translated item edit concurrent with reordering a legacy id-less list", () => {
    const normalized = normalizePageForYDoc({
      ...minimalPage,
      translations: {
        es: {
          sections: {
            s1: { content: { items: [{ title: "one" }, { title: "two" }] } },
          },
        },
      },
      sections: [makeSection({ id: "s1" })],
    } as Page);
    const [left, right, leftVector, rightVector] = peers(normalized);
    const getTranslatedItems = (doc: Y.Doc) => {
      const translations = doc.getMap("meta").get("translations") as Y.Map<unknown>;
      const locale = translations.get("es") as Y.Map<unknown>;
      const sections = locale.get("sections") as Y.Map<unknown>;
      const section = sections.get("s1") as Y.Map<unknown>;
      const content = section.get("content") as Y.Map<unknown>;
      return content.get("items") as Y.Array<Y.Map<unknown>>;
    };
    getTranslatedItems(left).toArray().find((item) => item.get("title") === "two")!
      .set("title", "TWO");

    const reordered = JSON.parse(JSON.stringify(yDocToPage(right).translations)) as {
      es: { sections: { s1: { content: { items: unknown[] } } } };
    };
    reordered.es.sections.s1.content.items.reverse();
    syncStructuredMap(right.getMap("meta").get("translations") as Y.Map<unknown>, reordered);

    Y.applyUpdate(left, Y.encodeStateAsUpdate(right, rightVector));
    Y.applyUpdate(right, Y.encodeStateAsUpdate(left, leftVector));

    expect(yDocToPage(left)).toEqual(yDocToPage(right));
    const items = yDocToPage(left).translations?.es?.sections?.s1?.content?.items as
      Array<{ id: string; title: string }>;
    expect(items.map((item) => item.title)).toEqual(["TWO", "one"]);
    expect(items.every((item) => typeof item.id === "string")).toBe(true);
  });

  it("merges edits to different stable-id content array items", () => {
    const page = {
      ...minimalPage,
      sections: [makeSection({
        id: "s1",
        content: { items: [{ id: "a", text: "A" }, { id: "b", text: "B" }] },
      })],
    } as Page;
    const [left, right, leftVector, rightVector] = peers(page);
    const getItems = (doc: Y.Doc) => {
      const section = doc.getArray<Y.Map<unknown>>("sections").get(0);
      return (section.get("content") as Y.Map<unknown>).get("items") as Y.Array<Y.Map<unknown>>;
    };
    getItems(left).toArray().find((item) => item.get("id") === "a")!.set("text", "Left edit");
    getItems(right).toArray().find((item) => item.get("id") === "b")!.set("text", "Right edit");

    Y.applyUpdate(left, Y.encodeStateAsUpdate(right, rightVector));
    Y.applyUpdate(right, Y.encodeStateAsUpdate(left, leftVector));

    expect(yDocToPage(left)).toEqual(yDocToPage(right));
    const items = (yDocToPage(left).sections?.[0]?.content as { items: Array<{ text: string }> }).items;
    expect(items.map((item) => item.text)).toEqual(["Left edit", "Right edit"]);
  });

  it("preserves an image edit made concurrently with an id-less gallery reorder", () => {
    const normalized = normalizePageForYDoc({
      ...minimalPage,
      sections: [makeSection({
        id: "gallery",
        content: {
          enhancedGalleryImages: [
            { url: "a.jpg", caption: "" },
            { url: "b.jpg", caption: "" },
          ],
        },
      })],
    } as Page);
    const [left, right, leftVector, rightVector] = peers(normalized);
    const getContent = (doc: Y.Doc) => doc.getArray<Y.Map<unknown>>("sections")
      .get(0).get("content") as Y.Map<unknown>;
    const leftImages = getContent(left).get("enhancedGalleryImages") as Y.Array<Y.Map<unknown>>;
    leftImages.toArray().find((image) => image.get("url") === "a.jpg")!
      .set("caption", "Edited");
    const rightPage = yDocToPage(right);
    const rightImages = (rightPage.sections?.[0]?.content as {
      enhancedGalleryImages: Array<Record<string, unknown>>;
    }).enhancedGalleryImages;
    syncStructuredMap(getContent(right), {
      enhancedGalleryImages: [...rightImages].reverse(),
    });

    Y.applyUpdate(left, Y.encodeStateAsUpdate(right, rightVector));
    Y.applyUpdate(right, Y.encodeStateAsUpdate(left, leftVector));

    expect(yDocToPage(left)).toEqual(yDocToPage(right));
    const merged = (yDocToPage(left).sections?.[0]?.content as {
      enhancedGalleryImages: Array<{ url: string; caption: string }>;
    }).enhancedGalleryImages;
    expect(merged.map((image) => image.url)).toEqual(["b.jpg", "a.jpg"]);
    expect(merged.find((image) => image.url === "a.jpg")?.caption).toBe("Edited");
  });

  it("preserves a primitive-list edit made concurrently with deleting another item", () => {
    const page = {
      ...minimalPage,
      sections: [makeSection({
        id: "pricing",
        content: { features: ["one", "two"] },
      })],
    } as Page;
    const [left, right, leftVector, rightVector] = peers(page);
    const getContent = (doc: Y.Doc) => doc.getArray<Y.Map<unknown>>("sections")
      .get(0).get("content") as Y.Map<unknown>;
    syncStructuredMap(getContent(left), { features: ["one", "TWO"] });
    syncStructuredMap(getContent(right), { features: ["two"] });

    Y.applyUpdate(left, Y.encodeStateAsUpdate(right, rightVector));
    Y.applyUpdate(right, Y.encodeStateAsUpdate(left, leftVector));

    expect(yDocToPage(left)).toEqual(yDocToPage(right));
    expect((yDocToPage(left).sections?.[0]?.content as { features: string[] }).features)
      .toEqual(["TWO"]);
  });

  it("merges independent edits to equal primitive-list values by logical slot", () => {
    const page = {
      ...minimalPage,
      sections: [makeSection({
        id: "pricing",
        content: { features: ["same", "same"] },
      })],
    } as Page;
    const [left, right, leftVector, rightVector] = peers(page);
    const getContent = (doc: Y.Doc) => doc.getArray<Y.Map<unknown>>("sections")
      .get(0).get("content") as Y.Map<unknown>;
    syncStructuredMap(getContent(left), { features: ["LEFT", "same"] });
    syncStructuredMap(getContent(right), { features: ["same", "RIGHT"] });

    Y.applyUpdate(left, Y.encodeStateAsUpdate(right, rightVector));
    Y.applyUpdate(right, Y.encodeStateAsUpdate(left, leftVector));

    expect(yDocToPage(left)).toEqual(yDocToPage(right));
    expect((yDocToPage(left).sections?.[0]?.content as { features: string[] }).features)
      .toEqual(["LEFT", "RIGHT"]);
  });

  it("preserves an edit to the second duplicate while a peer deletes the first", () => {
    const page = {
      ...minimalPage,
      sections: [makeSection({
        id: "pricing",
        content: { features: ["same", "same"] },
      })],
    } as Page;
    const [left, right, leftVector, rightVector] = peers(page);
    const getContent = (doc: Y.Doc) => doc.getArray<Y.Map<unknown>>("sections")
      .get(0).get("content") as Y.Map<unknown>;
    const features = (doc: Y.Doc): string[] => (
      yDocToPage(doc).sections?.[0]?.content as { features: string[] }
    ).features;

    syncStructuredMap(getContent(left), {
      features: removePrimitiveArrayItem(features(left), 0),
    });
    syncStructuredMap(getContent(right), {
      features: replacePrimitiveArrayItem(features(right), 1, "RIGHT"),
    });

    Y.applyUpdate(left, Y.encodeStateAsUpdate(right, rightVector));
    Y.applyUpdate(right, Y.encodeStateAsUpdate(left, leftVector));

    expect(yDocToPage(left)).toEqual(yDocToPage(right));
    expect(features(left)).toEqual(["RIGHT"]);
  });

  it("merges edits to different fields in top-level array items", () => {
    const page = {
      ...minimalPage,
      social_links: [
        { platform: "instagram", url: "https://old/instagram" },
        { platform: "x", url: "https://old/x" },
      ],
    } as Page;
    const [left, right, leftVector, rightVector] = peers(page);
    const leftLinks = left.getMap("meta").get("social_links") as Y.Array<Y.Map<unknown>>;
    const rightLinks = right.getMap("meta").get("social_links") as Y.Array<Y.Map<unknown>>;
    leftLinks.get(0).set("url", "https://new/instagram");
    rightLinks.get(1).set("url", "https://new/x");

    Y.applyUpdate(left, Y.encodeStateAsUpdate(right, rightVector));
    Y.applyUpdate(right, Y.encodeStateAsUpdate(left, leftVector));

    expect(yDocToPage(left)).toEqual(yDocToPage(right));
    expect(yDocToPage(left).social_links).toEqual([
      { platform: "instagram", url: "https://new/instagram" },
      { platform: "x", url: "https://new/x" },
    ]);
  });
});

describe("pre-hydration normalization", () => {
  it("migrates legacy anchors, backfills item ids, and quarantines unreadable sections", () => {
    const normalized = normalizePageForYDoc({
      id: "legacy-page",
      owner_id: "owner-1",
      sections: [
        {
          id: "legacy-anchor",
          type: "highlights",
          label: "Classes",
          show: true,
          sort_order: 0,
          layout: "card",
          page_slug: "classes",
          navigation_mode: "page",
          content: { items: [{ text: "One" }] },
        },
        { id: "broken", type: "about", content: "not-an-object" },
      ],
    } as unknown as Page);
    const sections = normalized.sections as Array<Record<string, unknown>>;

    expect(sections[0]?.type).toBe("metadata");
    expect(sections[1]?.hidden_parent_id).toBe(sections[0]?.id);
    expect(
      ((sections[1]?.content as Record<string, unknown>).items as Array<Record<string, unknown>>)[0]?.id,
    ).toEqual(expect.any(String));
    expect(sections[2]?.__quarantined).toBe(true);
    expect(sections[2]?.__rawSection).toEqual({
      id: "broken",
      type: "about",
      content: "not-an-object",
    });
  });

  it("backfills stable ids for gallery, download, social, and footer arrays", () => {
    const normalized = normalizePageForYDoc({
      id: "arrays",
      owner_id: "owner-1",
      social_links: [{ platform: "instagram", url: "https://instagram.com/x" }],
      footer_links: [{ label: "Terms", type: "url", target: "/terms" }],
      translations: {
        es: {
          sections: {
            translated: { content: { items: [{ title: "Translated item" }] } },
          },
        },
      },
      sections: [makeSection({
        content: {
          enhancedGalleryImages: [{ url: "image.jpg" }],
          files: [{ url: "file.pdf", name: "File", fileName: "file.pdf" }],
        },
      } as never)],
    } as Page);

    expect(normalized.social_links?.[0]?.id).toEqual(expect.any(String));
    expect(normalized.footer_links?.[0]?.id).toEqual(expect.any(String));
    const content = normalized.sections?.[0]?.content as Record<string, Array<{ id?: string }>>;
    expect(content.enhancedGalleryImages?.[0]?.id).toEqual(expect.any(String));
    expect(content.files?.[0]?.id).toEqual(expect.any(String));
    const translatedItems = normalized.translations?.es?.sections?.translated?.content?.items as
      Array<{ id?: string }>;
    expect(translatedItems[0]?.id).toEqual(expect.any(String));
  });

  it("keeps the protected GitHub repository outside the shared Y.Doc", () => {
    const doc = pageToYDoc({ ...minimalPage, github_repo_name: "admin-target" } as Page);
    expect(doc.getMap("meta").has("github_repo_name")).toBe(false);
    expect(yDocToPage(doc).github_repo_name).toBeUndefined();
  });

  it("quarantines enum-invalid sections like the zod load path (parseSection + quarantineSection)", () => {
    const raw = {
      id: "invalid-layout",
      type: "about",
      label: "Invalid",
      show: true,
      sort_order: 0,
      layout: "wide-ish",
      content: {},
    };
    const normalized = normalizePageForYDoc({ sections: [raw] } as unknown as Page);
    const section = (normalized.sections as Array<Record<string, unknown>>)[0]!;

    expect(section.__quarantined).toBe(true);
    expect(section.layout).toBe("full-width");
    expect(section.__rawSection).toEqual(raw);
  });
});
