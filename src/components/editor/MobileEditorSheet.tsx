/**
 * @file MobileEditorSheet.tsx
 * @description Below the editor's desktop breakpoint the sidebar lives in a
 * bottom sheet DOCKED under the live preview (not a modal overlay), so the
 * preview stays visible and interactive while you edit. Drag the handle to
 * resize; it snaps to a few heights, and dragging it near the bottom closes it.
 * Rendered inside the [data-editor] root (no portal), so every --chrome-* token
 * applies.
 */
import { useRef, useState, type ReactNode, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

/** Sheet heights, as a fraction of the area below the toolbar. */
export const SHEET_SNAPS = [0.4, 0.6, 0.9] as const;
const SNAP_MIN = SHEET_SNAPS[0];
const SNAP_MAX = SHEET_SNAPS[2];
/** Default height when the sheet opens. */
export const SHEET_DEFAULT = 0.6;
/** Releasing a drag below this fraction closes the sheet. */
const CLOSE_BELOW = 0.22;
const MIN_FRACTION = 0.15;
const MAX_FRACTION = 0.95;

/** Nearest snap point to a dragged fraction. */
export function nearestSnap(fraction: number): number {
  return SHEET_SNAPS.reduce((best, s) => (Math.abs(s - fraction) < Math.abs(best - fraction) ? s : best));
}

interface MobileEditorSheetProps {
  /** Close the sheet (drag-to-dismiss). */
  onClose: () => void;
  /**
   * The area the sheet sits in (preview + sheet). Its height is the 100% the
   * snap fractions are measured against.
   */
  containerRef: React.RefObject<HTMLElement | null>;
  /** Called with true while a drag is in progress (the layout shields the preview iframe). */
  onDraggingChange?: (dragging: boolean) => void;
  children: ReactNode;
}

export function MobileEditorSheet({ onClose, containerRef, onDraggingChange, children }: MobileEditorSheetProps) {
  const { t } = useTranslation("editor");
  const [fraction, setFraction] = useState<number>(SHEET_DEFAULT);
  const [dragging, setDragging] = useState(false);
  // Pointer offset from the sheet's top edge at drag start, so the sheet doesn't
  // jump to put its edge under the finger.
  const grabOffset = useRef(0);

  const fractionAt = (clientY: number): number => {
    const box = containerRef.current?.getBoundingClientRect();
    if (!box || box.height <= 0) return fraction;
    const top = clientY - grabOffset.current;
    const f = (box.bottom - top) / box.height;
    return Math.min(MAX_FRACTION, Math.max(MIN_FRACTION, f));
  };

  // Pointer drag needs real layout (jsdom has none); verified in the browser.
  /* v8 ignore start */
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const box = containerRef.current?.getBoundingClientRect();
    if (box) grabOffset.current = e.clientY - (box.bottom - fraction * box.height);
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    onDraggingChange?.(true);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setFraction(fractionAt(e.clientY));
  };
  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    setDragging(false);
    onDraggingChange?.(false);
    const f = fractionAt(e.clientY);
    if (f < CLOSE_BELOW) {
      setFraction(SHEET_DEFAULT);
      onClose();
      return;
    }
    setFraction(nearestSnap(f));
  };
  /* v8 ignore end */

  // Keyboard: the handle is a separator; arrows step between snap points.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = SHEET_SNAPS.indexOf(nearestSnap(fraction) as (typeof SHEET_SNAPS)[number]);
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setFraction(SHEET_SNAPS[Math.min(SHEET_SNAPS.length - 1, i + 1)] ?? fraction);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (i <= 0) onClose();
      else setFraction(SHEET_SNAPS[i - 1] ?? fraction);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <section
      aria-label={t("Editor panel")}
      data-mobile-editor-sheet
      className={cn(
        "relative z-10 flex min-h-0 flex-col overflow-hidden rounded-t-2xl border-t border-chrome-line bg-chrome-surface shadow-[0_-8px_24px_rgba(0,0,0,0.12)]",
        !dragging && "transition-[flex-basis] duration-200 ease-out",
      )}
      style={{ flex: `0 0 ${(fraction * 100).toFixed(2)}%` }}
    >
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label={t("Resize editor panel")}
        aria-valuemin={Math.round(SNAP_MIN * 100)}
        aria-valuemax={Math.round(SNAP_MAX * 100)}
        aria-valuenow={Math.round(fraction * 100)}
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onKeyDown={onKeyDown}
        className="flex h-6 shrink-0 cursor-row-resize touch-none items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-chrome-ring"
      >
        <span aria-hidden className="h-1.5 w-10 rounded-full bg-chrome-line-strong" />
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}
