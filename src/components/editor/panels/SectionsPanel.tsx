/**
 * @file SectionsPanel.tsx
 * @description Sections tab — a master → detail editor. The LIST view shows compact
 * <ObjectRow>s grouped by page (Main page / each sub-page / hidden pages) with a type
 * tile, meta line, and a kebab menu. Selecting a row opens the DETAIL view: identity
 * header, status strip, and the shared <PanelList>/<PanelGroup> disclosure groups
 * (Title & subtitle, Content, Type & layout, Navigation, Card background, Background).
 *
 * Responsibility split — see `./sections/*`:
 * - `use-sections-list.ts` — store mirror + page-grouping derivation
 * - `use-section-selection.ts` — selected id + editor↔preview sync
 * - `use-section-group-toggle.ts` — per-group expand/collapse state
 * - `use-sections-dnd.ts` — drag sensors + reorder-on-drop
 * - `use-section-list-actions.ts` — add/export/import handlers
 * - `SectionsListHeader.tsx`, `SectionGroupList.tsx` — the LIST view render
 * - `DetailView.tsx` — the DETAIL view (its own further split, see its header)
 */

import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AddSectionDialog } from "@/components/editor/AddSectionDialog";
import type { EditorStoreApi } from "@/store";
import { DetailView } from "./sections/DetailView";
import { SectionsListHeader } from "./sections/SectionsListHeader";
import { SectionGroupList } from "./sections/SectionGroupList";
import { useSectionsList } from "./sections/use-sections-list";
import { useSectionSelection } from "./sections/use-section-selection";
import { useSectionGroupToggle } from "./sections/use-section-group-toggle";
import { useSectionsDnd } from "./sections/use-sections-dnd";
import { useSectionListActions } from "./sections/use-section-list-actions";
import { isPageNodeSection } from "@/lib/page-nodes";
import { enabledPlugins } from "@/lib/public/app-plugins";
import { PanelNote } from "@/components/editor/shared/PanelNote";

interface SectionsPanelProps {
  storeApi: EditorStoreApi;
  pageId: string;
}

export function SectionsPanel({ storeApi, pageId }: SectionsPanelProps) {
  const { t } = useTranslation("editor");
  const [addOpen, setAddOpen] = useState(false);
  const [query, setQuery] = useState("");

  const { page, allSections, groups, contentCount, filteredGroups, rowIds } =
    useSectionsList(storeApi, query);
  const { selectedId, handleSelect, handleBack, handleDuplicate } = useSectionSelection(storeApi);
  const { groupOpen, toggleGroup, allExpanded, toggleAllGroups } = useSectionGroupToggle(groups);
  const { sensors, handleDragEnd } = useSectionsDnd(storeApi);
  const { importInputRef, handleAdd, handleExport, handleImportFile } = useSectionListActions(
    storeApi,
    pageId,
  );

  const selected = selectedId ? allSections.find((s) => s.id === selectedId) : undefined;

  if (!page) return null;

  // ── DETAIL ──
  if (selected && !isPageNodeSection(selected)) {
    return (
      <DetailView
        section={selected}
        page={page}
        storeApi={storeApi}
        pageId={pageId}
        onBack={handleBack}
        onDuplicate={() => { handleDuplicate(selected.id); }}
      />
    );
  }

  // ── LIST ──
  return (
    <div className="flex flex-col">
      <SectionsListHeader
        contentCount={contentCount}
        groupsLength={groups.length}
        allExpanded={allExpanded}
        toggleAllGroups={toggleAllGroups}
        importInputRef={importInputRef}
        handleExport={handleExport}
        onAddClick={() => { setAddOpen(true); }}
        query={query}
        setQuery={setQuery}
      />

      <SectionGroupList
        contentCount={contentCount}
        groupsLength={groups.length}
        query={query}
        filteredGroups={filteredGroups}
        rowIds={rowIds}
        sensors={sensors}
        handleDragEnd={handleDragEnd}
        groupOpen={groupOpen}
        toggleGroup={toggleGroup}
        storeApi={storeApi}
        handleSelect={handleSelect}
        handleDuplicate={handleDuplicate}
        onCreateFirst={() => { setAddOpen(true); }}
        onImportFirst={() => { importInputRef.current?.click(); }}
      />

      {/* Footer */}
      <div className="mt-3 flex items-center gap-3 border-t border-chrome-line pt-2.5">
        <PanelNote as="span">{t("Drag rows to reorder")}</PanelNote>
      </div>

      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImportFile}
      />
      <AddSectionDialog open={addOpen} onOpenChange={setAddOpen} onAdd={handleAdd} appMode={page.app_mode === true} plugins={enabledPlugins(page)} />
    </div>
  );
}
