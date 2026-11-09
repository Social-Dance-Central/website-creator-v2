/**
 * @file page-visibility.ts
 * @description Which sections a hidden page takes off the published site. A page
 * node (any kind: sub-page, submenu, hidden page, external link) is hidden when its
 * `show` is false. Hiding it also hides the pages nested under it and the content
 * sections placed on it, so none of them is linked, routed or exported. Shared by the
 * export (which drops them from the site's data), the public navigation builder and
 * the sub-page route, so the editor preview's menu and the published site agree.
 *
 * Pure and dependency-free: it ships inside every exported site.
 */

/** The fields this module reads; both the strict `Section` and raw export rows fit. */
export interface PageVisibilitySection {
  id: string;
  type?: string;
  show?: boolean;
  navigation_mode?: string | null;
  hidden_location?: string | null;
  parent_section_id?: string | null;
  hidden_parent_id?: string | null;
}

/**
 * True for a page: a page node (`metadata`, any kind) or a legacy content section that
 * owns a page URL. A legacy content section in submenu mode is not one: it renders on
 * the home page.
 */
function isPageNode(s: PageVisibilitySection): boolean {
  if (s.type === "metadata") return true;
  const mode = s.navigation_mode;
  return mode === "page" || (mode === "hidden" && s.hidden_location === "page");
}

/**
 * Ids of every section a hidden page takes off the site: each hidden page node, the
 * page nodes nested under it (at any depth) and the content sections placed on any of
 * them. Content that merely lists a hidden page as its menu parent but renders on the
 * home page is left alone. Cycle-safe.
 */
export function hiddenPageSectionIds(sections: readonly PageVisibilitySection[]): Set<string> {
  const childrenOf = new Map<string, string[]>();
  const link = (parentId: string, childId: string) => {
    const list = childrenOf.get(parentId) ?? [];
    list.push(childId);
    childrenOf.set(parentId, list);
  };
  const stack: string[] = [];
  for (const s of sections) {
    if (s.parent_section_id && isPageNode(s)) link(s.parent_section_id, s.id);
    if (s.navigation_mode === "hidden" && s.hidden_location === "parent" && s.hidden_parent_id) {
      link(s.hidden_parent_id, s.id);
    }
    if (s.show === false && isPageNode(s)) stack.push(s.id);
  }
  const out = new Set<string>();
  while (stack.length > 0) {
    const id = stack.pop();
    if (id === undefined || out.has(id)) continue;
    out.add(id);
    for (const child of childrenOf.get(id) ?? []) stack.push(child);
  }
  return out;
}
