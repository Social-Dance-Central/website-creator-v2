/**
 * @file section-list-grouping.ts
 * @description Pure helpers for SectionsPanel's LIST view: grouping content
 * sections by the page they render on, and resolving a section's page slug for
 * the live preview. No hooks, no JSX.
 */
import {
  isPageNodeSection,
  pageNodeKind,
  type GroupedContent,
} from "@/lib/page-nodes";
import { i18nextEditor } from "@/i18n/i18n";
import type { Section } from "@/types";

export interface GroupDef {
  key: string;
  name: string;
  badge?: string;
  sections: Section[];
}

export function buildGroups(allSections: Section[], grouped: GroupedContent): GroupDef[] {
  const groups: GroupDef[] = [
    { key: "main", name: i18nextEditor.t("Main page"), sections: grouped.main },
  ];
  // One group per sub-page and per hidden page (even with 0 sections, so a freshly
  // created page is visible and targetable). Submenus hold no page content of their
  // own, so they don't get a group.
  const pageNodes = allSections
    .filter(isPageNodeSection)
    .sort((a, b) => a.sort_order - b.sort_order);
  for (const node of pageNodes) {
    const kind = pageNodeKind(node);
    // Submenus and external links render no content group of their own.
    if (kind === "submenu" || kind === "external") continue;
    const slug = node.page_slug;
    let badge: string;
    if (kind === "hidden") {
      badge = slug ? i18nextEditor.t("HIDDEN /{{slug}}", { slug }) : i18nextEditor.t("HIDDEN");
    } else {
      // Sub-pages need a URL to be routable; skip until one is set.
      if (slug === undefined || slug === "") continue;
      badge = `/${slug}`;
    }
    const rows = grouped.byNodeId.get(node.id) ?? [];
    groups.push({ key: node.id, name: node.label, badge, sections: rows });
  }
  return groups;
}

// The URL slug of the page a content section renders on (null = the main page).
export function sectionPageSlug(section: Section, allSections: Section[]): string | null {
  if (
    section.navigation_mode === "hidden" &&
    section.hidden_location === "parent" &&
    section.hidden_parent_id
  ) {
    const anchor = allSections.find((s) => s.id === section.hidden_parent_id);
    return anchor?.page_slug ?? null;
  }
  return null;
}
