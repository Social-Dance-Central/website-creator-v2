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

import { useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { ArrowRight, CalendarDays } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Normalize any stored date string to the `YYYY-MM-DD` a native `<input type="date">`
 * requires, so a saved value restores into the picker regardless of how it was
 * stored. Handles ISO with a `T` separator (`2026-09-07T00:00:00.000Z`), a
 * Postgres-style space-separated timestamp (`2026-09-07 00:00:00+00`), and a bare
 * date (`2026-09-07`); returns `""` for empty or unparseable input. Callers used to
 * do `raw.split("T")[0]`, which left the whole string (an invalid date-input value,
 * so the picker rendered empty) for anything not `T`-separated.
 */
export function toDateInputValue(raw: string | null | undefined): string {
  if (!raw) return "";
  // Both ISO ('T') and Postgres (' ') timestamps start with the calendar date.
  const head = /^(\d{4}-\d{2}-\d{2})/.exec(raw);
  if (head) return head[1] ?? "";
  // Fallback: parse then format in UTC (slice avoids a local-timezone day shift).
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
}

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
 * One field-model date box. The native input carries the value + keyboard entry;
 * the empty-state label is a left overlay. Clicking the box body no longer force-
 * opens the picker — the calendar icon on the RIGHT is the single click affordance
 * that opens it (the native mm/dd/yyyy indicator is hidden in favour of that icon).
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
  const { t } = useTranslation("editor");
  const reactId = useId();
  const inputId = id ?? `date-${reactId}`;
  const inputRef = useRef<HTMLInputElement>(null);
  const empty = !value;

  const openPicker = () => {
    // showPicker() needs a user gesture (the icon click provides it); guard for
    // older browsers where it throws.
    try { inputRef.current?.showPicker(); } catch { /* not supported */ }
  };

  return (
    <div className={cn("relative min-w-0 flex-1", className)}>
      <input
        ref={inputRef}
        id={inputId}
        type="date"
        value={value}
        min={min}
        max={max}
        onChange={(e) => { onChange(e.target.value); }}
        aria-label={t(label)}
        data-empty={empty || undefined}
        className={cn(
          // pr-9 clears the calendar-icon button on the right.
          "peer h-[var(--chrome-control-h)] w-full rounded-[var(--chrome-control-r)] border border-chrome-line bg-transparent pr-9 pointer-coarse:pr-12 pl-[var(--chrome-control-px)]",
          "text-[13px] tabular-nums text-chrome-ink outline-none transition-colors",
          "hover:border-chrome-line-strong focus-visible:border-chrome-accent focus-visible:ring-3 focus-visible:ring-chrome-ring",
          // While empty, hide the browser's mm/dd/yyyy mask (transparent text) so the
          // "Add start/end" overlay stands alone; focusing/typing/picking shows it.
          "data-[empty]:text-transparent focus:text-chrome-ink",
          // Hide the native picker indicator — the icon button below is the only
          // open affordance, and the box body no longer hijacks every click.
          "[&::-webkit-calendar-picker-indicator]:hidden",
        )}
      />
      {empty && (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 left-[var(--chrome-control-px)] flex items-center text-[13px] text-chrome-ink-3 peer-focus:hidden"
        >
          {t(placeholder)}
        </span>
      )}
      {/* The single open affordance: a calendar icon on the right. Not a tab stop
          (the native input handles keyboard entry + its own picker shortcut). */}
      <button
        type="button"
        tabIndex={-1}
        onClick={openPicker}
        aria-label={t("Open {{label}} calendar", { label: t(label) })}
        className="absolute inset-y-0 right-0 flex items-center pr-[10px] pl-1 pointer-coarse:px-3 text-chrome-ink-3 outline-none transition-colors hover:text-chrome-ink-2"
      >
        <CalendarDays aria-hidden className="size-4" />
      </button>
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
