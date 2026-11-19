/**
 * @file ObjectRow.tsx
 * @description The shared list-level row for editor objects (pages, sections, blog
 * posts) — extracted from PagesPanel's local `PageRow` so all three object tabs share
 * one row. Grip · optional nesting arrow · 26px type tile · title + meta · optional
 * preview button · kebab menu. Selection is never colour alone (§3.4C): a surface
 * tint + stronger line + a 3px brand mark-v left edge + aria-current (never a fill);
 * hidden / disabled objects keep full contrast and get an `OFF` badge rather than
 * opacity. Relationship state is a 3px left border from chrome tokens.
 *
 * Presentational only: dnd-kit wiring (setNodeRef / transform style / drag listeners)
 * is passed in by the panel via `ref`, `style` and `dragHandleProps`.
 */

import { forwardRef, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { LucideIcon } from "lucide-react";
import {
  CornerDownRight,
  ExternalLink,
  GripVertical,
  IndentDecrease,
  IndentIncrease,
  MoreHorizontal,
} from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { BadgeTone } from "./PanelGroup";

// Per-level indent (px). MUST match PagesPanel's INDENT_WIDTH so drag-to-nest
// projection lines up with the rendered indentation. Kept small so a 5-deep tree
// (max 4 * 14 = 56px) still fits the narrow editor sidebar.
const INDENT_PX = 14;

const badgeTone: Record<BadgeTone, string> = {
  neutral: "bg-chrome-surface-3 text-chrome-ink-2",
  success: "bg-chrome-confirm-bg text-chrome-confirm",
  warning: "bg-chrome-warn-bg text-chrome-warn",
  danger: "bg-chrome-danger-bg text-chrome-danger",
  accent: "bg-chrome-accent-bg text-chrome-accent-ink",
};

/** Left-border relationship treatment (submenu child / hidden-on-own-URL). */
export type ObjectRowRelationship = "child" | "hidden-url";

export interface ObjectRowProps {
  icon: LucideIcon;
  /** Optional thumbnail image URL — replaces the icon tile when present. */
  thumbnail?: string;
  /**
   * Optional tile bg+ink classes (e.g. the section-category "six-tone code" from
   * `getSectionTileClass`). Replaces the default neutral chrome-accent tile. Leave unset
   * for neutral (pages/page-kind icons keep the accent tile — categories are for sections).
   */
  tileClassName?: string;
  title: string;
  meta?: string;
  /** Indent depth (nested rows). Renders a CornerDownRight + 18px/level margin. */
  depth?: number;
  /** Depth-ramp colour for this row's nesting level — fills the 26px type tile ONLY
   *  (bg + glyph ink), giving each level a distinct hue. `{ bg, ink }` are CSS colour
   *  values (typically `--chrome-depth-*` tokens). */
  levelColor?: { bg: string; ink: string };
  selected?: boolean;
  /** Hidden/disabled object — shows an OFF badge, keeps full contrast (no fade). */
  off?: boolean;
  /** Trailing state chip (LIVE / DRAFT / HOME …). */
  badge?: { label: string; tone?: BadgeTone };
  relationship?: ObjectRowRelationship;
  onSelect?: () => void;
  /** Keyboard reorder (⌘/Ctrl+↑) — the accessible alternative to dragging. */
  onMoveUp?: () => void;
  /** Keyboard reorder (⌘/Ctrl+↓). */
  onMoveDown?: () => void;
  /** Nest one level deeper (indent →). Renders an indent button when provided. */
  onIndent?: () => void;
  /** Un-nest one level (outdent ←). Renders an outdent button when provided. */
  onOutdent?: () => void;
  /** Disable the indent button (e.g. first child or at max depth). */
  canIndent?: boolean;
  /** Disable the outdent button (e.g. already at top level). */
  canOutdent?: boolean;
  /** When present, renders the ExternalLink preview button. */
  onPreview?: () => void;
  /** Kebab menu contents (rendered inside a Popover). Use <ObjectRowMenuItem>. */
  menu?: ReactNode;
  /** dnd-kit attributes + listeners for the grip handle. */
  dragHandleProps?: Record<string, unknown>;
  style?: CSSProperties;
  className?: string;
  /** Hide the grip when the list isn't reorderable. */
  hideGrip?: boolean;
}

export const ObjectRow = forwardRef<HTMLDivElement, ObjectRowProps>(function ObjectRow(
  {
    icon: Icon,
    thumbnail,
    tileClassName,
    title,
    meta,
    depth = 0,
    levelColor,
    selected,
    off,
    badge,
    relationship,
    onSelect,
    onMoveUp,
    onMoveDown,
    onIndent,
    onOutdent,
    canIndent,
    canOutdent,
    onPreview,
    menu,
    dragHandleProps,
    style,
    className,
    hideGrip,
  },
  ref,
) {
  const { t } = useTranslation("editor");
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      if (e.currentTarget === e.target) {
        e.preventDefault();
        onSelect?.();
      }
      return;
    }
    if (!(e.metaKey || e.ctrlKey)) return;
    if (e.key === "ArrowUp" && onMoveUp) {
      e.preventDefault();
      onMoveUp();
    } else if (e.key === "ArrowDown" && onMoveDown) {
      e.preventDefault();
      onMoveDown();
    }
  };

  return (
    <div
      ref={ref}
      style={{ ...style, marginLeft: depth > 0 ? depth * INDENT_PX : style?.marginLeft }}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      tabIndex={0}
      role="button"
      aria-current={selected || undefined}
      data-slot="object-row"
      data-selected={selected || undefined}
      className={cn(
        "group relative flex min-h-[48px] cursor-pointer items-center gap-2 rounded-chrome border py-1.5 pr-1.5 pl-1.5 transition-colors outline-none focus-visible:ring-3 focus-visible:ring-chrome-ring",
        // Selection is never colour alone (§3.4C): a surface tint + a stronger line +
        // a 3px brand mark-v left edge (the absolute strip below). Left padding is
        // bumped 3px so content doesn't shift under the strip. Focus stays on the
        // accent ring so the two cues remain legible when stacked.
        selected
          ? "border-chrome-line-strong bg-chrome-surface-2 pl-[calc(0.375rem+3px)]"
          : "border-transparent hover:bg-chrome-hover",
        relationship === "child" && "border-l-[3px] border-l-chrome-accent/50",
        relationship === "hidden-url" && "border-l-[3px] border-l-chrome-warn",
        className,
      )}
    >
      {selected && (
        <span
          aria-hidden
          className="chrome-mark-v pointer-events-none absolute inset-y-0 left-0 w-[3px] rounded-l-chrome"
        />
      )}
      {!hideGrip && (
        <span
          {...dragHandleProps}
          onClick={(e) => { e.stopPropagation(); }}
          className="inline-flex shrink-0 cursor-grab touch-none items-center justify-center text-chrome-ink-3/60 hover:text-chrome-ink-3 active:cursor-grabbing pointer-coarse:-my-2 pointer-coarse:h-11 pointer-coarse:w-9"
          title={t("Drag to reorder")}
        >
          <GripVertical className="size-4" />
        </span>
      )}
      {depth > 0 && (
        <CornerDownRight
          className="size-3.5 shrink-0 text-chrome-accent/60"
          style={levelColor ? { color: levelColor.ink } : undefined}
        />
      )}
      {thumbnail ? (
        <img
          src={thumbnail}
          alt=""
          className="size-[26px] shrink-0 rounded-[7px] object-cover"
        />
      ) : (
        <span
          className={cn(
            "flex size-[26px] shrink-0 items-center justify-center rounded-[7px]",
            // Depth level colour (Pages tree) wins via inline style; otherwise the
            // section-category tile class (Sections) or the default accent tile.
            levelColor ? undefined : (tileClassName ?? "bg-chrome-accent-bg text-chrome-accent"),
          )}
          style={levelColor ? { backgroundColor: levelColor.bg, color: levelColor.ink } : undefined}
        >
          <Icon className="size-3.5" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-[13px] font-semibold text-chrome-ink">{title}</div>
        {meta && (
          <div className="truncate text-[10.5px] text-chrome-ink-3">{meta}</div>
        )}
      </div>
      {off && (
        <span className="inline-flex h-[17px] shrink-0 items-center rounded-[5px] bg-chrome-surface-3 px-1.5 text-[9.5px] font-bold text-chrome-ink-2">
          {t("OFF")}
        </span>
      )}
      {badge && (
        <span
          className={cn(
            "inline-flex h-[17px] shrink-0 items-center rounded-[5px] px-1.5 text-[9.5px] font-bold",
            badgeTone[badge.tone ?? "neutral"],
          )}
        >
          {badge.label}
        </span>
      )}
      {onPreview && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onPreview();
          }}
          className="flex size-6 shrink-0 items-center justify-center rounded-chrome-sm text-chrome-ink-3 hover:bg-chrome-surface-3 hover:text-chrome-accent"
          aria-label={t("Open in preview")}
          title={t("Open in preview")}
        >
          <ExternalLink className="size-3.5" />
        </button>
      )}
      {/* Indent controls sit in a fixed slot just before the kebab so they line up
          across every row, whether or not the row has a preview link. */}
      {(onOutdent || onIndent) && (
        <span className="flex shrink-0 items-center">
          {onOutdent && (
            <button
              type="button"
              disabled={!canOutdent}
              onClick={(e) => {
                e.stopPropagation();
                onOutdent();
              }}
              className="flex size-6 items-center justify-center rounded-chrome-sm text-chrome-ink-3 hover:bg-chrome-surface-3 hover:text-chrome-accent disabled:pointer-events-none disabled:opacity-30"
              aria-label={t("Outdent (move out one level)")}
              title={t("Move out one level")}
            >
              <IndentDecrease className="size-3.5" />
            </button>
          )}
          {onIndent && (
            <button
              type="button"
              disabled={!canIndent}
              onClick={(e) => {
                e.stopPropagation();
                onIndent();
              }}
              className="flex size-6 items-center justify-center rounded-chrome-sm text-chrome-ink-3 hover:bg-chrome-surface-3 hover:text-chrome-accent disabled:pointer-events-none disabled:opacity-30"
              aria-label={t("Indent (nest one level deeper)")}
              title={t("Nest one level deeper")}
            >
              <IndentIncrease className="size-3.5" />
            </button>
          )}
        </span>
      )}
      {menu && (
        <Popover>
          <PopoverTrigger
            render={
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); }}
                className="flex size-6 shrink-0 items-center justify-center rounded-chrome-sm text-chrome-ink-3 hover:bg-chrome-surface-3 hover:text-chrome-ink"
                aria-label={t("Actions")}
              >
                <MoreHorizontal className="size-4" />
              </button>
            }
          />
          <PopoverContent
            align="end"
            className="w-44 p-1"
            onClick={(e) => { e.stopPropagation(); }}
          >
            {menu}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
});

/** A single kebab-menu action row for use inside <ObjectRow>'s `menu`. */
export function ObjectRowMenuItem({
  icon: Icon,
  children,
  onClick,
  destructive,
  disabled,
}: {
  icon: LucideIcon;
  children: ReactNode;
  onClick: () => void;
  destructive?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex w-full items-center gap-2 rounded-chrome-sm px-2.5 py-1.5 text-left text-[12.5px] transition-colors",
        "disabled:pointer-events-none disabled:opacity-50",
        destructive
          ? "text-chrome-danger hover:bg-chrome-danger-bg"
          : "text-chrome-ink hover:bg-chrome-hover",
      )}
    >
      <Icon className="size-3.5 shrink-0" />
      {children}
    </button>
  );
}
