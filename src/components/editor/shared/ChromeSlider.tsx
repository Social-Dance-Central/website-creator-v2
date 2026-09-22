/**
 * @file ChromeSlider.tsx
 * @description The one slider for the editor (control-set §3.1). Wraps base-ui's
 * Slider in the 34px field-model box — NEVER a bare `<input type="range">`. Track
 * is 3px `--chrome-line-soft`, the filled portion `--chrome-accent`, the 13px knob
 * carries a 1.5px accent ring on `--chrome-surface`. The live value lives INSIDE
 * the box, right-aligned with a 30px min-width so it doesn't jitter as digits
 * change; it is `aria-hidden` because it duplicates the slider's `aria-valuetext`.
 * At value 0 the knob sits flush left with no filled track (the Background Blur
 * default). Chrome-only tokens.
 */

import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Slider } from "@base-ui/react/slider";
import { FieldRow } from "./FieldRow";

export interface ChromeSliderProps {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  /** Suffix shown in the box + spoken form ("%", "px"). */
  unit?: string;
  /** Visible value formatter. Defaults to `${value}${unit}`. */
  format?: (value: number) => string;
  help?: string;
}

// A readable spoken unit for aria-valuetext ("50 percent", "8 pixels").
const SPOKEN: Record<string, string> = { "%": "percent", px: "pixels" };

export function ChromeSlider({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  unit = "",
  format,
  help,
}: ChromeSliderProps) {
  const { t } = useTranslation("editor");
  const id = useId();
  const shown = format ? format(value) : `${String(value)}${unit}`;
  const spokenWord = SPOKEN[unit];
  const spoken = `${String(value)} ${spokenWord ? t(spokenWord) : unit}`.trim();

  return (
    <FieldRow label={label} help={help} htmlFor={id}>
      {/* The field-model box is present (so the track is inset by the control
          padding and never runs edge-to-edge, and the value stays clear of the
          right edge) but its background + border are transparent — the box shapes
          the layout without drawing a visible chip. */}
      <div className="flex h-[var(--chrome-control-h)] items-center gap-[10px] rounded-[var(--chrome-control-r)] border border-transparent bg-transparent px-[var(--chrome-control-px)]">
        <Slider.Root
          id={id}
          value={value}
          onValueChange={(v) => { onChange(Number(Array.isArray(v) ? v[0] : v)); }}
          min={min}
          max={max}
          step={step}
          largeStep={Math.max(step, Math.round((max - min) / 10))}
          aria-label={label}
          className="relative flex flex-1 items-center"
        >
          <Slider.Control className="flex w-full items-center py-2">
            <Slider.Track className="relative h-[3px] w-full rounded-full bg-chrome-line-soft">
              <Slider.Indicator className="rounded-full bg-chrome-accent" />
              <Slider.Thumb
                aria-label={label}
                getAriaValueText={() => spoken}
                className="size-[13px] rounded-full bg-chrome-surface shadow-[0_0_0_1.5px_var(--chrome-accent)] outline-none focus-visible:ring-3 focus-visible:ring-chrome-ring"
              />
            </Slider.Track>
          </Slider.Control>
        </Slider.Root>
        <span
          aria-hidden
          className="min-w-[30px] text-right text-[12.5px] tabular-nums text-chrome-ink-2"
        >
          {shown}
        </span>
      </div>
    </FieldRow>
  );
}
