/**
 * @file use-section-group-toggle.ts
 * @description Per-page-group expand/collapse state for SectionsPanel's LIST
 * view, plus the expand-all/collapse-all toggle used by the header button.
 */
import { useState } from "react";
import type { GroupDef } from "./section-list-grouping";

export function useSectionGroupToggle(groups: GroupDef[]) {
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

  const groupOpen = (key: string) => openGroups[key] !== false; // default open
  const toggleGroup = (key: string) => {
    setOpenGroups((g) => ({ ...g, [key]: !groupOpen(key) }));
  };
  const allExpanded = groups.length > 0 && groups.every((g) => openGroups[g.key] !== false);
  const toggleAllGroups = () => {
    const next: Record<string, boolean> = {};
    for (const g of groups) next[g.key] = !allExpanded; // collapse if all open, else expand
    setOpenGroups(next);
  };

  return { groupOpen, toggleGroup, allExpanded, toggleAllGroups };
}
