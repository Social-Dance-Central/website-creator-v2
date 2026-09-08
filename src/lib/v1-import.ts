/**
 * Conversion of v1 page exports into v2-shaped raw section objects.
 *
 * A v1 export is a flat list of sections where a single section can pack
 * several concerns: a `button` carries an embedded registration form;
 * `image` / `about` sections carry rich `text`, FAQ `items`, and leftover
 * `highlights`. v2 has dedicated section types, so we split such sections
 * into multiple v2 sections.
 *
 * Page structure (sub-pages) is expressed the same way in both versions:
 * a section with `navigation_mode:"page"` + `page_slug` is a "page anchor",
 * and child sections reference it via `hidden_parent_id`. v1 uses *numeric*
 * ids; we stringify them and let `remapReferences` (section-transfer.ts)
 * assign final UUIDs and rewrite the references — so split-off sections only
 * have to point at the original (stringified) parent id.
 *
 * Pure functions — no side effects, no id generation here.
 */

/** Loosely-typed raw section (pre-validation). Values come straight from JSON. */
export type RawSection = Record<string, unknown>;

function isNumericId(s: unknown): boolean {
  return s !== null && typeof s === "object" && typeof (s as RawSection).id === "number";
}

/**
 * Detect a v1 export: either it carries the top-level `exportVersion` marker,
 * or one of its sections has a numeric `id` (v1 used `Date.now()` numbers).
 */
export function isV1Export(parsed: unknown): boolean {
  if (Array.isArray(parsed)) {
    return parsed.some(isNumericId);
  }
  if (parsed !== null && typeof parsed === "object") {
    const obj = parsed as RawSection;
    if ("exportVersion" in obj) return true;
    if (Array.isArray(obj.sections)) return obj.sections.some(isNumericId);
  }
  return false;
}

function extractRawSections(parsed: unknown): RawSection[] {
  let list: unknown[] = [];
  if (Array.isArray(parsed)) {
    list = parsed;
  } else if (
    parsed !== null &&
    typeof parsed === "object" &&
    Array.isArray((parsed as RawSection).sections)
  ) {
    list = (parsed as RawSection).sections as unknown[];
  }
  return list.filter(
    (s): s is RawSection => s !== null && typeof s === "object",
  );
}

// ── small helpers ───────────────────────────────────────────────────────────

function str(v: unknown): string | undefined {
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  return undefined; // never stringify objects to "[object Object]"
}

/** True when an HTML string has no visible text (after stripping tags/&nbsp;). */
function isBlankHtml(html: unknown): boolean {
  if (typeof html !== "string") return true;
  const text = html
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, "");
  return text.length === 0;
}

function nonEmptyArray(v: unknown): v is unknown[] {
  return Array.isArray(v) && v.length > 0;
}

function pick(obj: RawSection, keys: readonly string[]): RawSection {
  const out: RawSection = {};
  for (const k of keys) {
    if (obj[k] !== undefined) out[k] = obj[k];
  }
  return out;
}

function clean(obj: RawSection): RawSection {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

// Root styling fields copied verbatim onto the primary section.
const STYLE_FIELDS = [
  "label",
  "layout",
  "show",
  "description",
  "background_type",
  "background_color",
  "background_image",
  "background_video",
  "gradient_start",
  "gradient_end",
  "overlay_opacity",
  "title_alignment",
  "title_color",
  "subtitle_color",
  "card_style",
  "divider_type",
  "divider_color",
  "divider_intensity",
] as const;

// Content-key allowlists per target v2 type.
const BUTTON_KEYS = [
  "buttonLabel",
  "buttonType",
  "buttonTarget",
  "buttonAlignment",
  "buttonStyle",
  "buttonSubtitle",
  "title",
] as const;
const FORM_KEYS = [
  "formTitle",
  "formDescription",
  "fields",
  "submitLabel",
  "successMessage",
  "notificationEmail",
  "emailSubject",
  "spamProtection",
  "title",
] as const;
const IMAGE_KEYS = ["image", "caption", "altText", "title"] as const;
const ABOUT_KEYS = ["text", "title"] as const;
const INFO_KEYS = ["items", "title"] as const;
const HIGHLIGHTS_KEYS = [
  "highlights",
  "highlightsDisplayMode",
  "highlightsAlignment",
  "title",
] as const;
const GALLERY_KEYS = ["images", "title"] as const;

/** Copy styling + navigation context from a source section (ids stringified). */
function baseFrom(src: RawSection): RawSection {
  return clean({
    ...pick(src, STYLE_FIELDS),
    navigation_mode: src.navigation_mode,
    page_slug: src.page_slug,
    parent_section_id: str(src.parent_section_id),
    hidden_location: src.hidden_location,
    hidden_parent_id: str(src.hidden_parent_id),
  });
}

/**
 * Navigation placement for a split-off ("extra") section so it renders in the
 * same place as its source: as a child of the same sub-page when the source is
 * a page anchor or a sub-page child, otherwise hidden on the main page.
 */
function extraPlacement(src: RawSection): RawSection {
  const nav = src.navigation_mode;
  if (nav === "page") {
    return {
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: str(src.id),
    };
  }
  if (nav === "hidden" && src.hidden_location === "parent") {
    return {
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: str(src.hidden_parent_id),
    };
  }
  return { navigation_mode: "hidden", hidden_location: "main" };
}

/** Build a split-off section that inherits light styling but not the heading. */
function makeExtra(
  src: RawSection,
  suffix: string,
  type: string,
  content: RawSection,
): RawSection {
  return clean({
    ...extraPlacement(src),
    id: `${str(src.id) ?? ""}__${suffix}`,
    type,
    label: "",
    show: true,
    layout: src.layout ?? "card",
    title_alignment: src.title_alignment,
    card_style: src.card_style,
    content,
  });
}

/**
 * Convert one v1 section into one or more v2-shaped sections.
 * The first element is always the "primary" (keeps the source id + nav role).
 */
function convertSection(src: RawSection): RawSection[] {
  const type = str(src.type) ?? "";
  const content: RawSection =
    src.content !== null && typeof src.content === "object"
      ? (src.content as RawSection)
      : {};

  const primary = (primaryType: string, keys: readonly string[]): RawSection =>
    clean({
      ...baseFrom(src),
      id: str(src.id),
      type: primaryType,
      content: pick(content, keys),
    });

  const out: RawSection[] = [];

  switch (type) {
    case "button": {
      out.push(primary("button", BUTTON_KEYS));
      if (nonEmptyArray(content.fields)) {
        out.push(makeExtra(src, "form", "form", pick(content, FORM_KEYS)));
      }
      break;
    }
    case "image": {
      out.push(primary("image", IMAGE_KEYS));
      if (!isBlankHtml(content.text)) {
        out.push(makeExtra(src, "about", "about", pick(content, ABOUT_KEYS)));
      }
      if (nonEmptyArray(content.items)) {
        out.push(makeExtra(src, "info", "info", pick(content, INFO_KEYS)));
      }
      break;
    }
    case "about": {
      out.push(primary("about", ABOUT_KEYS));
      if (typeof content.image === "string" && content.image.length > 0) {
        out.push(makeExtra(src, "image", "image", pick(content, IMAGE_KEYS)));
      }
      if (nonEmptyArray(content.items)) {
        out.push(makeExtra(src, "info", "info", pick(content, INFO_KEYS)));
      }
      break;
    }
    case "info": {
      out.push(primary("info", INFO_KEYS));
      if (!isBlankHtml(content.text)) {
        out.push(makeExtra(src, "about", "about", pick(content, ABOUT_KEYS)));
      }
      break;
    }
    case "form": {
      out.push(primary("form", FORM_KEYS));
      break;
    }
    case "highlights": {
      out.push(primary("highlights", HIGHLIGHTS_KEYS));
      break;
    }
    case "gallery": {
      // Legacy "gallery" is retired — import v1 galleries as "enhanced_gallery".
      // The enhanced gallery renderer reads the legacy `images` key as a fallback,
      // so the copied content round-trips without a key rename.
      out.push(primary("enhanced_gallery", GALLERY_KEYS));
      break;
    }
    default: {
      // Unknown / already-1:1 type — keep content as-is.
      out.push(
        clean({ ...baseFrom(src), id: str(src.id), type: src.type, content }),
      );
    }
  }

  return out;
}

/**
 * Convert a parsed v1 export into a flat array of v2-shaped raw sections.
 * Ids are still the original (stringified) / synthetic ids — callers run
 * `remapReferences` to assign UUIDs and rewrite references.
 */
export function convertV1Export(parsed: unknown): RawSection[] {
  return extractRawSections(parsed).flatMap(convertSection);
}
