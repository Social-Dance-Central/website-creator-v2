/**
 * @file ChromeItemList.tsx
 * @description One repeatable-list control for the editor sidebar — the shared
 * shape behind social links and footer links (board 18c / §3.5). Replaces the
 * old "eight boxes + saturated red trash + floating Add pill" pattern with a
 * single bordered block: each item is one hoverable row (grip · 22px type tile ·
 * name/selector · delete) with a second line for its URL / target control, an
 * inline "Add" row as the last child, and an empty-state row — all inside one
 * `rounded-[7px]` border so the block reads as one thing.
 *
 * Presentation-only: every mutation is delegated to the consumer via `onReorder`
 * / `onAdd` / the per-item `onDelete`, which the callers route through the store's
 * `updatePage` (one undoable Y.Doc transaction). Delete is therefore IMMEDIATE and
 * UNDOABLE — there is deliberately NO confirmation dialog (Undo covers it).
 *
 * Reorder (when `reorderable`, the default) works two ways on the grip, both
 * routed through `onReorder(from, to)`:
 *  - mouse/touch drag via dnd-kit (PointerSensor, 8px activation so a plain click
 *    still focuses the grip), and
 *  - Alt+↑ / Alt+↓ keyboard move (mirrors ObjectRow, which uses ⌘/Ctrl+↑/↓), with
 *    a polite live-region announcement.
 * Chrome-only tokens throughout.
 */

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useTranslation } from "react-i18next";
import { GripVertical, Plus, Trash2 } from "lucide-react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/** The per-row content the consumer supplies for one item. */
export interface ChromeItemRenderResult {
  /** Icon placed inside the 22px type tile. */
  icon: ReactNode;
  /** The name control — plain text, an inline `Input`, or a `Select` (its own chevron). */
  name: ReactNode;
  /** Line-2 control region (e.g. the URL `Input`, or a type select + target). */
  control: ReactNode;
  /** Human name of the item, used in the delete `aria-label` + reorder announcement. */
  label: string;
  /** Immediate, undoable delete (no dialog). */
  onDelete: () => void;
  /** Whether this row shows a delete bin. Default true; set false for a fixed row
   *  that can never be removed (e.g. an always-present main item). */
  deletable?: boolean;
}

export interface ChromeItemListProps<T> {
  items: T[];
  /** Stable React key for an item (also the dnd-kit sortable id). */
  getKey: (item: T, index: number) => string;
  /** Move the item at `from` to `to` (both valid indices). Required when reorderable.
   *  Must be a full array-move (splice), not an adjacent swap, so drag across
   *  multiple positions lands correctly. */
  onReorder?: (from: number, to: number) => void;
  /** Append a new item; the new row's first control is focused afterwards. */
  onAdd: () => void;
  /** Render one item's line-1 + line-2 content. */
  renderItem: (item: T, index: number) => ChromeItemRenderResult;
  /** Add-row label (default "Add link"). */
  addLabel?: string;
  /** Empty-state row label (e.g. "No links yet"). */
  emptyLabel: string;
  /** Show drag grip + drag/keyboard move. Default true; set false for a fixed-order
   *  list (e.g. the CTA buttons, whose slots have a semantic order). */
  reorderable?: boolean;
  /** Show the Add row. Default true; set false to hide it (e.g. at a max count). */
  canAdd?: boolean;
}

interface ChromeItemProps {
  content: ChromeItemRenderResult;
  reorderable: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  /** li ref (composed with the dnd-kit sortable node ref when draggable). */
  rowRef?: (el: HTMLLIElement | null) => void;
  /** Inline style for the li (dnd-kit transform/transition while dragging). */
  style?: CSSProperties;
  isDragging?: boolean;
  /** Spread on the grip button — dnd-kit drag listeners + a11y attributes. */
  dragHandleProps?: Record<string, unknown>;
  /** dnd-kit activator ref for the grip (the drag handle). */
  setActivatorNodeRef?: (el: HTMLElement | null) => void;
}

/** A single item row (line 1: grip · tile · name · delete; line 2: control). */
export function ChromeItem({
  content,
  reorderable,
  onMoveUp,
  onMoveDown,
  rowRef,
  style,
  isDragging,
  dragHandleProps,
  setActivatorNodeRef,
}: ChromeItemProps) {
  const { t } = useTranslation("editor");
  const { icon, name, control, label, onDelete, deletable = true } = content;

  const onKeyDown = (e: KeyboardEvent<HTMLLIElement>) => {
    if (!e.altKey) return;
    if (e.key === "ArrowUp" && onMoveUp) {
      e.preventDefault();
      onMoveUp();
    } else if (e.key === "ArrowDown" && onMoveDown) {
      e.preventDefault();
      onMoveDown();
    }
  };

  return (
    <li
      ref={rowRef}
      onKeyDown={onKeyDown}
      style={style}
      className={cn(
        "border-b border-chrome-line-soft p-[8px_8px_9px_5px]",
        isDragging && "relative z-10 bg-chrome-surface-2 shadow-chrome-2",
      )}
    >
      <div className="flex items-center gap-2">
        {reorderable && (
          <button
            type="button"
            data-grip
            ref={setActivatorNodeRef}
            aria-label={t("Reorder {{label}}", { label })}
            {...dragHandleProps}
            className="flex shrink-0 cursor-grab items-center justify-center rounded-chrome-sm text-chrome-ink-3 transition-colors outline-none hover:text-chrome-ink-2 focus-visible:ring-2 focus-visible:ring-chrome-ring active:cursor-grabbing touch-none pointer-coarse:h-11 pointer-coarse:w-9"
          >
            <GripVertical className="h-4 w-[9px]" />
          </button>
        )}
        <span className="flex size-[22px] shrink-0 items-center justify-center rounded-[6px] bg-chrome-accent-bg text-chrome-accent [&_svg]:size-3.5">
          {icon}
        </span>
        <div className="flex min-w-0 flex-1 items-center">{name}</div>
        {deletable && (
          <button
            type="button"
            onClick={onDelete}
            aria-label={t("Remove {{label}}", { label })}
            className="ml-auto flex size-[26px] shrink-0 items-center justify-center rounded-chrome-sm text-chrome-danger transition-colors outline-none hover:bg-chrome-danger-bg focus-visible:bg-chrome-danger-bg focus-visible:ring-2 focus-visible:ring-chrome-ring"
          >
            <Trash2 className="size-4" />
          </button>
        )}
      </div>
      {control != null && <div className="mt-1.5 ml-4">{control}</div>}
    </li>
  );
}

/** Sortable wrapper: wires one row to dnd-kit and forwards the drag handle to the grip. */
function SortableChromeItem({
  id,
  content,
  onMoveUp,
  onMoveDown,
  rowRef,
}: {
  id: string;
  content: ChromeItemRenderResult;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  rowRef?: (el: HTMLLIElement | null) => void;
}) {
  const {
    setNodeRef,
    setActivatorNodeRef,
    attributes,
    listeners,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  return (
    <ChromeItem
      content={content}
      reorderable
      onMoveUp={onMoveUp}
      onMoveDown={onMoveDown}
      rowRef={(el) => {
        setNodeRef(el);
        rowRef?.(el);
      }}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      isDragging={isDragging}
      dragHandleProps={{ ...attributes, ...listeners }}
      setActivatorNodeRef={setActivatorNodeRef}
    />
  );
}

/**
 * Generic repeatable-list control. `T` is the item shape; the consumer owns the
 * data + mutations and supplies per-row content through `renderItem`.
 */
export function ChromeItemList<T>({
  items,
  getKey,
  onReorder,
  onAdd,
  renderItem,
  addLabel = "Add link",
  emptyLabel,
  reorderable = true,
  canAdd = true,
}: ChromeItemListProps<T>) {
  const { t } = useTranslation("editor");
  const [announcement, setAnnouncement] = useState("");
  const rowRefs = useRef<(HTMLLIElement | null)[]>([]);
  // After add/keyboard-reorder, focus a control in the affected row once items re-render.
  const focusTargetRef = useRef<{ index: number; grip: boolean } | null>(null);
  // 8px activation distance so a plain click on the grip still focuses it (for the
  // Alt+↑/↓ keyboard path) instead of starting a drag.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  useEffect(() => {
    const target = focusTargetRef.current;
    if (!target) return;
    focusTargetRef.current = null;
    const row = rowRefs.current[target.index];
    if (!row) return;
    if (target.grip) {
      row.querySelector<HTMLElement>("[data-grip]")?.focus();
    } else {
      row
        .querySelector<HTMLElement>(
          "input, textarea, select, [role=combobox], [role=textbox]",
        )
        ?.focus();
    }
  }, [items]);

  const rendered = items.map((item, i) => ({ item, content: renderItem(item, i) }));
  const ids = rendered.map(({ item }, i) => getKey(item, i));

  const move = (from: number, dir: -1 | 1) => {
    const to = from + dir;
    if (to < 0 || to >= items.length) return;
    onReorder?.(from, to);
    setAnnouncement(
      t("Moved {{label}} to position {{to}} of {{total}}", {
        label: rendered[from]?.content.label ?? "",
        to: to + 1,
        total: items.length,
      }),
    );
    focusTargetRef.current = { index: to, grip: true };
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0) return;
    onReorder?.(from, to);
    // Drag announcements come from dnd-kit's own live region; our polite region
    // is only for the Alt+↑/↓ keyboard path (see `move`).
  };

  const add = () => {
    focusTargetRef.current = { index: items.length, grip: false };
    onAdd();
  };

  const rows =
    reorderable ? (
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          {rendered.map(({ item, content }, i) => (
            <SortableChromeItem
              key={getKey(item, i)}
              id={getKey(item, i)}
              content={content}
              onMoveUp={i > 0 ? () => { move(i, -1); } : undefined}
              onMoveDown={i < items.length - 1 ? () => { move(i, 1); } : undefined}
              rowRef={(el) => { rowRefs.current[i] = el; }}
            />
          ))}
        </SortableContext>
      </DndContext>
    ) : (
      rendered.map(({ item, content }, i) => (
        <ChromeItem
          key={getKey(item, i)}
          content={content}
          reorderable={false}
          rowRef={(el) => { rowRefs.current[i] = el; }}
        />
      ))
    );

  return (
    <>
      <ul className="list-none overflow-hidden rounded-[7px] border border-chrome-line">
        {rendered.length === 0 ? (
          <li className="flex h-[34px] items-center px-3 text-[12.5px] text-chrome-ink-3">
            {emptyLabel}
          </li>
        ) : (
          rows
        )}
        {/* Add is a real button (not a full-width text row) sitting in the same
            last-row slot of the list. Hidden when the list is at its max (canAdd). */}
        {canAdd && (
          <li className="p-2">
            <Button type="button" variant="secondary" size="sm" onClick={add} className="gap-1.5">
              <Plus className="size-3.5" />
              {t(addLabel)}
            </Button>
          </li>
        )}
      </ul>
      <div aria-live="polite" role="status" className="sr-only">
        {announcement}
      </div>
    </>
  );
}
