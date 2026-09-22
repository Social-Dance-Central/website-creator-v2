/**
 * @file SortableSectionRow.tsx
 * @description Hosts the per-row `useSortable` hook and renders the shared
 * <ObjectRow> for a content section in the Sections tab list.
 */
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Trash2, Copy, ArrowUpToLine, ArrowDownToLine, Eye, EyeOff } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { CSSProperties } from "react";
import { ObjectRow, ObjectRowMenuItem, type ObjectRowRelationship } from "@/components/editor/shared/ObjectRow";
import { getSectionTypeIcon, getSectionTypeLabel } from "@/components/editor/panels/sectionTypeIcon";
import { getSectionTileClass } from "@/components/editor/panels/sectionVisual";
import { LAYOUT_LABELS } from "@/lib/section-layout-matrix";
import type { EditorStoreApi } from "@/store";
import type { Section } from "@/types";
import { moveByOne, moveTo } from "./section-order";

export function SortableSectionRow({
  section,
  storeApi,
  relationship,
  onSelect,
  onDuplicate,
}: {
  section: Section;
  storeApi: EditorStoreApi;
  relationship?: ObjectRowRelationship;
  onSelect: (id: string) => void;
  onDuplicate: (id: string) => void;
}) {
  const { t } = useTranslation("editor");
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: section.id,
  });
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const typeLabel = getSectionTypeLabel(section.type);
  const isHiddenOnPage =
    section.navigation_mode === "hidden" &&
    section.hidden_location === "page" &&
    !!section.page_slug;
  const layoutLabel = LAYOUT_LABELS[section.layout] ?? t("Card");
  const meta = `${typeLabel} · ${layoutLabel}${
    isHiddenOnPage ? ` · /${section.page_slug ?? ""}` : ""
  }`;

  return (
    <ObjectRow
      ref={setNodeRef}
      icon={getSectionTypeIcon(section.type)}
      tileClassName={getSectionTileClass(section.type)}
      title={section.label || typeLabel}
      meta={meta}
      off={!section.show}
      relationship={relationship}
      style={style}
      dragHandleProps={{ ...attributes, ...listeners }}
      onSelect={() => { onSelect(section.id); }}
      onMoveUp={() => { moveByOne(storeApi, section.id, -1); }}
      onMoveDown={() => { moveByOne(storeApi, section.id, 1); }}
      menu={
        <>
          <ObjectRowMenuItem
            icon={section.show ? EyeOff : Eye}
            onClick={() => { storeApi.getState().toggleSectionVisibility(section.id); }}
          >
            {section.show ? t("Hide") : t("Show")}
          </ObjectRowMenuItem>
          <ObjectRowMenuItem
            icon={Copy}
            onClick={() => { onDuplicate(section.id); }}
          >
            {t("Duplicate")}
          </ObjectRowMenuItem>
          <ObjectRowMenuItem
            icon={ArrowUpToLine}
            onClick={() => { moveTo(storeApi, section.id, "top"); }}
          >
            {t("Move to top")}
          </ObjectRowMenuItem>
          <ObjectRowMenuItem
            icon={ArrowDownToLine}
            onClick={() => { moveTo(storeApi, section.id, "bottom"); }}
          >
            {t("Move to bottom")}
          </ObjectRowMenuItem>
          <div className="my-1 h-px bg-chrome-line" />
          <ObjectRowMenuItem
            icon={Trash2}
            destructive
            onClick={() => { storeApi.getState().removeSection(section.id); }}
          >
            {t("Delete")}
          </ObjectRowMenuItem>
        </>
      }
    />
  );
}
