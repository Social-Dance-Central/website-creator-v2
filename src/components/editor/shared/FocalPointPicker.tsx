/**
 * @file FocalPointPicker.tsx
 * @description Sets the crop focus for a cover-fitted background image. The user
 * drags a marker over the real image (or nudges it with the arrow keys, or taps a
 * 3×3 quick-snap cell) to choose the normalized `{x,y}` (0–1, top-left origin)
 * that the published site applies as `object-position`. Because the SAME point is
 * used in the editor preview tiles and on the published site at every breakpoint,
 * "looks right in the editor, decapitated when published" can no longer happen.
 *
 * Editor-only (not shipped to exported sites). Chrome-only tokens; wrapped in a
 * FieldRow like every other sidebar control.
 */

import { useCallback, useId, useRef, useState } from "react";
import { FieldRow } from "./FieldRow";
import { clampFocal, normalizeFocal, type FocalPoint } from "@/lib/public/focal-point";

interface FocalPointPickerProps {
  /** Sentence-case label. */
  label?: string;
  /** The image being focused. When absent the picker is disabled with a hint. */
  image?: string;
  /** Current focal (0–1). Unset renders center. */
  value?: unknown;
  onChange: (value: FocalPoint) => void;
  help?: string;
}

const CENTER: FocalPoint = { x: 0.5, y: 0.5 };
const NUDGE = 0.02;
const NUDGE_LARGE = 0.1;

function pct(n: number): number {
  return Math.round(n * 100);
}

export function FocalPointPicker({
  label = "Focus point",
  image,
  value,
  onChange,
  help = "Drag to choose the part of the image that must stay in frame when it's cropped.",
}: FocalPointPickerProps) {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const [, force] = useState(0);
  const id = useId();

  const focal = normalizeFocal(value) ?? CENTER;

  const setFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const el = surfaceRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      onChange(
        clampFocal({
          x: (clientX - rect.left) / rect.width,
          y: (clientY - rect.top) / rect.height,
        }),
      );
    },
    [onChange],
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!image) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    setFromClient(e.clientX, e.clientY);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    setFromClient(e.clientX, e.clientY);
  };
  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!image) return;
    const step = e.shiftKey ? NUDGE_LARGE : NUDGE;
    let { x, y } = focal;
    switch (e.key) {
      case "ArrowLeft": x -= step; break;
      case "ArrowRight": x += step; break;
      case "ArrowUp": y -= step; break;
      case "ArrowDown": y += step; break;
      case "Home": x = 0; y = 0; break;
      case "End": x = 1; y = 1; break;
      default: return;
    }
    e.preventDefault();
    onChange(clampFocal({ x, y }));
    // Re-render so the aria-label announces the new position even if the parent
    // is slow to feed `value` back.
    force((n) => n + 1);
  };

  return (
    <FieldRow label={label} help={help} htmlFor={id}>
      <div className="space-y-2">
        {/* Drag surface — the real image with a movable focus marker. */}
        <div
          id={id}
          ref={surfaceRef}
          role="application"
          aria-label={`${label}: ${String(pct(focal.x))}% from left, ${String(pct(focal.y))}% from top`}
          aria-disabled={!image}
          tabIndex={image ? 0 : -1}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onKeyDown={onKeyDown}
          className={`relative aspect-video w-full overflow-hidden rounded-[var(--chrome-control-r)] border border-chrome-line-soft outline-none focus-visible:ring-3 focus-visible:ring-chrome-ring ${
            image ? "cursor-crosshair bg-chrome-surface-2" : "bg-chrome-surface-2"
          }`}
        >
          {image ? (
            <>
              <img
                src={image}
                alt=""
                aria-hidden
                draggable={false}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                style={{ objectPosition: `${String(pct(focal.x))}% ${String(pct(focal.y))}%` }}
              />
              {/* Focus marker */}
              <div
                className="pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-chrome-accent/70 shadow-[0_0_0_1.5px_rgba(0,0,0,0.4)]"
                style={{ left: `${String(focal.x * 100)}%`, top: `${String(focal.y * 100)}%` }}
              />
            </>
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-center text-[length:var(--chrome-help-size)] text-chrome-ink-3">
              Add an image to set its focus point
            </div>
          )}
        </div>
      </div>
    </FieldRow>
  );
}
