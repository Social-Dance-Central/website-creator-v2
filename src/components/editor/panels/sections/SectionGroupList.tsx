/**
 * @file SectionGroupList.tsx
 * @description SectionsPanel LIST view's body: the "no sections at all" /
 * "no search matches" empty states, or the DndContext-wrapped, per-page-grouped
 * rows. Pure render — dnd state/handlers come from `useSectionsDnd`, group
 * open/close from `useSectionGroupToggle`.
 */
import { useTranslation } from "react-i18next";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { Plus, ChevronDown, ChevronRight } from "lucide-react";
import { DndContext, closestCenter, useDroppable, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import type { SensorDescriptor, SensorOptions } from "@dnd-kit/core";
import type { EditorStoreApi } from "@/store";
import type { GroupDef } from "./section-list-grouping";
import { SortableSectionRow } from "./SortableSectionRow";
import { pageGroupDropId } from "./use-sections-dnd";
import { cn } from "@/lib/utils";

/**
 * A page group's collapsible header. It is also a drop target: dropping a section
 * row on it moves the section onto that page (works for empty/collapsed pages).
 */
function GroupHeader({ group, open, onToggle }: { group: GroupDef; open: boolean; onToggle: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: pageGroupDropId(group.key) });
  return (
    <button
      ref={setNodeRef}
      onClick={onToggle}
      className={cn(
        "flex w-full items-center gap-1.5 rounded-chrome-sm px-1.5 py-1 hover:bg-chrome-surface-3",
        isOver && "bg-chrome-accent-bg ring-1 ring-chrome-accent",
      )}
    >
      {open ? (
        <ChevronDown className="h-3 w-3 text-chrome-ink-3" />
      ) : (
        <ChevronRight className="h-3 w-3 text-chrome-ink-3" />
      )}
      <span className="text-[11px] font-bold uppercase tracking-wider text-chrome-ink-3">
        {group.name}
      </span>
      {group.badge && (
        <span className="rounded-full bg-chrome-surface-3 px-1.5 py-0.5 text-[9px] font-semibold text-chrome-ink-2">
          {group.badge}
        </span>
      )}
      <span className="text-[10.5px] text-chrome-ink-3">{group.sections.length}</span>
      <span className="ml-1 h-px flex-1 bg-chrome-line" />
    </button>
  );
}

export function SectionGroupList({
  contentCount,
  groupsLength,
  query,
  filteredGroups,
  rowIds,
  sensors,
  handleDragEnd,
  groupOpen,
  toggleGroup,
  storeApi,
  handleSelect,
  handleDuplicate,
  onCreateFirst,
  onImportFirst,
}: {
  contentCount: number;
  groupsLength: number;
  query: string;
  filteredGroups: GroupDef[];
  rowIds: string[];
  sensors: SensorDescriptor<SensorOptions>[];
  handleDragEnd: (event: DragEndEvent) => void;
  groupOpen: (key: string) => boolean;
  toggleGroup: (key: string) => void;
  storeApi: EditorStoreApi;
  handleSelect: (id: string) => void;
  handleDuplicate: (id: string) => void;
  onCreateFirst: () => void;
  onImportFirst: () => void;
}) {
  const { t } = useTranslation("editor");
  const q = query.trim();

  if (contentCount === 0 && groupsLength === 1) {
    return (
      <Card className="p-8 text-center">
        <p className="mb-4 text-chrome-ink-3">{t("No sections yet")}</p>
        <div className="flex flex-col items-center gap-2">
          <Button variant="secondary" size="sm" onClick={onCreateFirst}>
            <Plus className="mr-2 h-4 w-4" />
            {t("Create your first section")}
          </Button>
          <Button variant="secondary" size="sm" onClick={onImportFirst}>
            <Plus className="mr-2 h-4 w-4" />
            {t("Import from JSON")}
          </Button>
        </div>
      </Card>
    );
  }

  if (q && filteredGroups.length === 0) {
    return (
      <div className="rounded-chrome-lg border border-chrome-line bg-chrome-surface p-6 text-center">
        <p className="text-sm text-chrome-ink-3">{t("No sections match “{{query}}”.", { query })}</p>
      </div>
    );
  }

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
      <SortableContext items={rowIds} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-1">
          {filteredGroups.map((g) => (
            <div key={g.key} className="mt-1.5">
              <GroupHeader group={g} open={groupOpen(g.key)} onToggle={() => { toggleGroup(g.key); }} />
              {groupOpen(g.key) && (
                <div className="mt-1 flex flex-col gap-0.5">
                  {g.sections.length === 0 ? (
                    <PanelNote className="px-2 py-1.5">
                      {g.key === "main"
                        ? t("No sections on the main page yet.")
                        : t("No sections yet — preview this page, then Add section.")}
                    </PanelNote>
                  ) : (
                    g.sections.map((s) => (
                      <SortableSectionRow
                        key={s.id}
                        section={s}
                        storeApi={storeApi}
                        relationship={
                          s.navigation_mode === "hidden" &&
                          s.hidden_location === "page" &&
                          !!s.page_slug
                            ? "hidden-url"
                            : s.navigation_mode === "submenu"
                              ? "child"
                              : undefined
                        }
                        onSelect={handleSelect}
                        onDuplicate={handleDuplicate}
                      />
                    ))
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}
