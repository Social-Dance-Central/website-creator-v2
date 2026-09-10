/**
 * @file use-sections-list.ts
 * @description Store subscription + derived grouping for SectionsPanel's LIST
 * view: content sections grouped by page, filtered by the search query, and the
 * flattened row-id order dnd reorders against.
 */
import { useMemo } from "react";
import { useStore } from "zustand";
import { isPageNodeSection, groupContentByPage } from "@/lib/page-nodes";
import type { EditorStore, EditorStoreApi } from "@/store";
import type { Section } from "@/types";
import { buildGroups } from "./section-list-grouping";

// Module-level so the selectors are stable identities, and so the "no sections"
// case returns the SAME array every time — a fresh `[]` in a selector is a new
// snapshot on every check and makes useSyncExternalStore loop forever.
const EMPTY_SECTIONS: Section[] = [];
/** Select the page currently being edited. */
const selectPage = (s: EditorStore) => s.page;
/** Select the page's sections, falling back to the shared EMPTY_SECTIONS identity. */
const selectSections = (s: EditorStore) => s.page?.sections ?? EMPTY_SECTIONS;

export function useSectionsList(storeApi: EditorStoreApi, query: string) {
  const page = useStore(storeApi, selectPage);
  const allSections = useStore(storeApi, selectSections);

  // Content sections only — page nodes (metadata) are managed in the Pages tab.
  const grouped = useMemo(() => groupContentByPage(allSections), [allSections]);
  const groups = useMemo(() => buildGroups(allSections, grouped), [allSections, grouped]);
  const contentCount = useMemo(
    () => allSections.filter((s) => !isPageNodeSection(s)).length,
    [allSections],
  );
  // Filter sections by title (label) within each page group; groups with no
  // matches are hidden entirely while a query is active.
  const q = query.trim().toLowerCase();
  const filteredGroups = useMemo(() => {
    if (!q) return groups;
    return groups
      .map((g) => ({ ...g, sections: g.sections.filter((s) => (s.label || "").toLowerCase().includes(q)) }))
      .filter((g) => g.sections.length > 0);
  }, [groups, q]);
  // dnd: reorder against the (possibly filtered) content-row order rendered below.
  const rowIds = useMemo(
    () => filteredGroups.flatMap((g) => g.sections.map((s) => s.id)),
    [filteredGroups],
  );

  return { page, allSections, grouped, groups, contentCount, filteredGroups, rowIds };
}
