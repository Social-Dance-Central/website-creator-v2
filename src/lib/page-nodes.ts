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
import { MAX_PAGE_DEPTH, getPageSlugError, isReservedSlug } from "@/lib/slug";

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

/**
 * Number of `parent_section_id` hops from `sectionId` up to a root (0 for a root).
 * Cycle-safe; a dangling parent id ends the walk. The DB trigger walks the same
 * chain and raises once the hop count exceeds `MAX_PAGE_DEPTH - 1`.
 */
export function getAncestorCount(sectionId: string, allSections: Section[]): number {
  return countAncestors(sectionId, new Map(allSections.map((s) => [s.id, s])));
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

/** Sections that can serve as a hidden-parent page: any route-owning page node,
 *  including a draft page with no URL yet (its content simply renders nowhere
 *  until the owner sets one — e.g. Bachata Sphere's "Contest" page). */
export function getHiddenParentCandidates(section: Section, allSections: Section[]): Section[] {
  return allSections.filter((s) => s.id !== section.id && sectionRequiresValidSlug(s));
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

export interface PageRouteProblem {
  id: string;
  label: string;
  message: string;
}

/**
 * Every rule the DB trigger `validate_page_navigation` raises for, evaluated
 * client-side so a save fails fast with a message that names the page (the
 * trigger is the backstop, never the first line of defence):
 * - a present slug must match the format and not be reserved (empty is fine)
 * - present slugs are unique per page (exact match; empties never collide)
 * - `parent_section_id` / `hidden_parent_id` must be another section of this page
 * - the parent chain has no cycle and at most `MAX_PAGE_DEPTH` levels
 * Returns [] when the page will save.
 */
export function validatePageRoutes(sections: readonly Section[]): PageRouteProblem[] {
  const problems: PageRouteProblem[] = [];
  const byId = new Map(sections.map((s) => [s.id, s]));
  const seenSlugs = new Set<string>();
  const pageName = (s: Section) => s.label || "Untitled page";

  for (const s of sections) {
    if (sectionRequiresValidSlug(s) && s.page_slug) {
      const slug = s.page_slug;
      const error = getPageSlugError(slug, seenSlugs.has(slug) ? [slug] : []);
      if (error) {
        problems.push({ id: s.id, label: pageName(s), message: `Page "${pageName(s)}" has an invalid URL "/${slug}": ${error}` });
      }
      seenSlugs.add(slug);
    }
    let parentInvalid = false;
    for (const parent of [s.parent_section_id, s.hidden_parent_id]) {
      if (!parent) continue;
      if (parent === s.id || !byId.has(parent)) {
        parentInvalid = true;
        problems.push({ id: s.id, label: pageName(s), message: `Page "${pageName(s)}" points at itself or at a parent page that doesn't exist on this page` });
        break;
      }
    }
    if (parentInvalid) continue; // one problem per page; the chain walk would repeat it
    const visited = new Set<string>([s.id]);
    let depth = 0;
    let parent = s.parent_section_id;
    while (parent) {
      depth++;
      if (visited.has(parent) || depth > MAX_PAGE_DEPTH - 1) {
        problems.push({ id: s.id, label: pageName(s), message: `Page "${pageName(s)}" is nested in a loop or deeper than ${String(MAX_PAGE_DEPTH)} levels` });
        break;
      }
      visited.add(parent);
      parent = byId.get(parent)?.parent_section_id;
    }
  }
  return problems;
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
