/**
 * @file ToggleChip.tsx
 * @description A small binary on/off chip for the editor sidebar (hero display
 * toggles, and any future chip-set of booleans). State is signalled by THREE cues,
 * never colour alone (WCAG 1.4.1): a leading check icon when on, a solid-accent fill
 * vs a transparent outline, AND `aria-pressed` for assistive tech. Chrome-only tokens.
 */

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ToggleChipProps {
  label: string;
  /** Accessible name when the visible `label` is abbreviated (e.g. a weekday initial). */
  ariaLabel?: string;
  checked: boolean;
  onChange: () => void;
  className?: string;
}

export function ToggleChip({ label, ariaLabel, checked, onChange, className }: ToggleChipProps) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      aria-label={ariaLabel}
      title={ariaLabel}
      onClick={onChange}
      className={cn(
        "inline-flex items-center gap-1 rounded-chrome-sm border px-2 py-1 pointer-coarse:min-h-11 pointer-coarse:px-3 text-[11.5px] font-semibold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-chrome-ring",
        checked
          ? "border-chrome-accent bg-chrome-accent-bg text-chrome-accent-ink"
          : "border-chrome-line bg-transparent text-chrome-ink-3 hover:border-chrome-line-strong hover:text-chrome-ink",
        className,
      )}
    >
      {checked && <Check className="size-3 shrink-0" aria-hidden />}
      {label}
    </button>
  );
}
