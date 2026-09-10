/**
 * @file Segmented.tsx
 * @description Small icon/label segmented-choice control used inside the
 * Title & subtitle group's "Title style" popover (heading level + alignment).
 */
import { cn } from "@/lib/utils";
import type { AlignLeft } from "lucide-react";

export function Segmented({
  options,
  value,
  onChange,
}: {
  options: { value: string; label?: string; icon?: typeof AlignLeft }[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="inline-flex overflow-hidden rounded-chrome-sm border border-chrome-line">
      {options.map((o, i) => {
        const on = o.value === value;
        const Icon = o.icon;
        return (
          <button
            key={o.value}
            onClick={() => { onChange(o.value); }}
            className={cn(
              "flex items-center justify-center px-2.5 py-1.5 text-[11px] font-bold transition-colors",
              i > 0 && "border-l border-chrome-line",
              // This Segmented lives in a Popover portal (outside [data-editor]), where
              // the scoped `--chrome-*` tokens fall back to the SITE accent (can be
              // violet). Use the raw var with a literal chrome-blue fallback — the same
              // portal-safe pattern as RoleBadge — so the active segment is always blue.
              on
                ? "bg-[var(--chrome-accent-bg,#E7EDFE)] text-[var(--chrome-accent-ink,#1748CB)]"
                : "bg-chrome-surface text-chrome-ink-2 hover:bg-chrome-surface-3",
            )}
          >
            {Icon ? <Icon className="h-3.5 w-3.5" /> : o.label}
          </button>
        );
      })}
    </div>
  );
}
