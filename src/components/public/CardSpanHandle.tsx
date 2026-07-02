/**
 * @file CardSpanHandle.tsx
 * @description Editor-preview-only handle on a card's right edge that resizes the
 * card between 1 and 2 grid slots (see `card_span`). Snaps rather than free-resizes.
 * Supports drag, click-to-toggle, and keyboard (←/→, Enter/Space). Never rendered
 * on the published/export site.
 */

import { useRef } from "react";
import { GripVertical } from "lucide-react";

interface CardSpanHandleProps {
  /** Current span in slots (1 or 2). */
  span: number;
  /** Column count of the row (3 or 4); a card may span up to 2 slots. */
  cols: number;
  /** Live feedback while dragging — parent applies the draft span class. */
  onPreview: (span: number) => void;
  /** Commit the final span (also clears any draft preview). */
  onCommit: (span: 1 | 2) => void;
}

const CLICK_SLOP_PX = 4;

export function CardSpanHandle({ span, cols, onPreview, onCommit }: CardSpanHandleProps) {
  const maxSpan = Math.min(2, cols);
  const drag = useRef<{ startX: number; startSpan: number; slotWidth: number; moved: boolean } | null>(null);

  const clamp = (n: number) => Math.max(1, Math.min(maxSpan, n)) as 1 | 2;

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const card = e.currentTarget.parentElement;
    const cardWidth = card?.getBoundingClientRect().width ?? 0;
    // The card currently occupies `span` slots, so one slot ≈ width / span.
    const slotWidth = span > 0 && cardWidth > 0 ? cardWidth / span : cardWidth;
    drag.current = { startX: e.clientX, startSpan: span, slotWidth, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    if (Math.abs(dx) > CLICK_SLOP_PX) d.moved = true;
    const target = d.slotWidth > 0 ? clamp(Math.round(d.startSpan + dx / d.slotWidth)) : d.startSpan;
    onPreview(target);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (!d) return;
    if (!d.moved) {
      // Treat a tap/click as a toggle between 1 and 2.
      onCommit(span >= maxSpan ? 1 : (maxSpan as 1 | 2));
      return;
    }
    const dx = e.clientX - d.startX;
    onCommit(d.slotWidth > 0 ? clamp(Math.round(d.startSpan + dx / d.slotWidth)) : (span as 1 | 2));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      onCommit(maxSpan as 1 | 2);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      onCommit(1);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onCommit(span >= maxSpan ? 1 : (maxSpan as 1 | 2));
    }
  };

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onKeyDown={handleKeyDown}
      onClick={(e) => { e.stopPropagation(); }}
      className="absolute top-1/2 right-0 z-30 -translate-y-1/2 translate-x-1/2 flex h-10 w-5 items-center justify-center rounded-full border border-primary/40 bg-primary/90 text-primary-foreground opacity-0 shadow-md transition-opacity cursor-col-resize touch-none group-hover:opacity-100 focus-visible:opacity-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      aria-label={span >= maxSpan ? "Shrink card to 1 column" : "Widen card to 2 columns"}
      title="Drag to resize card width"
    >
      <GripVertical className="h-3.5 w-3.5" />
    </button>
  );
}
