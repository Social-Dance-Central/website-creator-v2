/**
 * Isomorphic, dependency-free normalization applied before a Page enters either
 * editor store or the first persisted collaboration Y.Doc.
 */
export type NormalizedPageLike = Record<string, unknown>;
type NormalizedSectionLike = Record<string, unknown>;

const ITEM_ARRAY_KEYS = new Set([
  "highlights",
  "items",
  "attributes",
  "links",
  "testimonials",
  "tiers",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function stableItemIds(content: Record<string, unknown>): Record<string, unknown> {
  let next = content;
  for (const key of ITEM_ARRAY_KEYS) {
    const value = content[key];
    if (!Array.isArray(value)) continue;
    const sourceItems = value as unknown[];
    const items = sourceItems.map((item: unknown): unknown =>
      isRecord(item) && typeof item.id !== "string"
        ? { ...item, id: crypto.randomUUID() }
        : item,
    );
    if (items.some((item, index) => item !== sourceItems[index])) {
      if (next === content) next = { ...content };
      next[key] = items;
    }
  }
  return next;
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
    sort_order: typeof obj.sort_order === "number" ? obj.sort_order : index,
    layout: typeof obj.layout === "string" ? obj.layout : "full-width",
    type: typeof obj.type === "string" ? obj.type : "empty",
    content,
    __quarantined: true,
    __rawSection: raw,
  };
}

function isUsableSection(value: unknown): value is NormalizedSectionLike {
  return isRecord(value) && typeof value.id === "string" && typeof value.label === "string"
    && typeof value.show === "boolean" && typeof value.sort_order === "number"
    && typeof value.layout === "string" && typeof value.type === "string" && isRecord(value.content);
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
  if (!Array.isArray(page.sections)) return { ...page, sections: [] };
  const sections = normalizeSections(page.sections);
  return sections === page.sections ? page : { ...page, sections };
}
