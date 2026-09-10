/**
 * @file page-nodes.ts
 * @description Shared model for the "Pages" tab. A page node is a section that
 * represents page STRUCTURE (a sub-page URL, submenu, or hidden page) rather than
 * page content. New page nodes are `type === "metadata"` sections; legacy pages that
 * predate the Pages tab carry the same structural role on ordinary content sections
 * (navigation_mode "page"/"submenu"/hidden-on-its-own-URL), so this module derives
 * nodes from the navigation fields — never from `type` alone — which is what lets
 * existing pages auto-adopt with no data migration.
 *
 * All structural facts live in the existing navigation fields (navigation_mode /
 * page_slug / parent_section_id / hidden_location / hidden_parent_id); this module
 * only reads/writes those, so the Postgres shape is untouched.
 */

import type { Section } from "@/types";
import { sectionOwnsPageUrl } from "@/lib/public/page-url";
import { isReservedSlug } from "@/lib/slug";

// Re-exported so editor consumers can keep importing it from the Pages model.
// The canonical definition lives in the export-safe `src/lib/public` zone because
// the published-site CTA resolver depends on it too.
export { sectionOwnsPageUrl };

/** Sentinel id for the virtual Main (home) page node — never a stored section. */
export const MAIN_PAGE_ID = "__main__";

export type PageNodeKind = "page" | "submenu" | "hidden" | "external";

/**
 * True when the section is a page node (structure), not page content. Real page
 * nodes are `metadata` sections; legacy anchors are content sections whose
 * navigation_mode makes them a page/submenu/own-URL. Kept type-tolerant so legacy
 * data surfaces in the Pages tab immediately.
 */
export function isPageNodeSection(s: Section): boolean {
  if (s.type === "metadata") return true;
  const mode = s.navigation_mode;
  return (
    mode === "page" ||
    mode === "submenu" ||
    (mode === "hidden" && s.hidden_location === "page")
  );
}

/** The node's kind, derived from its navigation_mode (single source of truth). */
export function pageNodeKind(s: Section): PageNodeKind {
  const mode = s.navigation_mode ?? "page";
  if (mode === "submenu") return "submenu";
  if (mode === "hidden") return "hidden";
  if (mode === "external") return "external";
  return "page";
}

// ── Parent-candidate rules (ported verbatim from NavigationModeSelector) ───────

/**
 * All transitive descendant ids of `sectionId` following `parent_section_id`
 * (children, grandchildren, …). Cycle-safe via a visited set. Excludes the node
 * itself. Used to prevent nesting a page under one of its own descendants, which
 * would create a cycle — with up to 5 levels, a single-level guard is not enough.
 */
export function getDescendantIds(sectionId: string, allSections: Section[]): Set<string> {
  const childrenOf = new Map<string, string[]>();
  for (const s of allSections) {
    const pid = s.parent_section_id;
    if (!pid) continue;
    const arr = childrenOf.get(pid) ?? [];
    arr.push(s.id);
    childrenOf.set(pid, arr);
  }
  const out = new Set<string>();
  const stack = [...(childrenOf.get(sectionId) ?? [])];
  while (stack.length > 0) {
    const id = stack.pop();
    if (!id || out.has(id)) continue;
    out.add(id);
    for (const child of childrenOf.get(id) ?? []) stack.push(child);
  }
  return out;
}

/** Sections that can parent a submenu/nested page: not self, not a submenu, not an
 *  external link (both are leaves that hold no children), and not any descendant of
 *  self (prevents cycles at every nesting depth). */
export function getParentCandidates(section: Section, allSections: Section[]): Section[] {
  const descendants = getDescendantIds(section.id, allSections);
  return allSections.filter((s) => {
    if (s.id === section.id) return false;
    const mode = s.navigation_mode ?? "menu";
    if (mode === "submenu" || mode === "external") return false;
    if (descendants.has(s.id)) return false;
    return true;
  });
}

/** Sections that can serve as a hidden-parent page (must own a URL slug). */
export function getHiddenParentCandidates(section: Section, allSections: Section[]): Section[] {
  return allSections.filter((s) => s.id !== section.id && sectionOwnsPageUrl(s));
}

// ── Slug helpers ─────────────────────────────────────────────────────────────

/**
 * Derive a unique page slug from `base`, avoiding both `taken` slugs and reserved
 * system slugs. Appends `-copy`, then `-copy-2`, `-copy-3`, … until free. Used when
 * duplicating a page so the copy never collides with the original or a reserved path.
 */
export function makeUniquePageSlug(base: string, taken: string[]): string {
  const takenSet = new Set(taken);
  const isFree = (slug: string) => !takenSet.has(slug) && !isReservedSlug(slug);
  let candidate = `${base}-copy`;
  if (isFree(candidate)) return candidate;
  for (let n = 2; ; n++) {
    candidate = `${base}-copy-${String(n)}`;
    if (isFree(candidate)) return candidate;
  }
}

// ── Field-patch builders ───────────────────────────────────────────────────────

/** Overrides for a freshly created page node of a given kind. */
export function newPageNodeOverrides(
  kind: PageNodeKind,
  opts: { label: string; slug?: string; parentId?: string; hiddenLocation?: Section["hidden_location"] },
): Partial<Omit<Section, "type" | "id">> {
  const base = { label: opts.label, show: true } as Partial<Omit<Section, "type" | "id">>;
  switch (kind) {
    case "page":
      return { ...base, navigation_mode: "page", page_slug: opts.slug ?? "", parent_section_id: opts.parentId };
    case "submenu":
      return { ...base, navigation_mode: "submenu", parent_section_id: opts.parentId };
    case "hidden":
      // A hidden page is always reachable by its own direct URL (never "on main").
      return {
        ...base,
        navigation_mode: "hidden",
        hidden_location: opts.hiddenLocation ?? "page",
        page_slug: opts.slug ?? "",
      };
    case "external":
      // An external link owns no route — its destination + open-in-new-tab default
      // live in the metadata section's content bag. Can be nested under a submenu.
      return {
        ...base,
        navigation_mode: "external",
        parent_section_id: opts.parentId,
        content: { external_url: "", external_new_tab: true },
      };
  }
}

/** Patch that attaches a CONTENT section to the Main page (in nav = scroll link). */
export function assignToMainPatch(inNav: boolean): Partial<Omit<Section, "type" | "id">> {
  return inNav
    ? {
        navigation_mode: "menu",
        hidden_location: undefined,
        hidden_parent_id: undefined,
        page_slug: undefined,
        parent_section_id: undefined,
      }
    : {
        navigation_mode: "hidden",
        hidden_location: "main",
        hidden_parent_id: undefined,
        page_slug: undefined,
        parent_section_id: undefined,
      };
}

/** Patch that attaches a CONTENT section below a page node (renders on that sub-page). */
export function assignToPageNodePatch(nodeId: string): Partial<Omit<Section, "type" | "id">> {
  return {
    navigation_mode: "hidden",
    hidden_location: "parent",
    hidden_parent_id: nodeId,
    page_slug: undefined,
    parent_section_id: undefined,
  };
}

// ── Assignment / grouping ──────────────────────────────────────────────────────

export interface SectionAssignment {
  /** MAIN_PAGE_ID or a page node id. */
  target: string;
  /** Only meaningful when target === MAIN_PAGE_ID. */
  inNav: boolean;
}

/** Where a CONTENT section currently lives (which page it renders on). */
export function getSectionAssignment(s: Section): SectionAssignment {
  if (
    s.navigation_mode === "hidden" &&
    s.hidden_location === "parent" &&
    s.hidden_parent_id
  ) {
    return { target: s.hidden_parent_id, inNav: false };
  }
  const inNav = (s.navigation_mode ?? "menu") !== "hidden";
  return { target: MAIN_PAGE_ID, inNav };
}

export interface GroupedContent {
  /** Content sections that live on the Main page, in sort order. */
  main: Section[];
  /** Content sections keyed by the page node id they render under. */
  byNodeId: Map<string, Section[]>;
}

/** Split content sections (excludes page nodes) by the page they render on. */
export function groupContentByPage(sections: Section[]): GroupedContent {
  const main: Section[] = [];
  const byNodeId = new Map<string, Section[]>();
  const content = sections
    .filter((s) => !isPageNodeSection(s))
    .sort((a, b) => a.sort_order - b.sort_order);
  for (const s of content) {
    const { target } = getSectionAssignment(s);
    if (target === MAIN_PAGE_ID) {
      main.push(s);
    } else {
      const list = byNodeId.get(target) ?? [];
      list.push(s);
      byNodeId.set(target, list);
    }
  }
  return { main, byNodeId };
}

// ── Legacy migration ──────────────────────────────────────────────────────────

/**
 * A "legacy anchor" is a CONTENT section that predates the Pages tab and itself
 * carries a page's structure — `navigation_mode: "page"` (or `"hidden"` +
 * `hidden_location: "page"`) with a `page_slug`. In the old model the anchor both
 * owns the URL AND holds the page's content, so the Pages/Sections tabs can't tell
 * structure from content (it shows "0 sections" because nothing is attached to it).
 */
function isLegacyAnchor(s: Section): boolean {
  return (
    s.type !== "metadata" &&
    !!s.page_slug &&
    (s.navigation_mode === "page" ||
      (s.navigation_mode === "hidden" && s.hidden_location === "page"))
  );
}

/**
 * Normalise legacy pages into the metadata-node model. For every legacy anchor we
 * insert a dedicated `metadata` page node that owns the structure (slug / nav /
 * parent) and demote the old anchor to a hidden child of that node — its content is
 * preserved and rendered under the page, with its own heading hidden so the page's
 * <h1> (from the new node) isn't duplicated. Sections/pages that referenced the old
 * anchor are re-pointed to the new node. Idempotent: returns the SAME array when
 * there are no legacy anchors, so it is safe to run on every page load.
 */
export function ensurePageNodes(sections: Section[]): Section[] {
  if (!sections.some(isLegacyAnchor)) return sections;

  const remap = new Map<string, string>(); // old anchor id -> new metadata node id
  const out: Section[] = [];

  for (const s of sections) {
    if (!isLegacyAnchor(s)) {
      out.push(s);
      continue;
    }
    const nodeId = crypto.randomUUID();
    remap.set(s.id, nodeId);
    // Structure node — purely structural. Its `label` is the page/nav name and is
    // only used for the page's canonical (SEO) <h1>, which the renderers keep
    // permanently `sr-only`; a metadata node never shows a visible title.
    out.push({
      id: nodeId,
      type: "metadata",
      label: s.label,
      show: s.show,
      sort_order: 0,
      layout: "card",
      content: {},
      navigation_mode: s.navigation_mode,
      page_slug: s.page_slug,
      parent_section_id: s.parent_section_id,
      hidden_location: s.hidden_location,
    } as Section);
    // Old anchor becomes a content child of the new node. It keeps its own title
    // and `show_title` so the visible page title comes from the content (respecting
    // the user's eye-icon setting) — the structural node above stays title-less.
    out.push({
      ...s,
      navigation_mode: "hidden",
      hidden_location: "parent",
      hidden_parent_id: nodeId,
      page_slug: undefined,
      parent_section_id: undefined,
    } as Section);
  }

  // Re-point references to migrated anchors + reindex sort_order (= nav order).
  return out.map((s, i) => ({
    ...s,
    sort_order: i,
    parent_section_id:
      s.parent_section_id && remap.has(s.parent_section_id)
        ? remap.get(s.parent_section_id)
        : s.parent_section_id,
    hidden_parent_id:
      s.hidden_parent_id && remap.has(s.hidden_parent_id)
        ? remap.get(s.hidden_parent_id)
        : s.hidden_parent_id,
  }));
}
