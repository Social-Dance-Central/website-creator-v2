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
 * zundo-tracked `updatePage`. Delete is therefore IMMEDIATE and UNDOABLE — there
 * is deliberately NO confirmation dialog (Undo / the change-count status strip
 * cover it).
 *
 * Keyboard reorder mirrors ObjectRow's accessible-reorder pattern but on
 * Alt+↑ / Alt+↓ (ObjectRow uses ⌘/Ctrl+↑/↓), with a polite live-region
 * announcement. Chrome-only tokens throughout.
 */

import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { GripVertical, Plus, Trash2 } from "lucide-react";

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
}

export interface ChromeItemListProps<T> {
  items: T[];
  /** Stable React key for an item. */
  getKey: (item: T, index: number) => string;
  /** Move the item at `from` to `to` (both valid indices). */
  onReorder: (from: number, to: number) => void;
  /** Append a new item; the new row's first control is focused afterwards. */
  onAdd: () => void;
  /** Render one item's line-1 + line-2 content. */
  renderItem: (item: T, index: number) => ChromeItemRenderResult;
  /** Add-row label (default "Add link"). */
  addLabel?: string;
  /** Empty-state row label (e.g. "No links yet"). */
  emptyLabel: string;
}

interface ChromeItemProps {
  content: ChromeItemRenderResult;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  rowRef?: (el: HTMLLIElement | null) => void;
}

/** A single item row (line 1: grip · tile · name · delete; line 2: control). */
export function ChromeItem({ content, onMoveUp, onMoveDown, rowRef }: ChromeItemProps) {
  const { icon, name, control, label, onDelete } = content;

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
      className="border-b border-chrome-line-soft p-[8px_8px_9px_5px] transition-colors hover:bg-chrome-surface-2"
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          data-grip
          aria-label={`Reorder ${label}`}
          className="flex shrink-0 cursor-grab items-center justify-center rounded-chrome-sm text-chrome-ink-3 transition-colors outline-none hover:text-chrome-ink-2 focus-visible:ring-2 focus-visible:ring-chrome-ring active:cursor-grabbing"
        >
          <GripVertical className="h-4 w-[9px]" />
        </button>
        <span className="flex size-[22px] shrink-0 items-center justify-center rounded-[6px] bg-chrome-open text-chrome-accent [&_svg]:size-3.5">
          {icon}
        </span>
        <div className="flex min-w-0 flex-1 items-center">{name}</div>
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Remove ${label}`}
          className="ml-auto flex size-[26px] shrink-0 items-center justify-center rounded-chrome-sm text-chrome-ink-2 transition-colors outline-none hover:bg-chrome-danger-bg hover:text-chrome-danger focus-visible:bg-chrome-danger-bg focus-visible:text-chrome-danger focus-visible:ring-2 focus-visible:ring-chrome-ring"
        >
          <Trash2 className="size-4" />
        </button>
      </div>
      <div className="mt-1.5 ml-4">{control}</div>
    </li>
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
}: ChromeItemListProps<T>) {
  const [announcement, setAnnouncement] = useState("");
  const rowRefs = useRef<(HTMLLIElement | null)[]>([]);
  // After add/reorder, focus a control in the affected row once items re-render.
  const focusTargetRef = useRef<{ index: number; grip: boolean } | null>(null);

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

  const move = (from: number, dir: -1 | 1) => {
    const to = from + dir;
    if (to < 0 || to >= items.length) return;
    onReorder(from, to);
    setAnnouncement(
      `Moved ${rendered[from]?.content.label ?? ""} to position ${String(to + 1)} of ${String(items.length)}`,
    );
    focusTargetRef.current = { index: to, grip: true };
  };

  const add = () => {
    focusTargetRef.current = { index: items.length, grip: false };
    onAdd();
  };

  return (
    <>
      <ul className="list-none overflow-hidden rounded-[7px] border border-chrome-line">
        {rendered.length === 0 ? (
          <li className="flex h-[34px] items-center px-3 text-[12.5px] text-chrome-ink-3">
            {emptyLabel}
          </li>
        ) : (
          rendered.map(({ item, content }, i) => (
            <ChromeItem
              key={getKey(item, i)}
              content={content}
              onMoveUp={i > 0 ? () => { move(i, -1); } : undefined}
              onMoveDown={i < items.length - 1 ? () => { move(i, 1); } : undefined}
              rowRef={(el) => { rowRefs.current[i] = el; }}
            />
          ))
        )}
        <li>
          <button
            type="button"
            onClick={add}
            className="flex h-[34px] w-full items-center gap-1.5 px-3 text-[12.5px] font-semibold text-chrome-accent transition-colors outline-none hover:bg-chrome-surface-2 focus-visible:ring-2 focus-visible:ring-chrome-ring focus-visible:ring-inset"
          >
            <Plus className="size-3.5" />
            {addLabel}
          </button>
        </li>
      </ul>
      <div aria-live="polite" role="status" className="sr-only">
        {announcement}
      </div>
    </>
  );
}
