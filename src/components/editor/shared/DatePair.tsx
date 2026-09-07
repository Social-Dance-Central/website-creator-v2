/**
 * @file DatePair.tsx
 * @description The field-model date control (§9.3). Replaces the raw
 * `<input type="date">` — whose `mm/dd/yyyy` mask and browser calendar button are
 * the single most "unstyled" element in the editor — with a quiet 34px field-model
 * box. A real native date input still sits underneath (so the OS date picker,
 * keyboard entry and accessibility all keep working), but when the field is empty
 * we paint an "Add start" / "Add end" affordance over the mask instead of showing
 * `mm/dd/yyyy`. `DatePair` composes two boxes with a `→` between; `DateBox` is the
 * single-date primitive (used by Countdown). Chrome-only tokens.
 *
 * Value contract: `value` is a `YYYY-MM-DD` string (or "" when unset); `onChange`
 * emits the same. Callers map to/from their stored ISO timestamp.
 */

import { useId } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

export interface DateBoxProps {
  value: string;
  onChange: (value: string) => void;
  /** Accessible label (visually provided by the surrounding FieldRow/eyebrow). */
  label: string;
  /** Shown over the empty field instead of the browser's `mm/dd/yyyy`. */
  placeholder?: string;
  id?: string;
  min?: string;
  max?: string;
  className?: string;
}

/**
 * One field-model date box. The native input is transparent-but-present; the
 * empty-state label is an overlay, so nothing about date entry changes.
 */
export function DateBox({
  value,
  onChange,
  label,
  placeholder = "Add date",
  id,
  min,
  max,
  className,
}: DateBoxProps) {
  const reactId = useId();
  const inputId = id ?? `date-${reactId}`;
  const empty = !value;

  return (
    <div className={cn("relative min-w-0 flex-1", className)}>
      <input
        id={inputId}
        type="date"
        value={value}
        min={min}
        max={max}
        onChange={(e) => { onChange(e.target.value); }}
        // Open the native calendar picker on a click anywhere in the box (not just
        // the tiny indicator) — restores the "dropdown" affordance that the quiet
        // field-model styling made hard to find. showPicker() needs the user
        // gesture a click provides; guard for older browsers.
        onClick={(e) => {
          // try/catch covers older browsers without showPicker (throws TypeError).
          try { e.currentTarget.showPicker(); } catch { /* not supported / not activated */ }
        }}
        aria-label={label}
        data-empty={empty || undefined}
        className={cn(
          "peer h-[var(--chrome-control-h)] w-full cursor-pointer rounded-[var(--chrome-control-r)] border border-chrome-line bg-transparent px-[var(--chrome-control-px)]",
          "text-[13px] tabular-nums text-chrome-ink outline-none transition-colors",
          "hover:border-chrome-line-strong focus-visible:border-chrome-accent focus-visible:ring-3 focus-visible:ring-chrome-ring",
          // While empty, make the browser's mm/dd/yyyy mask invisible (transparent
          // text) so the "Add start/end" overlay stands alone; focusing/typing/
          // picking clears `empty` and the real value shows. The calendar-picker
          // indicator is an icon (not text), kept fully visible so the dropdown is
          // obviously there.
          "data-[empty]:text-transparent focus:text-chrome-ink",
          "[&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-70 [&::-webkit-calendar-picker-indicator]:hover:opacity-100",
        )}
      />
      {empty && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-[var(--chrome-control-px)] flex items-center text-[13px] text-chrome-ink-3 peer-focus:hidden"
        >
          {placeholder}
        </span>
      )}
    </div>
  );
}

export interface DatePairProps {
  start: { value: string; onChange: (value: string) => void };
  end: { value: string; onChange: (value: string) => void };
  /** Accessible labels for each box. Defaults to Start/End date. */
  startLabel?: string;
  endLabel?: string;
  className?: string;
}

/** Two date boxes with an arrow between — the canonical start→end range control. */
export function DatePair({
  start,
  end,
  startLabel = "Start date",
  endLabel = "End date",
  className,
}: DatePairProps) {
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <DateBox
        value={start.value}
        onChange={start.onChange}
        label={startLabel}
        placeholder="Add start"
        max={end.value || undefined}
      />
      <ArrowRight aria-hidden className="size-3.5 shrink-0 text-chrome-ink-3" />
      <DateBox
        value={end.value}
        onChange={end.onChange}
        label={endLabel}
        placeholder="Add end"
        min={start.value || undefined}
      />
    </div>
  );
}
