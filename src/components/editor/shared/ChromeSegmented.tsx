/**
 * @file ChromeSegmented.tsx
 * @description The one segmented picker for the editor (control-set §3.3). 26px
 * tall so it rides the label row via `FieldRow`'s `action` slot — it changes what
 * the control below *is* (e.g. Upload | URL) without changing its height. Active
 * segment is `--chrome-surface` with a 1px `--chrome-line` border (11px/600);
 * inactive is transparent (11px `--chrome-ink-2`). It is a real `role="radiogroup"`
 * with one tab stop and arrow-key navigation (§5). Chrome-only tokens.
 */

import { useRef } from "react";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

export interface ChromeSegmentedProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Accessible name for the group (e.g. "Image source"). */
  ariaLabel: string;
  className?: string;
  /** "soft" (default) = white bordered bar, active = the soft display-blue tint
   *  (`--chrome-accent-bg`), quiet on the eye. "pill" = the original grey track with
   *  a white active chip (kept for Upload | URL, to match the hero uploader). */
  variant?: "soft" | "pill";
}

export function ChromeSegmented<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
  variant = "soft",
}: ChromeSegmentedProps<T>) {
  const ref = useRef<HTMLDivElement>(null);

  const move = (dir: 1 | -1) => {
    const idx = options.findIndex((o) => o.value === value);
    const next = options[(idx + dir + options.length) % options.length];
    if (next) {
      onChange(next.value);
      // Move focus to the newly-selected radio (roving tabindex).
      requestAnimationFrame(() => {
        ref.current
          ?.querySelector<HTMLButtonElement>(`[data-value="${next.value}"]`)
          ?.focus();
      });
    }
  };

  return (
    <div
      ref={ref}
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        // `w-fit` stops FieldRow's flex-column from stretching it to fill the line.
        "inline-flex h-[26px] w-fit items-center",
        variant === "pill"
          ? "gap-0.5 rounded-[7px] bg-chrome-surface-3 p-[2px]"
          : "overflow-hidden rounded-chrome-sm border border-chrome-line",
        className,
      )}
    >
      {options.map((o, i) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            data-value={o.value}
            tabIndex={active ? 0 : -1}
            onClick={() => { onChange(o.value); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); move(1); }
              else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); move(-1); }
            }}
            className={
              variant === "pill"
                ? cn(
                    "flex h-[22px] items-center rounded-[5px] px-2 text-[11px] font-semibold outline-none transition-colors focus-visible:ring-3 focus-visible:ring-chrome-ring",
                    active
                      ? "border border-chrome-line bg-chrome-surface text-chrome-ink"
                      : "border border-transparent text-chrome-ink-2 hover:text-chrome-ink",
                  )
                : cn(
                    "flex h-full items-center px-2.5 text-[11px] font-semibold outline-none transition-colors focus-visible:ring-3 focus-visible:ring-chrome-ring focus-visible:ring-inset",
                    i > 0 && "border-l border-chrome-line",
                    active
                      ? "bg-chrome-accent-bg text-chrome-accent-ink"
                      : "bg-chrome-surface text-chrome-ink-2 hover:bg-chrome-surface-3",
                  )
            }
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
