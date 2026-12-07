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
import { MAX_PAGE_DEPTH, isNewOnlyReservedSlug, isReservedSlug } from "@/lib/slug";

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

/**
 * The nearest page `node` is nested under (via `parent_section_id`) that is hidden
 * (`show === false`), or undefined. A page under a hidden page is left out of the
 * published site with it (see `hiddenPageSectionIds` in @shared/page-visibility).
 * Cycle-safe.
 */
export function hiddenAncestor(node: Section, allSections: readonly Section[]): Section | undefined {
  const byId = new Map(allSections.map((s) => [s.id, s]));
  const seen = new Set<string>([node.id]);
  let parentId = node.parent_section_id;
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = byId.get(parentId);
    if (!parent) return undefined;
    if (!parent.show) return parent;
    parentId = parent.parent_section_id;
  }
  return undefined;
}

// ── Parent-candidate rules ─────────────────────────────────────────────────────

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

function countAncestors(sectionId: string, byId: ReadonlyMap<string, Section>): number {
  const visited = new Set<string>([sectionId]);
  let count = 0;
  let parent = byId.get(sectionId)?.parent_section_id;
  while (parent && !visited.has(parent) && byId.has(parent)) {
    visited.add(parent);
    count++;
    parent = byId.get(parent)?.parent_section_id;
  }
  return count;
}

/** Longest `parent_section_id` chain BELOW `sectionId` (0 for a leaf). Cycle-safe. */
export function getSubtreeHeight(sectionId: string, allSections: Section[]): number {
  const childrenOf = new Map<string, string[]>();
  for (const s of allSections) {
    if (!s.parent_section_id) continue;
    const arr = childrenOf.get(s.parent_section_id) ?? [];
    arr.push(s.id);
    childrenOf.set(s.parent_section_id, arr);
  }
  const visited = new Set<string>([sectionId]);
  const walk = (id: string): number => {
    let best = 0;
    for (const child of childrenOf.get(id) ?? []) {
      if (visited.has(child)) continue;
      visited.add(child);
      best = Math.max(best, 1 + walk(child));
    }
    return best;
  };
  return walk(sectionId);
}

/** Sections that can parent a submenu/nested page: not self, not a submenu, not an
 *  external link (both are leaves that hold no children), not any descendant of self
 *  (prevents cycles at every nesting depth), and not so deep that the moved subtree
 *  would exceed `MAX_PAGE_DEPTH` levels — the DB rejects that save. */
export function getParentCandidates(section: Section, allSections: Section[]): Section[] {
  const descendants = getDescendantIds(section.id, allSections);
  const height = getSubtreeHeight(section.id, allSections);
  // Built once: this runs unmemoized in editor render bodies (large pages).
  const byId = new Map(allSections.map((s) => [s.id, s]));
  return allSections.filter((s) => {
    if (s.id === section.id) return false;
    const mode = s.navigation_mode ?? "menu";
    if (mode === "submenu" || mode === "external") return false;
    if (descendants.has(s.id)) return false;
    // Levels after the move: candidate's ancestors + candidate + section + its subtree.
    if (countAncestors(s.id, byId) + 2 + height > MAX_PAGE_DEPTH) return false;
    return true;
  });
}

// ── Route rules (mirror of the DB trigger `validate_page_navigation`) ─────────

/**
 * The DB's notion of "route-owning": navigation_mode `page`, or `hidden` located on
 * its own page — REGARDLESS of whether a slug is set. Distinct from
 * `sectionOwnsPageUrl`, which additionally needs a slug (i.e. "has a reachable
 * URL"). A route-owning section with no slug is a draft page: valid, renders nowhere.
 */
export function sectionRequiresValidSlug(
  s: { navigation_mode?: string; hidden_location?: string },
): boolean {
  return (
    s.navigation_mode === "page" ||
    (s.navigation_mode === "hidden" && s.hidden_location === "page")
  );
}

/** Non-empty slugs of every route-owning section (all of them, not just page nodes). */
export function routeSlugsOf(sections: readonly Section[], excludeId?: string): string[] {
  return sections
    .filter((s) => s.id !== excludeId && sectionRequiresValidSlug(s) && !!s.page_slug)
    .map((s) => s.page_slug as string);
}

// ── Slug helpers ─────────────────────────────────────────────────────────────

/**
 * Derive a unique page slug from `base`, avoiding both `taken` slugs and reserved
 * system slugs. Appends `-copy`, then `-copy-2`, `-copy-3`, … until free. Used when
 * duplicating a page so the copy never collides with the original or a reserved path.
 */
export function makeUniquePageSlug(base: string, taken: string[]): string {
  const takenSet = new Set(taken);
  const isFree = (slug: string) => !takenSet.has(slug) && !isReservedSlug(slug) && !isNewOnlyReservedSlug(slug);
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

// ── Changing a page's kind ─────────────────────────────────────────────────────

/** True for the kinds that are a page of their own: a URL plus the sections placed on it. */
export function pageKindOwnsUrl(kind: PageNodeKind): boolean {
  return kind === "page" || kind === "hidden";
}

/**
 * The kinds a page node can be (its own included), in the Add page order. A `metadata`
 * node can be any of them. A legacy anchor is a content section that renders itself on
 * its page, so it only moves between the two kinds that own a URL; a legacy submenu
 * (content on the home page) keeps its kind.
 */
export function pageKindChoices(node: Section): PageNodeKind[] {
  if (node.type === "metadata") return ["page", "submenu", "external", "hidden"];
  const kind = pageNodeKind(node);
  return pageKindOwnsUrl(kind) ? ["page", "hidden"] : [kind];
}

export interface PageKindChange {
  /** Field patches to apply together: the node's own, then one per nested page that moves up. */
  patches: { id: string; patch: Partial<Omit<Section, "type" | "id">> }[];
  /** Ids of the pages nested under the node that move up one level. */
  movedUpIds: string[];
}

/**
 * Plan switching a page node to another kind in place. The node keeps its id (so links
 * to it and to its sections hold), its label, its settings and the sections placed on
 * it. Returns null when the change can't be made: the same kind, a kind outside
 * {@link pageKindChoices}, or a kind with no page of its own (submenu, external link)
 * while content sections are still placed on the node — a kind change never moves or
 * deletes a section, and there they would render nowhere.
 *
 * A kind without a URL drops the slug, so no stale slug can collide with a page that
 * takes it later. A hidden page sits outside the menu tree and an external link is a
 * leaf: the pages nested under the node then move up to its own parent, as when a
 * page is deleted.
 */
export function planPageKindChange(
  node: Section,
  kind: PageNodeKind,
  sections: readonly Section[],
): PageKindChange | null {
  if (kind === pageNodeKind(node) || !pageKindChoices(node).includes(kind)) return null;
  const ownsUrl = pageKindOwnsUrl(kind);
  if (!ownsUrl && sections.some((s) => getSectionAssignment(s).target === node.id)) return null;

  const movedUpIds =
    kind === "hidden" || kind === "external"
      ? sections.filter((s) => s.parent_section_id === node.id).map((s) => s.id)
      : [];
  return {
    patches: [
      {
        id: node.id,
        patch: {
          navigation_mode: kind,
          hidden_location: kind === "hidden" ? "page" : undefined,
          hidden_parent_id: undefined,
          ...(ownsUrl ? {} : { page_slug: undefined }),
          ...(kind === "hidden" ? { parent_section_id: undefined } : {}),
        },
      },
      ...movedUpIds.map((id) => ({ id, patch: { parent_section_id: node.parent_section_id } })),
    ],
    movedUpIds,
  };
}

/** One of the Pages tab's two lists: the menu tree, or the flat list of hidden pages. */
export type PageList = "tree" | "hidden";

/** The list a page node is shown in. */
export function pageListOf(node: Section): PageList {
  return pageNodeKind(node) === "hidden" ? "hidden" : "tree";
}

export interface PageListDrop {
  /** The kind the node takes in its new list: a sub-page in the tree, a hidden page otherwise. */
  kind: "page" | "hidden";
  /** Its parent in the tree (a hidden page has none). */
  parentId?: string;
  /** The section it follows in the full section order, or null when it becomes the first. */
  after: string | null;
  /** Ids of the pages nested under the node that move up one level. */
  movedUpIds: string[];
}

/**
 * Plan dropping a page node on the Pages tab's OTHER list (`sections` in display
 * order). In the tree it becomes a sub-page — the kind that keeps its URL and its
 * sections — beside the row `over.id` it lands on: the same level, just before it or
 * `after` it. In the hidden list it becomes a hidden page. With no `over` (the list's
 * title) it goes first.
 *
 * `over.parentId` is the row's parent AS DISPLAYED, not as stored: a list shows a row
 * at the top level when its parent is filtered out or is a hidden page, and the node
 * must land where the user sees it land, not under a parent that isn't on screen.
 *
 * Null when the node is already in `list`, `over.id` is not a row of `list`, the kind
 * can't change ({@link planPageKindChange}), or the node can't sit beside that row: the
 * row is one of its own nested pages (once the node is in the tree they are drawn
 * under it, wherever it was dropped), or its subtree would pass the depth cap. It
 * never lands somewhere other than where it is shown to land.
 */
export function planPageListDrop(
  node: Section,
  list: PageList,
  sections: readonly Section[],
  over?: { id: string; after?: boolean; parentId?: string | null },
): PageListDrop | null {
  if (pageListOf(node) === list) return null;
  const kind = list === "hidden" ? "hidden" : "page";
  const change = planPageKindChange(node, kind, sections);
  const inList = (s: Section) => s.id !== node.id && isPageNodeSection(s) && pageListOf(s) === list;
  const row = over ? sections.find((s) => s.id === over.id) : sections.find(inList);
  if (!change || (over && !(row && inList(row)))) return null;

  // Beside the row it lands on: under the parent that row is shown under.
  const parentId = list === "tree" ? (over?.parentId ?? undefined) : undefined;
  if (list === "tree" && over && row) {
    const all = [...sections];
    const level = parentId ? countAncestors(parentId, new Map(all.map((s) => [s.id, s]))) + 2 : 1;
    if (getDescendantIds(node.id, all).has(row.id) || level + getSubtreeHeight(node.id, all) > MAX_PAGE_DEPTH) return null;
  }
  const ids = sections.map((s) => s.id).filter((id) => id !== node.id);
  const at = row ? ids.indexOf(row.id) + (over?.after ? 1 : 0) : ids.length;
  return { kind, parentId, after: ids[at - 1] ?? null, movedUpIds: change.movedUpIds };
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
