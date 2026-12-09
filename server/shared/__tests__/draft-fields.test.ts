import { describe, expect, it } from "vitest";
import type * as Y from "yjs";
import { pageToYDoc, yDocToPage } from "../page-ydoc.js";
import {
  MAX_DRAFT_EDITS,
  applyDraftEdits,
  checkDraftValue,
  listDraftFields,
} from "../draft-fields.js";

// Fictional fixture: no real customer data.
function fixture(): Record<string, unknown> {
  return {
    id: "page-1",
    title: "<p>Studio Demo</p>",
    tagline: "Dance classes",
    seo_description: "Old description",
    app_mode: false,
    sections: [
      {
        id: "s-about", type: "about", label: "About", description: "", show: true, sort_order: 0,
        content: { text: "<p>Old text</p>", alignment: "left", linkTarget: "https://x.test" },
      },
      {
        id: "s-classes", type: "about", label: "Classes", show: true, sort_order: 1,
        navigation_mode: "page", page_slug: "classes", content: { text: "" },
      },
      {
        id: "s-off", type: "about", label: "Off", show: true, sort_order: 2,
        navigation_mode: "page", page_slug: "off", content: { advanced_seo: false },
      },
      {
        id: "s-gallery", type: "enhanced_gallery", label: "Gallery", show: true, sort_order: 3,
        content: { enhancedGalleryImages: [{ id: "img-1", url: "/media/a.webp" }, { url: "/media/no-id.webp" }] },
      },
      {
        id: "s-survey", type: "survey", label: "Survey", show: true, sort_order: 5,
        content: { intro: "Tell us" },
      },
      {
        id: "s-image", type: "image", label: "Photo", show: true, sort_order: 6,
        content: { image: "/media/photo.webp", caption: "" },
      },
      {
        id: "s-code", type: "html_block", label: "Embed", show: true, sort_order: 4,
        content: { text: "<script>x()</script>" },
      },
    ],
  };
}

const ORIGIN = { source: "draft-edit" };

describe("listDraftFields", () => {
  const fields = listDraftFields(fixture());
  const targets = fields.map((f) => f.target);

  it("lists the page fields of the four areas with their current values", () => {
    expect(targets).toEqual(expect.arrayContaining(["page.seo_title", "page.focus_keyword", "page.business_phone", "page.hero_image_alt"]));
    expect(fields.find((f) => f.target === "page.seo_description")?.value).toBe("Old description");
    expect(fields.find((f) => f.target === "page.business_phone")?.value).toBe("");
  });

  it("never lists app settings (admin-only fields are pinned in server/collab/__tests__/draft-edits.test.ts)", () => {
    expect(targets.some((t) => t === "page.app_mode")).toBe(false);
  });

  it("lists section headings, subtitles and text, but not links or code sections", () => {
    expect(targets).toEqual(expect.arrayContaining([
      "section:s-about.label", "section:s-about.description", "section:s-about.content.text",
    ]));
    expect(targets).not.toContain("section:s-about.content.linkTarget");
    expect(targets.some((t) => t.startsWith("section:s-code"))).toBe(false);
  });

  it("lists a sub-page meta description only when its own SEO is not switched off", () => {
    expect(targets).toContain("section:s-classes.seo_description");
    expect(targets).not.toContain("section:s-off.seo_description");
    expect(targets).not.toContain("section:s-about.seo_description");
  });

  it("makes content text rich only where the section's editor writes HTML", () => {
    const kind = (target: string) => fields.find((f) => f.target === target)?.kind;
    expect(kind("section:s-about.content.text")).toBe("rich");
    expect(kind("section:s-image.content.caption")).toBe("rich");
    expect(kind("section:s-survey.content.intro")).toBe("line");
  });

  it("offers alt text for an image section that has a picture but no alt yet", () => {
    expect(targets).toContain("section:s-image.content.altText");
  });

  it("lists alt text for gallery images that have an id", () => {
    expect(targets).toContain("section:s-gallery.content.enhancedGalleryImages.img-1.altText");
    expect(targets.filter((t) => t.includes("enhancedGalleryImages"))).toHaveLength(1);
  });
});

describe("checkDraftValue", () => {
  it("drops tags and tidies whitespace", () => {
    expect(checkDraftValue({ kind: "line", max: 50 }, "  <b>Salsa</b>   classes <script>  ")).toEqual({ value: "Salsa classes" });
  });

  it("turns several paragraphs into escaped <p> paragraphs for rich fields", () => {
    expect(checkDraftValue({ kind: "rich", max: 100 }, "Mon: Salsa & Bachata\nTue: Kizomba")).toEqual({
      value: "<p>Mon: Salsa &amp; Bachata</p><p>Tue: Kizomba</p>",
    });
    expect(checkDraftValue({ kind: "rich", max: 100 }, "One line")).toEqual({ value: "One line" });
  });

  it("refuses empty, too long and badly shaped values without truncating", () => {
    expect(checkDraftValue({ kind: "line", max: 5 }, "   ")).toEqual({ problem: "missing-value" });
    expect(checkDraftValue({ kind: "line", max: 5 }, "toolong")).toEqual({ problem: "too-long", max: 5 });
    expect(checkDraftValue({ kind: "email", max: 50 }, "not an email")).toEqual({ problem: "invalid-email" });
    expect(checkDraftValue({ kind: "phone", max: 50 }, "call us")).toEqual({ problem: "invalid-phone" });
    expect(checkDraftValue({ kind: "url", max: 50 }, "mailto:a@b.c")).toEqual({ problem: "invalid-url" });
  });

  it("drops control characters such as NUL", () => {
    expect(checkDraftValue({ kind: "line", max: 50 }, "Sal\u0000sa\u0007")).toEqual({ value: "Salsa" });
  });

  it("makes a website absolute", () => {
    expect(checkDraftValue({ kind: "url", max: 50 }, "www.example.com")).toEqual({ value: "https://www.example.com" });
  });
});

describe("applyDraftEdits", () => {
  it("writes listed fields in one transaction with the given origin and reports before/after", () => {
    const doc = pageToYDoc(fixture());
    const origins: unknown[] = [];
    doc.on("afterTransaction", (tr: Y.Transaction) => { origins.push(tr.origin); });
    const results = applyDraftEdits(doc, [
      { target: "page.seo_description", value: "Salsa and bachata classes in a fictional town." },
      { target: "page.business_phone", value: "+34 600 000 000" },
      { target: "section:s-about.description", value: "Line one\nLine two" },
      { target: "section:s-classes.seo_description", value: "Weekly classes." },
      { target: "section:s-gallery.content.enhancedGalleryImages.img-1.altText", value: "Couple dancing" },
    ], ORIGIN);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(results[0]).toMatchObject({ before: "Old description", changed: true });
    expect(origins).toEqual([ORIGIN]);
    const page = yDocToPage(doc);
    expect(page.seo_description).toBe("Salsa and bachata classes in a fictional town.");
    expect(page.business_phone).toBe("+34 600 000 000");
    const sections = page.sections as Record<string, unknown>[];
    expect(sections[0]?.description).toBe("<p>Line one</p><p>Line two</p>");
    expect((sections[1]?.content as Record<string, unknown>).seo_description).toBe("Weekly classes.");
    const images = (sections[3]?.content as { enhancedGalleryImages: Record<string, unknown>[] }).enhancedGalleryImages;
    expect(images[0]?.altText).toBe("Couple dancing");
  });

  it("refuses unlisted targets (admin-only, links, code sections, unknown sections)", () => {
    const doc = pageToYDoc(fixture());
    const results = applyDraftEdits(doc, [
      { target: "page.app_mode", value: "true" },
      { target: "section:s-about.content.linkTarget", value: "https://evil.test" },
      { target: "section:s-code.content.text", value: "hi" },
      { target: "section:missing.label", value: "hi" },
      { target: "page.business_email", value: "nope" },
    ], ORIGIN);
    expect(results.map((r) => (r.ok ? "ok" : r.problem))).toEqual([
      "unknown-target", "unknown-target", "unknown-target", "unknown-target", "invalid-email",
    ]);
    expect(yDocToPage(doc).app_mode).toBe(false);
  });

  it("does not open a transaction when nothing changes", () => {
    const doc = pageToYDoc(fixture());
    let transactions = 0;
    doc.on("afterTransaction", () => { transactions += 1; });
    const [result] = applyDraftEdits(doc, [{ target: "page.seo_description", value: "Old description" }], ORIGIN);
    expect(result).toMatchObject({ ok: true, changed: false });
    expect(transactions).toBe(0);
  });

  it("restores an old value verbatim and removes a field that was empty", () => {
    const doc = pageToYDoc(fixture());
    applyDraftEdits(doc, [
      { target: "page.business_phone", value: "+34 600 000 000" },
      { target: "page.title", value: "New title" },
    ], ORIGIN);
    applyDraftEdits(doc, [
      { target: "page.business_phone", value: "" },
      { target: "page.title", value: "<p>Studio Demo</p>" },
    ], ORIGIN, "restore");
    const page = yDocToPage(doc);
    expect("business_phone" in page).toBe(false);
    expect(page.title).toBe("<p>Studio Demo</p>");
  });

  it(`handles at most ${String(MAX_DRAFT_EDITS)} edits per call`, () => {
    const doc = pageToYDoc(fixture());
    const edits = Array.from({ length: MAX_DRAFT_EDITS + 5 }, () => ({ target: "page.tagline", value: "x" }));
    expect(applyDraftEdits(doc, edits, ORIGIN)).toHaveLength(MAX_DRAFT_EDITS);
  });

  it("refuses a second edit of the same field in one batch, so Undo has one value to put back", () => {
    const doc = pageToYDoc(fixture());
    const results = applyDraftEdits(doc, [
      { target: "page.seo_description", value: "First" },
      { target: "page.seo_description", value: "Second" },
    ], ORIGIN);
    expect(results[0]).toMatchObject({ ok: true, before: "Old description", after: "First" });
    expect(results[1]).toEqual({ target: "page.seo_description", ok: false, problem: "duplicate-target" });
    expect(yDocToPage(doc).seo_description).toBe("First");
  });

  it("writes a survey intro as plain text, not <p> markup", () => {
    const doc = pageToYDoc(fixture());
    applyDraftEdits(doc, [{ target: "section:s-survey.content.intro", value: "Line one\nLine two" }], ORIGIN);
    const survey = (yDocToPage(doc).sections as { id: string; content: Record<string, unknown> }[]).find((x) => x.id === "s-survey");
    expect(survey?.content.intro).toBe("Line one Line two");
  });

  it("restores only while the field still holds the expected value (Undo never overwrites newer text)", () => {
    const doc = pageToYDoc(fixture());
    const [result] = applyDraftEdits(doc, [{ target: "page.seo_description", value: "Older", expected: "Claude's text" }], ORIGIN, "restore");
    expect(result).toEqual({ target: "page.seo_description", ok: false, problem: "changed-since" });
    expect(yDocToPage(doc).seo_description).toBe("Old description");
  });

  it("restores an empty section heading as an empty string, not a missing label", () => {
    const doc = pageToYDoc(fixture());
    applyDraftEdits(doc, [{ target: "section:s-about.label", value: "", expected: "About" }], ORIGIN, "restore");
    const about = (yDocToPage(doc).sections as { id: string; label?: unknown }[]).find((x) => x.id === "s-about");
    expect(about?.label).toBe("");
  });
});
