/**
 * @file server/shared/draft-fields.ts
 * @description The fields Claude may change in a page's draft through the connector
 * (`edit_draft`), and the one function that writes those changes into the page's live
 * collaboration document (Y.Doc). Shared by the collaboration server (it applies an edit
 * that the connector sends) and the editor (the "Claude changed this" list undoes an edit
 * by writing the old value back with the same function).
 *
 * The list is an allow-list built from the page itself (`listDraftFields`): a target that
 * is not listed cannot be written. Admin-only fields, links, images, colours, layout, embed
 * code and scripts are never listed.
 *
 * Most of the list is what only search engines, AI assistants and screen readers read: titles
 * in Google, descriptions, search phrases, image and video descriptions. The rest is text that
 * visitors see on the page. {@link changesWhatVisitorsSee} tells them apart: SEO work must
 * never change how the website looks or reads (owner decision 2026-12-10), so the connector
 * writes visible text only when the person asked for exactly that.
 *
 * A value is plain text: tags are dropped, whitespace is tidied, and a multi-paragraph
 * value for a rich-text field becomes escaped `<p>` paragraphs. Nothing is truncated: a
 * value over the field's limit is refused with the limit, so Claude can shorten it.
 *
 * Browser-safe and DOM-free (allow-listed in `EDITOR_SHARED_MODULES`); not shipped in
 * exported sites.
 */
import * as Y from "yjs";
import { META_KEY, setStructuredMapValue, yDocToPage, yValueToJson, type PageLike } from "./page-ydoc.js";
import { escapeHtml } from "./html-escape.js";
import { normalizeWebsiteUrl } from "./website-url.js";
import { isRecord } from "./record.js";

/** Most edits Claude may send in one call. */
export const MAX_DRAFT_EDITS = 40;

/** How the fields are grouped in a brief. */
export type DraftFieldGroup = "titles" | "search" | "business" | "alt" | "text";

/**
 * How a value is checked and stored:
 * - `line`: one line of plain text.
 * - `rich`: plain text; several paragraphs become escaped `<p>` paragraphs.
 * - `email`, `phone`, `url`: one line, checked for that shape (`url` is made absolute).
 */
export type DraftFieldKind = "line" | "rich" | "email" | "phone" | "url";

export interface DraftField {
  /** Stable address, e.g. `page.seo_description` or `section:<id>.description`. */
  target: string;
  group: DraftFieldGroup;
  kind: DraftFieldKind;
  /** Longest accepted value, in characters. */
  max: number;
  /** What the field is, in plain words (shown to Claude and in the editor). */
  what: string;
  /** Current value as stored ("" when empty or unset). */
  value: string;
  /** The section this field belongs to (section targets only). */
  section?: { id: string; label: string; type: string; pageSlug?: string };
}

interface FieldSpec {
  group: DraftFieldGroup;
  kind: DraftFieldKind;
  max: number;
  what: string;
}

/**
 * Page-level fields. Limits match the editor's Apply targets
 * (src/lib/editor/seo/visibility-apply.ts) and the search setup limits.
 */
export const DRAFT_PAGE_FIELDS = {
  home_seo_title: { group: "titles", kind: "line", max: 70, what: "Home page title in Google and in the browser tab (its <title>). Visitors do not see it on the page. Empty: the headline is used" },
  title: { group: "text", kind: "line", max: 70, what: "Home page headline (the H1)" },
  tagline: { group: "text", kind: "rich", max: 300, what: "The line under the home page headline" },
  seo_description: { group: "titles", kind: "line", max: 160, what: "Home page meta description: the snippet under the link in search results" },
  og_title: { group: "titles", kind: "line", max: 90, what: "Title shown when the home page is shared on social media or in a chat" },
  og_description: { group: "titles", kind: "line", max: 200, what: "Description shown when the home page is shared" },
  seo_title: { group: "search", kind: "line", max: 60, what: 'Site name: the suffix of every sub-page title ("Page | Site name") and the name in structured data. Not the home page <title>' },
  focus_keyword: { group: "search", kind: "line", max: 80, what: "The main search phrase the site wants to be found for (without the business name)" },
  seo_keywords: { group: "search", kind: "line", max: 300, what: "Other search phrases, comma-separated (without the business name)" },
  business_description: { group: "business", kind: "line", max: 300, what: "Business description, shown in the footer and in structured data" },
  business_email: { group: "business", kind: "email", max: 254, what: "Contact email" },
  business_phone: { group: "business", kind: "phone", max: 40, what: "Contact phone, with the country code" },
  business_address: { group: "business", kind: "line", max: 200, what: "Street and number" },
  business_postal_code: { group: "business", kind: "line", max: 20, what: "Postcode" },
  business_locality: { group: "business", kind: "line", max: 100, what: "Town or city" },
  business_region: { group: "business", kind: "line", max: 100, what: "Region or province" },
  business_country: { group: "business", kind: "line", max: 100, what: "Country" },
  business_website: { group: "business", kind: "url", max: 300, what: "Website address (made absolute: https://…)" },
  location_text: { group: "business", kind: "line", max: 150, what: "Venue or place shown in the home page header" },
  hero_video_description: { group: "alt", kind: "line", max: 300, what: "What the home page header video shows, for screen readers and AI assistants" },
  hero_image_alt: { group: "alt", kind: "line", max: 200, what: "Alt text of the home page header image" },
  logo_alt: { group: "alt", kind: "line", max: 200, what: "Alt text of the logo" },
  og_image_alt: { group: "alt", kind: "line", max: 200, what: "Alt text of the share image" },
} as const satisfies Record<string, FieldSpec>;

/**
 * Page fields that never appear on the page: in the head, in structured data, or read out by a
 * screen reader. Every other page field is text that visitors see.
 */
const UNSEEN_PAGE_FIELDS: ReadonlySet<string> = new Set<keyof typeof DRAFT_PAGE_FIELDS>([
  "home_seo_title", "seo_description", "og_title", "og_description", "seo_title", "focus_keyword", "seo_keywords",
  "business_postal_code", "business_locality", "business_region", "business_country",
  "hero_video_description", "hero_image_alt", "logo_alt", "og_image_alt",
]);

/** The description of one image of the header's carousel (`page.hero_slides`). */
const SLIDE_TARGET = /^page\.hero_slides\.([\w-]+)\.alt$/;

const SECTION_FIELDS = {
  label: { group: "text", kind: "line", max: 120, what: "Section heading" },
  description: { group: "text", kind: "rich", max: 2000, what: "Section subtitle: text under the heading (use it to add readable text to a section)" },
  seo_title: { group: "titles", kind: "line", max: 70, what: "This sub-page's title in Google, whole (nothing is added to it). Empty: its heading plus the site name" },
  seo_description: { group: "titles", kind: "line", max: 160, what: "This sub-page's meta description in search results" },
} as const satisfies Record<string, FieldSpec>;

/**
 * Text fields inside a section's content that hold words people read. Stored as plain
 * text unless the section's editor writes HTML there (see {@link RICH_CONTENT_KEYS}).
 */
const CONTENT_TEXT_KEYS: Record<string, FieldSpec> = {
  text: { group: "text", kind: "line", max: 5000, what: "Section text" },
  intro: { group: "text", kind: "line", max: 2000, what: "Section introduction" },
  caption: { group: "text", kind: "line", max: 500, what: "Caption" },
  page_subtitle: { group: "text", kind: "line", max: 300, what: "Subtitle under the sub-page's title" },
};

/**
 * `type:key` pairs whose section editor is a rich-text editor (AboutEditor, ImageSectionEditor),
 * so the renderer expects HTML. Elsewhere (a survey intro, a store text, a video caption)
 * `<p>` would show literally. A value that already holds HTML stays rich too.
 */
const RICH_CONTENT_KEYS = new Set(["about:text", "image:caption"]);

const HTML_TAG = /<\/?(?:p|br|strong|em|b|i|u|ul|ol|li|a|h[1-6]|span|div)\b[^>]*>/i;

/** The spec of a content text field: rich (HTML paragraphs) or plain, per section type and value. */
function contentTextSpec(type: string, key: string, value: string, spec: FieldSpec): FieldSpec {
  const rich = RICH_CONTENT_KEYS.has(`${type}:${key}`) || HTML_TAG.test(value);
  return rich ? { ...spec, kind: "rich" } : spec;
}

const ALT_SPEC: FieldSpec = { group: "alt", kind: "line", max: 200, what: "Image alt text" };
const VIDEO_SPEC: FieldSpec = { group: "alt", kind: "line", max: 300, what: "What this video shows, for screen readers and AI assistants" };

/** A content key that holds an image's alt text. */
function isAltKey(key: string): boolean {
  return key === "alt" || key === "altText" || /_alt$/.test(key);
}

/**
 * True when a change to this target shows on the page: a headline, a heading, a paragraph, contact
 * details in the footer. Unknown targets count as visible, so a new field is closed to SEO work
 * until it is listed here as unseen.
 */
export function changesWhatVisitorsSee(target: string): boolean {
  if (SLIDE_TARGET.test(target)) return false;
  if (target.startsWith("page.")) return !UNSEEN_PAGE_FIELDS.has(target.slice("page.".length));
  const path = /^section:[\w-]+\.(.+)$/.exec(target)?.[1] ?? "";
  if (path === "seo_title" || path === "seo_description" || path === "content.videoDescription") return false;
  return !(path.startsWith("content.") && isAltKey(path.slice(path.lastIndexOf(".") + 1)));
}

/** Section types whose content is code or a third-party widget: never edited. */
const CODE_SECTION_TYPES = new Set(["html_block", "script", "shortcode"]);

/** Ids that are safe inside a target string. */
const SAFE_ID = /^[\w-]{1,100}$/;

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** A sub-page node: its own route, so it has its own meta description. */
function isPageNode(section: Record<string, unknown>): boolean {
  return section.navigation_mode === "page"
    || (section.navigation_mode === "hidden" && section.hidden_location === "page");
}

function field(target: string, spec: FieldSpec, value: unknown, section?: DraftField["section"]): DraftField {
  return { target, group: spec.group, kind: spec.kind, max: spec.max, what: spec.what, value: str(value), ...(section ? { section } : {}) };
}

/** The header carousel's images that can be addressed. */
function slidesOf(value: unknown): (Record<string, unknown> & { id: string })[] {
  return Array.isArray(value)
    ? value.filter((slide): slide is Record<string, unknown> & { id: string } =>
      isRecord(slide) && typeof slide.id === "string" && SAFE_ID.test(slide.id) && str(slide.image) !== "")
    : [];
}

/** Largest draft-edit request body, shared by the connector and the collaboration server. */
export const MAX_DRAFT_EDITS_BODY_BYTES = 128 * 1024;

/** Every field Claude may change on this page, with its current value. */
export function listDraftFields(page: PageLike): DraftField[] {
  const fields: DraftField[] = [];
  for (const [key, spec] of Object.entries(DRAFT_PAGE_FIELDS)) {
    if (key === "hero_video_description" && !str(page.hero_video)) continue;
    fields.push(field(`page.${key}`, spec, page[key]));
  }
  for (const slide of slidesOf(page.hero_slides)) {
    fields.push(field(`page.hero_slides.${slide.id}.alt`, { ...ALT_SPEC, what: "Alt text of an image of the home page header's carousel" }, slide.alt));
  }
  const sections = Array.isArray(page.sections) ? page.sections : [];
  for (const raw of sections) {
    if (!isRecord(raw) || raw.__quarantined) continue;
    const id = str(raw.id);
    const type = str(raw.type);
    if (!SAFE_ID.test(id) || CODE_SECTION_TYPES.has(type)) continue;
    const pageSlug = str(raw.page_slug) || undefined;
    const section = { id, label: str(raw.label), type, ...(pageSlug ? { pageSlug } : {}) };
    const prefix = `section:${id}`;
    fields.push(field(`${prefix}.label`, SECTION_FIELDS.label, raw.label, section));
    fields.push(field(`${prefix}.description`, SECTION_FIELDS.description, raw.description, section));
    const content = isRecord(raw.content) ? raw.content : undefined;
    if (isPageNode(raw) && content?.advanced_seo !== false) {
      fields.push(field(`${prefix}.seo_title`, SECTION_FIELDS.seo_title, content?.seo_title, section));
      fields.push(field(`${prefix}.seo_description`, SECTION_FIELDS.seo_description, content?.seo_description, section));
    }
    if (!content) continue;
    // An image section with a picture but no alt text yet: offer its alt field anyway.
    if (type === "image" && str(content.image) && !Object.hasOwn(content, "altText")) {
      fields.push(field(`${prefix}.content.altText`, ALT_SPEC, "", section));
    }
    if (type === "video" && str(content.videoUrl)) {
      fields.push(field(`${prefix}.content.videoDescription`, VIDEO_SPEC, content.videoDescription, section));
    }
    for (const [key, value] of Object.entries(content)) {
      if (!SAFE_ID.test(key)) continue;
      const textSpec = Object.hasOwn(CONTENT_TEXT_KEYS, key) ? CONTENT_TEXT_KEYS[key] : undefined;
      if (textSpec && typeof value === "string") {
        fields.push(field(`${prefix}.content.${key}`, contentTextSpec(type, key, value, textSpec), value, section));
      } else if (isAltKey(key) && typeof value === "string") {
        fields.push(field(`${prefix}.content.${key}`, ALT_SPEC, value, section));
      } else if (Array.isArray(value)) {
        for (const item of value) {
          if (!isRecord(item) || typeof item.id !== "string" || !SAFE_ID.test(item.id)) continue;
          const isImage = typeof item.url === "string" || typeof item.image === "string" || typeof item.src === "string";
          const altKey = Object.keys(item).find(isAltKey) ?? (isImage ? "altText" : undefined);
          if (!altKey) continue;
          fields.push(field(`${prefix}.content.${key}.${item.id}.${altKey}`, ALT_SPEC, item[altKey], section));
        }
      }
    }
  }
  return fields;
}

export type DraftEditProblem =
  | "unknown-target"
  | "missing-value"
  | "too-long"
  | "invalid-email"
  | "invalid-phone"
  | "invalid-url"
  | "duplicate-target"
  | "changed-since"
  | "not-found";

export interface DraftEditInput {
  target: string;
  value: string;
  /**
   * Restore only: the value the field must still hold (what Claude wrote). Checked against the
   * live document right before the write, so an Undo never overwrites a co-editor's newer text.
   */
  expected?: string;
}

export type DraftEditResult =
  | { target: string; ok: true; before: string; after: string; changed: boolean }
  | { target: string; ok: false; problem: DraftEditProblem; max?: number };

/** Turn proposed text into the stored value for a field, or say why it is refused. */
export function checkDraftValue(
  spec: Pick<DraftField, "kind" | "max">,
  input: string,
): { value: string } | { problem: DraftEditProblem; max?: number } {
  // Tags never reach a field: drop angle brackets after stripping tags. Control
  // characters (NUL…) go too: Postgres text refuses NUL, so the draft rows would go stale.
  const text = input
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/<[^>]*>/g, " ")
    .replace(/[<>]/g, "");
  if (spec.kind === "rich") {
    const paragraphs = text
      .split(/\n\s*\n|\r\n\s*\r\n|\n/)
      .map((p) => p.replace(/\s+/g, " ").trim())
      .filter(Boolean);
    if (paragraphs.length === 0) return { problem: "missing-value" };
    const visible = paragraphs.join(" ");
    if (Array.from(visible).length > spec.max) return { problem: "too-long", max: spec.max };
    return { value: paragraphs.length === 1 ? visible : paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("") };
  }
  const line = text.replace(/\s+/g, " ").trim();
  if (!line) return { problem: "missing-value" };
  if (Array.from(line).length > spec.max) return { problem: "too-long", max: spec.max };
  if (spec.kind === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(line)) return { problem: "invalid-email" };
  if (spec.kind === "phone" && !/^\+?[\d\s().-]{6,}$/.test(line)) return { problem: "invalid-phone" };
  if (spec.kind === "url") {
    const url = normalizeWebsiteUrl(line);
    return url ? { value: url } : { problem: "invalid-url" };
  }
  return { value: line };
}

/** The section Y.Map with this id, if any. */
function sectionMap(doc: Y.Doc, id: string): Y.Map<unknown> | undefined {
  return doc.getArray<Y.Map<unknown>>("sections").toArray().find((sy) => sy.get("id") === id);
}

/** Where a target's text lives in the document. An empty text removes the field. */
interface Place {
  read: () => string;
  write: (value: string) => void;
}

/** The Y.Map and key a target writes to, or null when the place no longer exists. */
function locateKey(doc: Y.Doc, target: string): { map: Y.Map<unknown>; key: string } | null {
  if (target.startsWith("page.")) return { map: doc.getMap(META_KEY), key: target.slice("page.".length) };
  const match = /^section:([\w-]+)\.(.+)$/.exec(target);
  if (!match) return null;
  const [, id = "", path = ""] = match;
  const sy = sectionMap(doc, id);
  if (!sy) return null;
  if (path === "label" || path === "description") return { map: sy, key: path };
  const content = sy.get("content");
  if (!(content instanceof Y.Map)) return null;
  if (path === "seo_title" || path === "seo_description") return { map: content, key: path };
  const parts = path.split(".");
  if (parts[0] !== "content") return null;
  if (parts.length === 2 && parts[1]) return { map: content, key: parts[1] };
  if (parts.length === 4 && parts[1] && parts[2] && parts[3]) {
    const list: unknown = content.get(parts[1]);
    if (!(list instanceof Y.Array)) return null;
    const entries = (list as Y.Array<unknown>).toArray();
    const item = entries.find((entry): entry is Y.Map<unknown> => entry instanceof Y.Map && entry.get("id") === parts[2]);
    return item ? { map: item, key: parts[3] } : null;
  }
  return null;
}

/**
 * The place a target writes to, or null when it no longer exists. Targets are only resolved
 * after `listDraftFields` listed them, so the shapes are known.
 */
function locate(doc: Y.Doc, target: string): Place | null {
  const slideId = SLIDE_TARGET.exec(target)?.[1];
  if (slideId !== undefined) {
    // Written through the editor's own list writer, which changes only this image's text in the
    // shared list: a co-editor adding or moving images at the same moment keeps their work.
    const meta = doc.getMap<unknown>(META_KEY);
    const list = (): unknown[] => {
      const slides = yValueToJson(meta.get("hero_slides"));
      return Array.isArray(slides) ? slides : [];
    };
    const isIt = (slide: unknown): slide is Record<string, unknown> => isRecord(slide) && slide.id === slideId;
    if (!list().some(isIt)) return null;
    return {
      read: () => str(list().find(isIt)?.alt),
      write: (value) => {
        setStructuredMapValue(meta, "hero_slides", list().map((slide) => {
          if (!isIt(slide)) return slide;
          if (value !== "") return { ...slide, alt: value };
          return Object.fromEntries(Object.entries(slide).filter(([field]) => field !== "alt"));
        }));
      },
    };
  }
  const place = locateKey(doc, target);
  if (!place) return null;
  const { map, key } = place;
  return {
    read: () => str(yValueToJson(map.get(key))),
    write: (value) => {
      // A section heading stays a string (code reads `label` as text); other empty values
      // remove the field, as it was before Claude wrote it.
      if (value === "" && key !== "label") map.delete(key);
      else map.set(key, value);
    },
  };
}

/**
 * Write edits into the page's Y.Doc in ONE transaction with `origin`, and report each one.
 *
 * `mode: "propose"` (the connector): every value goes through {@link checkDraftValue}.
 * `mode: "restore"` (the editor's Undo): the old value is written back verbatim, and an
 * empty old value removes the field again. Either way only listed targets are written.
 */
export function applyDraftEdits(
  doc: Y.Doc,
  edits: readonly DraftEditInput[],
  origin: unknown,
  mode: "propose" | "restore" = "propose",
): DraftEditResult[] {
  const allowed = new Map(listDraftFields(yDocToPage(doc)).map((f) => [f.target, f]));
  const results: DraftEditResult[] = [];
  const writes: { place: Place; value: string }[] = [];
  const seen = new Set<string>();
  for (const edit of edits.slice(0, MAX_DRAFT_EDITS)) {
    // One change per field per batch, so Undo can put back the value from before it.
    if (seen.has(edit.target)) {
      results.push({ target: edit.target, ok: false, problem: "duplicate-target" });
      continue;
    }
    seen.add(edit.target);
    const spec = allowed.get(edit.target);
    if (!spec) {
      results.push({ target: edit.target, ok: false, problem: "unknown-target" });
      continue;
    }
    let value: string;
    if (mode === "restore") {
      value = edit.value;
    } else {
      const checked = checkDraftValue(spec, edit.value);
      if ("problem" in checked) {
        results.push({ target: edit.target, ok: false, ...checked });
        continue;
      }
      value = checked.value;
    }
    const place = locate(doc, edit.target);
    if (!place) {
      results.push({ target: edit.target, ok: false, problem: "not-found" });
      continue;
    }
    const before = place.read();
    if (mode === "restore" && edit.expected !== undefined && before !== edit.expected) {
      results.push({ target: edit.target, ok: false, problem: "changed-since" });
      continue;
    }
    writes.push({ place, value });
    results.push({ target: edit.target, ok: true, before, after: value, changed: before !== value });
  }
  const changing = writes.filter(({ place, value }) => place.read() !== value);
  if (changing.length > 0) {
    doc.transact(() => {
      for (const { place, value } of changing) place.write(value);
    }, origin);
  }
  return results;
}
