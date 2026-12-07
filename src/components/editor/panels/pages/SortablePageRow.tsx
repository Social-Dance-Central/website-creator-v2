/**
 * @file SortablePageRow.tsx
 * @description Hosts the per-row `useSortable` hook and renders the shared
 * <ObjectRow> for a page node in the Pages tab list.
 *
 * While dragging, the active row previews its PROJECTED depth (`dragDepth`) so you
 * can see which level it will land at (L1…L5) before releasing. The drag transform
 * lives on an OUTER wrapper (the element dnd-kit measures), while the indentation
 * lives on the INNER <ObjectRow> — so changing the previewed depth never moves the
 * measured box, which is what previously fought dnd-kit's transform and flickered.
 * A row of the other list being dragged over this one draws an insertion line on
 * that wrapper (`dropEdge`).
 */
import { memo, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Copy, Trash2, ArrowUpToLine, ArrowDownToLine, Eye, EyeOff } from "lucide-react";
import { ObjectRow, ObjectRowMenuItem } from "@/components/editor/shared/ObjectRow";
import { useUIStore } from "@/store";
import type { EditorStoreApi } from "@/store";
import type { Section } from "@/types";
import { levelTileFor, moveTo, pageRowPresentation } from "./page-node-presentation";
import { PageDeleteDialog } from "./PageDeleteDialog";

export const SortablePageRow = memo(function SortablePageRow({
  node,
  attachedCount,
  depth,
  dragDepth,
  dropEdge,
  colorByLevel,
  off,
  canIndent,
  canOutdent,
  storeApi,
  onSelect,
  onIndent,
  onOutdent,
  onDuplicate,
}: {
  node: Section;
  attachedCount: number;
  depth: number;
  /** Projected depth while this row is the one being dragged (overrides `depth`). */
  dragDepth?: number;
  /** A row dragged from the other list lands just above ("before") or below this one. */
  dropEdge?: "before" | "after";
  /** Colour the row by its nesting level (nav tree only, not the flat hidden list). */
  colorByLevel?: boolean;
  /** Not published: hidden itself or nested under a hidden page (OFF badge). */
  off?: boolean;
  /** Indent controls — omitted for the flat "hidden pages" list (no nesting there). */
  canIndent?: boolean;
  canOutdent?: boolean;
  storeApi: EditorStoreApi;
  onSelect: (id: string) => void;
  onIndent?: (id: string) => void;
  onOutdent?: (id: string) => void;
  onDuplicate: (id: string) => void;
}) {
  const { t } = useTranslation("editor");
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: node.id,
  });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const wrapperStyle: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };
  const effectiveDepth = dragDepth ?? depth;
  const hidden = !node.show;

  const { icon: KindIcon, meta, title, hasUrl } = pageRowPresentation(node, attachedCount);

  return (
    <div
      ref={setNodeRef}
      style={wrapperStyle}
      // The line where a row dragged from the other list will land.
      className={
        dropEdge === "before"
          ? "shadow-[0_-2px_0_0_var(--chrome-accent)]"
          : dropEdge === "after"
            ? "shadow-[0_2px_0_0_var(--chrome-accent)]"
            : undefined
      }
    >
    <ObjectRow
      icon={KindIcon}
      title={title}
      meta={meta}
      depth={effectiveDepth}
      levelColor={colorByLevel ? levelTileFor(effectiveDepth) : undefined}
      off={off}
      // While dragging, this in-list row becomes the PREDICTED-LOCATION ghost (2nd
      // shadow): dashed accent outline, faded, indented to the projected level. The
      // floating clone (DragOverlay) is the 1st shadow that follows the cursor.
      className={
        isDragging
          ? "border-dashed !border-chrome-line-strong opacity-60"
          : undefined
      }
      dragHandleProps={{ ...attributes, ...listeners }}
      onSelect={() => { onSelect(node.id); }}
      onIndent={onIndent ? () => { onIndent(node.id); } : undefined}
      onOutdent={onOutdent ? () => { onOutdent(node.id); } : undefined}
      canIndent={canIndent}
      canOutdent={canOutdent}
      onPreview={
        hasUrl && node.page_slug
          ? () => { useUIStore.getState().setPreviewSlug(node.page_slug ?? null); }
          : undefined
      }
      menu={
        <>
          <ObjectRowMenuItem
            icon={ArrowUpToLine}
            onClick={() => { moveTo(storeApi, node.id, "top"); }}
          >
            {t("Move to top")}
          </ObjectRowMenuItem>
          <ObjectRowMenuItem
            icon={ArrowDownToLine}
            onClick={() => { moveTo(storeApi, node.id, "bottom"); }}
          >
            {t("Move to bottom")}
          </ObjectRowMenuItem>
          <ObjectRowMenuItem
            icon={Copy}
            onClick={() => { onDuplicate(node.id); }}
          >
            {t("Duplicate")}
          </ObjectRowMenuItem>
          {/* Hidden = not published: left out of the export with its nested pages. */}
          <ObjectRowMenuItem
            icon={hidden ? Eye : EyeOff}
            onClick={() => { storeApi.getState().updateSection(node.id, { show: hidden }); }}
          >
            {hidden ? t("Show") : t("Hide")}
          </ObjectRowMenuItem>
          <div className="my-1 h-px bg-chrome-line" />
          <ObjectRowMenuItem
            icon={Trash2}
            destructive
            onClick={() => { setConfirmOpen(true); }}
          >
            {t("Delete")}
          </ObjectRowMenuItem>
        </>
      }
    />
    <PageDeleteDialog
      open={confirmOpen}
      onOpenChange={setConfirmOpen}
      label={node.label}
      attachedCount={attachedCount}
      onDelete={(deleteSections) => { storeApi.getState().deletePageNode(node.id, deleteSections); }}
    />
    </div>
  );
});
