/**
 * Isomorphic, dependency-free normalization applied before a Page enters either
 * editor store or the first persisted collaboration Y.Doc.
 */
import { isRecord } from "./record.js";
import { SECTION_LAYOUT_VALUES } from "./section-enums.js";
import { SESSION_REFERENCE_KEYS, scheduleItemIds } from "./session-reminders.js";

export type NormalizedPageLike = Record<string, unknown>;
type NormalizedSectionLike = Record<string, unknown>;

const ITEM_ARRAY_KEYS = new Set([
  "highlights",
  "items",
  "attributes",
  "links",
  "testimonials",
  "tiers",
  "files",
  "enhancedGalleryImages",
  "carouselImages",
  "customDetails",
  "fields",
  // Schedule section (festival app)
  "days",
  "rooms",
  "categories",
  "levels",
  "sessions",
  "teams",
  "artists",
  // Session list section entries
  "entries",
  // Weekly classes section
  "classes",
]);
/**
 * Lists whose items the published app already identifies by POSITION when they have no
 * id (`scheduleItemIds`: `session-3`, `day-0`, …): visitors' bookmarks and the export's
 * reminder keys are built from those ids, and sessions point at days/rooms/… by them. An
 * id-less item in one of these lists gets that same positional id, never a random one,
 * so the first editor load and publish keep every id already in use.
 */
const POSITIONAL_ID_PREFIXES: Readonly<Record<string, string>> = {
  days: "day",
  rooms: "room",
  categories: "category",
  levels: "level",
  sessions: "session",
  teams: "team",
  artists: "artist",
  entries: "item",
};
const PAGE_ITEM_ARRAY_KEYS = new Set(["social_links", "footer_links", "business_opening_hours"]);
const SECTION_LAYOUTS = new Set<string>(SECTION_LAYOUT_VALUES);
const OPTIONAL_ENUMS: ReadonlyArray<readonly [string, ReadonlySet<unknown>]> = [
  ["card_style", new Set(["default", "borderless"])],
  ["card_span", new Set([1, 2])],
  ["title_alignment", new Set(["left", "center", "right"])],
  ["title_heading_level", new Set(["h1", "h2", "h3"])],
  ["background_type", new Set(["default", "solid", "gradient", "image", "video"])],
  ["card_background_type", new Set(["default", "transparent", "solid", "gradient", "image", "video"])],
  ["navigation_mode", new Set(["menu", "submenu", "page", "hidden", "external"])],
  ["hidden_location", new Set(["main", "page", "parent"])],
  ["divider_intensity", new Set(["subtle", "normal", "strong"])],
  ["spacing_to_next", new Set(["minimal", "default", "large"])],
  ["full_width_inset", new Set(["none", "small", "large"])],
];
const OPTIONAL_STRING_KEYS = [
  "description", "title_color", "subtitle_color", "background_color", "gradient_start",
  "gradient_end", "background_image", "background_image_mobile", "background_video",
  "card_background_color", "card_gradient_start", "card_gradient_end", "card_background_image",
  "card_background_video", "parent_section_id", "page_slug", "hidden_parent_id", "divider_type",
  "divider_color",
] as const;
const OPTIONAL_BOOLEAN_KEYS = ["show_title", "show_subtitle", "card_hide_border", "background_image_whole"] as const;
const OPTIONAL_NUMBER_KEYS = ["overlay_opacity", "card_overlay_opacity"] as const;

/** A trimmed copy of a session whose reference fields (`dayId`, `roomId`, …) carry padding; the same object otherwise. */
function trimSessionReferences(item: Record<string, unknown>): Record<string, unknown> {
  let next = item;
  for (const key of SESSION_REFERENCE_KEYS) {
    const value = item[key];
    if (typeof value !== "string" || value.trim() === value) continue;
    if (next === item) next = { ...item };
    next[key] = value.trim();
  }
  return next;
}

/**
 * The schedule lists of one section's content with the ids the published app reads
 * (`scheduleItemIds`): an id-less item gets its positional id (`session-3`), a padded
 * stored id is stored trimmed (the app already reads it trimmed), and a positional id
 * another item uses gets a suffix, so no two items share one. A session's padded
 * `dayId`/`roomId`/… references are trimmed the same way. Deterministic
 * (never a random id), so applying it twice, or to two copies of the same import, gives
 * the same content. Returns `content` itself when nothing changes.
 *
 * Every path that writes section content into a page's Y.Doc applies it: the first
 * collab hydration (via {@link normalizePageForYDoc}) and the editor's Sections → Import
 * and full-page import (`src/lib/section-transfer.ts`, `src/lib/full-page-transfer.ts`),
 * which write straight into a LIVE doc that is never re-hydrated.
 */
export function positionalSectionItemIds(content: Record<string, unknown>): Record<string, unknown> {
  let next = content;
  for (const [key, prefix] of Object.entries(POSITIONAL_ID_PREFIXES)) {
    const value = content[key];
    if (!Array.isArray(value)) continue;
    const sourceItems = value as unknown[];
    const ids = scheduleItemIds(sourceItems, prefix);
    const items = sourceItems.map((item: unknown, index): unknown => {
      if (!isRecord(item)) return item;
      const withRefs = key === "sessions" ? trimSessionReferences(item) : item;
      return withRefs.id === ids[index] ? withRefs : { ...withRefs, id: ids[index] };
    });
    if (items.some((item, index) => item !== sourceItems[index])) {
      if (next === content) next = { ...content };
      next[key] = items;
    }
  }
  return next;
}

function stableItemIds(content: Record<string, unknown>): Record<string, unknown> {
  let next = positionalSectionItemIds(content);
  for (const key of ITEM_ARRAY_KEYS) {
    if (POSITIONAL_ID_PREFIXES[key] !== undefined) continue;
    const value = next[key];
    if (!Array.isArray(value)) continue;
    const sourceItems = value as unknown[];
    const items = sourceItems.map((item: unknown): unknown =>
      isRecord(item) && typeof item.id !== "string" ? { ...item, id: crypto.randomUUID() } : item,
    );
    if (items.some((item, index) => item !== sourceItems[index])) {
      if (next === content) next = { ...content };
      next[key] = items;
    }
  }
  return next;
}

function stablePageItemIds(page: NormalizedPageLike): NormalizedPageLike {
  let next = page;
  for (const key of PAGE_ITEM_ARRAY_KEYS) {
    const value = page[key];
    if (!Array.isArray(value)) continue;
    const items = value.map((item: unknown): unknown =>
      isRecord(item) && typeof item.id !== "string"
        ? { ...item, id: crypto.randomUUID() }
        : item,
    );
    if (items.some((item, index) => item !== value[index])) {
      if (next === page) next = { ...page };
      next[key] = items;
    }
  }
  return next;
}

/** Backfill the same stable list-item identities inside locale section overrides. */
function stableTranslationItemIds(page: NormalizedPageLike): NormalizedPageLike {
  const translations = page.translations;
  if (!isRecord(translations)) return page;
  let nextTranslations = translations;
  for (const [locale, translation] of Object.entries(translations)) {
    if (!isRecord(translation) || !isRecord(translation.sections)) continue;
    const sections = translation.sections;
    let nextSections = sections;
    for (const [sectionId, section] of Object.entries(sections)) {
      if (!isRecord(section) || !isRecord(section.content)) continue;
      const content = stableItemIds(section.content);
      if (content === section.content) continue;
      if (nextSections === sections) nextSections = { ...sections };
      nextSections[sectionId] = { ...section, content };
    }
    if (nextSections === sections) continue;
    if (nextTranslations === translations) nextTranslations = { ...translations };
    nextTranslations[locale] = { ...translation, sections: nextSections };
  }
  return nextTranslations === translations ? page : { ...page, translations: nextTranslations };
}

function quarantineSection(raw: unknown, index: number): NormalizedSectionLike {
  const obj = isRecord(raw) ? raw : {};
  const content = isRecord(obj.content) ? obj.content : {};
  return {
    id: typeof obj.id === "string" && obj.id.length > 0
      ? obj.id
      : `quarantined-section-${String(index)}`,
    label: typeof obj.label === "string" ? obj.label : "Unreadable section",
    show: typeof obj.show === "boolean" ? obj.show : true,
    sort_order: typeof obj.sort_order === "number" && Number.isFinite(obj.sort_order)
      ? obj.sort_order
      : index,
    layout: typeof obj.layout === "string" && SECTION_LAYOUTS.has(obj.layout)
      ? obj.layout
      : "full-width",
    type: typeof obj.type === "string" ? obj.type : "empty",
    content,
    __quarantined: true,
    __rawSection: raw,
  };
}

function isUsableSection(value: unknown): value is NormalizedSectionLike {
  if (!(isRecord(value) && typeof value.id === "string" && typeof value.label === "string"
    && typeof value.show === "boolean" && typeof value.sort_order === "number"
    && Number.isFinite(value.sort_order)
    && typeof value.layout === "string" && SECTION_LAYOUTS.has(value.layout)
    && typeof value.type === "string" && isRecord(value.content))) return false;
  return OPTIONAL_ENUMS.every(([key, allowed]) => value[key] === undefined || allowed.has(value[key]))
    && OPTIONAL_STRING_KEYS.every((key) => value[key] === undefined || typeof value[key] === "string")
    && OPTIONAL_BOOLEAN_KEYS.every((key) => value[key] === undefined || typeof value[key] === "boolean")
    && OPTIONAL_NUMBER_KEYS.every((key) => value[key] === undefined
      || (typeof value[key] === "number" && Number.isFinite(value[key])));
}

function isLegacyAnchor(section: NormalizedSectionLike): boolean {
  return section.type !== "metadata" && typeof section.page_slug === "string"
    && section.page_slug.length > 0
    && (section.navigation_mode === "page"
      || (section.navigation_mode === "hidden" && section.hidden_location === "page"));
}

function migrateLegacyAnchors(sections: NormalizedSectionLike[]): NormalizedSectionLike[] {
  if (!sections.some(isLegacyAnchor)) return sections;
  const remap = new Map<string, string>();
  const migrated: NormalizedSectionLike[] = [];
  for (const section of sections) {
    if (!isLegacyAnchor(section)) {
      migrated.push(section);
      continue;
    }
    const nodeId = crypto.randomUUID();
    remap.set(String(section.id), nodeId);
    migrated.push({
      id: nodeId,
      type: "metadata",
      label: section.label,
      show: section.show,
      sort_order: 0,
      layout: "card",
      content: {},
      navigation_mode: section.navigation_mode,
      page_slug: section.page_slug,
      parent_section_id: section.parent_section_id,
      hidden_location: section.hidden_location,
    });
    migrated.push({
      ...section,
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: nodeId,
      page_slug: undefined,
      parent_section_id: undefined,
    });
  }
  return migrated.map((section, index) => ({
    ...section,
    sort_order: index,
    parent_section_id: typeof section.parent_section_id === "string"
      ? (remap.get(section.parent_section_id) ?? section.parent_section_id)
      : section.parent_section_id,
    hidden_parent_id: typeof section.hidden_parent_id === "string"
      ? (remap.get(section.hidden_parent_id) ?? section.hidden_parent_id)
      : section.hidden_parent_id,
  }));
}

function normalizeSections(rawSections: unknown[]): NormalizedSectionLike[] {
  const parsed = rawSections.map((raw, index) => {
    if (isUsableSection(raw)) return raw;
    return quarantineSection(raw, index);
  });
  const parsedSections = parsed.every((section, index) => section === rawSections[index])
    ? rawSections as NormalizedSectionLike[]
    : parsed;
  const migrated = migrateLegacyAnchors(parsedSections);
  const withItemIds = migrated.map((section) => {
    const content = stableItemIds(section.content as Record<string, unknown>);
    if (content === section.content) return section;
    return { ...section, content };
  });
  return withItemIds.every((section, index) => section === migrated[index]) ? migrated : withItemIds;
}

/** Normalize legacy nodes/item ids and losslessly quarantine unusable sections. */
export function normalizePageForYDoc(page: NormalizedPageLike): NormalizedPageLike {
  const withPageItemIds = stablePageItemIds(page);
  const withTranslationItemIds = stableTranslationItemIds(withPageItemIds);
  if (!Array.isArray(withTranslationItemIds.sections)) {
    return { ...withTranslationItemIds, sections: [] };
  }
  const sections = normalizeSections(withTranslationItemIds.sections);
  return sections === withTranslationItemIds.sections
    ? withTranslationItemIds
    : { ...withTranslationItemIds, sections };
}
