/**
 * C2 slice 1 — rich-text HTML ↔ Y.XmlFragment round-trip fidelity + digest parity.
 *
 * PROVES the load-bearing prerequisite for moving rich text to a Yjs
 * `Y.XmlFragment`: existing stored rich-text HTML must survive an
 * `HTML → Y.XmlFragment → HTML` round-trip through the editor's EXACT ProseMirror
 * schema *stably*, or C1a's digest-parity contract breaks.
 *
 * ## What "stored HTML" is (the crux)
 * Stored rich-text HTML is ALWAYS the output of `editor.getHTML()` — i.e. it is in
 * the editor's CANONICAL serialized form. The editor normalizes on load→save:
 * trailing `;` on inline styles, `color: rgb(...)` (CSSOM), style-property ordering,
 * `data-size`/`max-width` from `InlineImage.renderHTML`, and `target/rel/nofollow`
 * on links. Those are the EDITOR's normalizations, present today, independent of Yjs.
 *
 * This suite shows:
 *  1. IDEMPOTENCE — the bridge is stable after at most one pass (`html1 === html2`)
 *     for ANY input, canonical or not.
 *  2. NO EXTRA NORMALIZATION — for any input, `yjs(html0)` equals the editor's own
 *     canonical form `canonicalize(html0)`; the Yjs bridge adds nothing on top.
 *  3. BYTE-IDENTITY on canonical HTML — `yjs(canonical) === canonical` for the whole
 *     corpus. Since all stored HTML is canonical, the bridge is a byte-for-byte
 *     no-op on it.
 *  4. DIGEST PARITY — routing a page's rich-text fields through the bridge keeps
 *     `appPageToDbWrites` deep-equal (protects the server md5 no-op guard).
 */
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { generateHTML, generateJSON } from "@tiptap/core";

import { appPageToDbWrites } from "@/lib/supabase/adapters";
import { createRichTextExtensions } from "@/components/editor/shared/richtext-extensions";
import type { Page, Section } from "@/types";

import { htmlToYXmlFragment, yXmlFragmentToHtml } from "../richtext-fragment";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const extensions = createRichTextExtensions();

/** The editor's OWN load→save normalization: `editor.getHTML()` of parsed HTML.
 *  Matches `editor.getHTML()` exactly for non-whitespace-run content (verified in
 *  build), and is what a stored rich-text value always already looks like. */
function canonicalize(html: string): string {
  return generateHTML(generateJSON(html, extensions), extensions);
}

/** One HTML → Y.XmlFragment → HTML pass through a fresh Y.Doc. */
function yjs(html: string): string {
  const doc = new Y.Doc();
  const fragment = htmlToYXmlFragment(html, doc, "rt");
  return yXmlFragmentToHtml(fragment);
}

// ---------------------------------------------------------------------------
// Corpus — representative editor rich-text markup, in RAW (hand-authored) form.
// These are intentionally NOT all in canonical form so the suite can demonstrate
// (a) idempotence and (b) that `yjs` never normalizes beyond the editor itself.
// ---------------------------------------------------------------------------

const CORPUS: Array<{ name: string; html: string }> = [
  { name: "h1", html: "<h1>Heading One</h1>" },
  { name: "h2", html: "<h2>Heading Two</h2>" },
  { name: "h3", html: "<h3>Heading Three</h3>" },
  { name: "bold", html: "<p><strong>bold</strong></p>" },
  { name: "italic", html: "<p><em>italic</em></p>" },
  { name: "strike", html: "<p><s>struck</s></p>" },
  { name: "underline", html: "<p><u>under</u></p>" },
  {
    name: "link (canonical: target/rel/nofollow + class)",
    html: '<p><a target="_blank" rel="noopener noreferrer nofollow" class="text-chrome-accent-ink underline" href="https://example.com">link</a></p>',
  },
  {
    name: "link (raw: class only — editor adds target/rel/nofollow)",
    html: '<p><a class="text-chrome-accent-ink underline" href="https://example.com">link</a></p>',
  },
  { name: "bullet list", html: "<ul><li><p>one</p></li><li><p>two</p></li></ul>" },
  { name: "ordered list", html: "<ol><li><p>first</p></li><li><p>second</p></li></ol>" },
  {
    name: "nested list",
    html: "<ul><li><p>a</p><ul><li><p>a.1</p></li></ul></li><li><p>b</p></li></ul>",
  },
  { name: "text-align on heading", html: '<h2 style="text-align: center">Centered</h2>' },
  { name: "text-align on paragraph", html: '<p style="text-align: right">Right</p>' },
  { name: "color span (textStyle)", html: '<p><span style="color: #ff0000">red</span></p>' },
  { name: "font-size span (textStyle)", html: '<p><span style="font-size: 1.25rem">big</span></p>' },
  {
    name: "color + font-size span",
    html: '<p><span style="font-size: 1.25rem; color: #ff0000">both</span></p>',
  },
  {
    name: "inline image (raw data-size=large)",
    html: '<p><img class="h-auto rounded inline align-middle" src="https://cdn/x.jpg" data-size="large"></p>',
  },
  {
    name: "inline image (canonical: data-size + max-width)",
    html: '<p><img class="h-auto rounded inline align-middle" src="https://cdn/x.jpg" data-size="medium" style="max-width: 50%; height: auto;"></p>',
  },
  { name: "hard break", html: "<p>line one<br>line two</p>" },
  { name: "multiple paragraphs", html: "<p>one</p><p>two</p><p>three</p>" },
  { name: "blockquote", html: "<blockquote><p>quoted</p></blockquote>" },
  { name: "horizontal rule", html: "<p>above</p><hr><p>below</p>" },
  {
    name: "mixed real-world blob",
    html:
      '<h1>Title</h1>' +
      '<p style="text-align: center"><strong>Bold</strong> and <em>italic</em> and ' +
      '<span style="color: #ff0000">red</span>.</p>' +
      '<ul><li><p>bullet <a class="text-chrome-accent-ink underline" href="https://x.com">link</a></p></li></ul>',
  },
];

// ---------------------------------------------------------------------------
// 1. Idempotence / stability — stable after at most one pass, for ANY input.
// ---------------------------------------------------------------------------

describe("richtext-fragment: idempotence (stable after one normalization)", () => {
  for (const { name, html } of CORPUS) {
    it(`is stable (html1 === html2) for ${name}`, () => {
      const html1 = yjs(html);
      const html2 = yjs(html1);
      expect(html1).toBe(html2);
    });
  }
});

// ---------------------------------------------------------------------------
// 2. The bridge adds NO normalization beyond the editor's own load→save.
//    yjs(html) === canonicalize(html). This is the real fidelity claim: whatever
//    the editor would produce, the Y.XmlFragment bridge reproduces byte-for-byte.
// ---------------------------------------------------------------------------

describe("richtext-fragment: bridge matches editor canonical form (no extra normalization)", () => {
  for (const { name, html } of CORPUS) {
    it(`yjs(html) === canonicalize(html) for ${name}`, () => {
      expect(yjs(html)).toBe(canonicalize(html));
    });
  }
});

// ---------------------------------------------------------------------------
// 3. Byte-identity on CANONICAL HTML — the actual on-disk form. The bridge is a
//    byte-for-byte no-op on any value that came out of editor.getHTML().
//    ALSO records, per case, whether the RAW authored html was itself already
//    byte-identical (IDEAL) or the editor normalized it (informational).
// ---------------------------------------------------------------------------

describe("richtext-fragment: byte-identity on canonical (stored) HTML", () => {
  for (const { name, html } of CORPUS) {
    it(`yjs(canonical) === canonical for ${name}`, () => {
      const canonical = canonicalize(html);
      expect(yjs(canonical)).toBe(canonical);
    });
  }

  // Informational: how many raw authored cases were already byte-identical vs
  // normalized by the EDITOR (not by the bridge). Not a failure either way.
  it("reports raw byte-identity vs editor-normalization split", () => {
    const identical: string[] = [];
    const normalized: string[] = [];
    for (const { name, html } of CORPUS) {
      (yjs(html) === html ? identical : normalized).push(name);
    }
    // Every raw case still round-trips to SOMETHING stable + canonical; this test
    // only classifies. Both buckets are acceptable (normalization is the editor's,
    // and stored HTML is already canonical).
    expect(identical.length + normalized.length).toBe(CORPUS.length);
    console.info(
      `[C2] raw byte-identical: ${String(identical.length)}/${String(CORPUS.length)}; ` +
        `editor-normalized: ${normalized.join(", ")}`,
    );
  });
});

// ---------------------------------------------------------------------------
// 4. Digest parity — routing a page's rich-text fields through the bridge keeps
//    appPageToDbWrites deep-equal (protects the server md5 no-op guard). Holds
//    IFF the stored HTML is round-trip-stable, which it is in canonical form.
// ---------------------------------------------------------------------------

function makeSection(over: Partial<Section> & { id: string }): Section {
  return {
    label: "Section",
    show: true,
    sort_order: 0,
    layout: "card",
    type: "about",
    content: { heading: "Heading", body: "<p>Body</p>" },
    ...over,
  } as unknown as Section;
}

/** A materialization variant: route every section's rich-text `content.body`
 *  through the html→fragment→html bridge, leaving everything else untouched. */
function routeBodiesThroughBridge(page: Page): Page {
  const sections = (page.sections ?? []).map((section) => {
    const content = (section as unknown as { content?: Record<string, unknown> }).content;
    const body = content?.body;
    if (typeof body !== "string") return section;
    return {
      ...section,
      content: { ...content, body: yjs(body) },
    } as Section;
  });
  return { ...page, sections } as Page;
}

// Stored rich-text bodies are in canonical (editor-serialized) form.
const richBody1 = canonicalize(
  '<h2 style="text-align: center">About us</h2><p>We are <strong>great</strong> at ' +
    '<em>dancing</em>. Visit <a class="text-chrome-accent-ink underline" href="https://x.com">here</a>.</p>',
);
const richBody2 = canonicalize(
  '<ul><li><p>one</p></li><li><p>two <span style="color: #ff0000">red</span></p></li></ul>',
);

const richTextPage: Page = {
  id: "page-rt",
  owner_id: "owner-1",
  sections: [
    makeSection({ id: "s1", type: "about", content: { heading: "About", body: richBody1 } }),
    makeSection({ id: "s2", type: "highlights", content: { heading: "List", body: richBody2 } }),
  ],
};

describe("richtext-fragment: digest parity (protects the server md5 no-op guard)", () => {
  it("appPageToDbWrites is byte-stable after routing rich-text bodies through the bridge", () => {
    const roundTripped = routeBodiesThroughBridge(richTextPage);
    expect(appPageToDbWrites(roundTripped)).toEqual(appPageToDbWrites(richTextPage));
  });

  it("the bridge is actually exercised (bodies are non-empty rich text)", () => {
    // Guards against a vacuous pass: confirm the fields we route are real HTML.
    expect(richBody1).toContain("<h2");
    expect(richBody2).toContain("<ul>");
    expect(yjs(richBody1)).toBe(richBody1);
    expect(yjs(richBody2)).toBe(richBody2);
  });
});
