/**
 * @file ColorField.tsx
 * @description Shared inline color picker: a native color swatch + hex text box.
 * This is the single source of truth for every inline color control in the
 * editor (design colors, section background/gradient, CTA gradients, dividers,
 * gallery border/glow).
 *
 * Why it exists: a native `<input type="color">` renders BLACK for any value
 * that isn't a valid 6-digit hex (empty string, uppercase mismatch, a half-typed
 * hex, an HSL token). Feeding it raw store values made the gradient/CTA pickers
 * show black and jump while dragging. This component always feeds the swatch a
 * sanitized hex and buffers the text box locally so partial typing never
 * corrupts the swatch or the store.
 *
 * Undo: choosing a colour is ONE undo step. The native picker reports a change per
 * pointer move and each one is written (the preview follows the pointer), so one
 * visit to the picker runs in one undo gesture (`use-undo-gesture`). The hex box
 * writes once, and only a colour that was typed and differs from the current one.
 */

import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { sanitizeHex } from "@/lib/colors";
import { useInputUndoGesture } from "@/hooks/editor/use-undo-gesture";
import { fieldLabelClass } from "./FieldRow";

interface ColorFieldProps {
  /** Current value (hex). Empty/undefined/invalid falls back to `defaultValue`. */
  value: string | undefined;
  /** Color shown when no valid value is set (e.g. the effective theme token). */
  defaultValue: string;
  onChange: (val: string) => void;
  label?: string;
  id?: string;
  /** Extra classes for the wrapper. */
  className?: string;
  /** `sm` matches the compact design-panel grid; `md` matches the wider editors. */
  size?: "sm" | "md";
  /**
   * When true, clearing the hex box commits `""` (callers map that to "unset" /
   * "auto") instead of reverting to the default.
   */
  allowUnset?: boolean;
  /** Placeholder for the hex text box (e.g. "Auto (page background)"). */
  placeholder?: string;
}

export function ColorField({
  value,
  defaultValue,
  onChange,
  label,
  id,
  className,
  size = "sm",
  allowUnset = false,
  placeholder,
}: ColorFieldProps) {
  const { t } = useTranslation("editor");
  // The swatch always receives a valid hex — this is what kills the "black" bug.
  const swatch = sanitizeHex(value) ?? sanitizeHex(defaultValue) ?? "#000000";

  // What the hex box shows when there's no explicit value: the resolved default
  // hex (so it reads as "preselected"), except when `allowUnset` — there an empty
  // box signals the "auto/unset" state.
  const resolvedText = value ?? (allowUnset ? "" : swatch);

  // The hex box is buffered locally so mid-edit keystrokes don't feed the swatch
  // or the store an invalid value (the "jumpy" bug).
  const [text, setText] = useState(resolvedText);
  const [focused, setFocused] = useState(false);
  // True from the first keystroke in the hex box until it is committed: focusing the
  // box and leaving it (or Enter followed by blur) must not write the colour again.
  const typed = useRef(false);

  // One visit to the native picker is one undo step.
  const { gesture, inputRef: swatchRef } = useInputUndoGesture();

  // While dragging the native color panel, echo the in-progress color locally so
  // the swatch tracks the pointer instantly. Otherwise its `value` depends on the
  // store round-trip, and in heavy views (e.g. the section list re-rendering every
  // card per frame) that lag makes the picked color visibly jump. `null` = idle,
  // so external changes (presets/reset/other fields) flow through normally.
  const [swatchDraft, setSwatchDraft] = useState<string | null>(null);
  const swatchValue = swatchDraft ?? swatch;

  // Keep the text box in sync with external updates while it isn't being edited.
  useEffect(() => {
    if (!focused) setText(resolvedText);
  }, [resolvedText, focused]);

  // Drop the drag echo once the store has caught up to it, so later external
  // updates aren't blocked by a stale draft.
  useEffect(() => {
    if (swatchDraft !== null && sanitizeHex(value) === swatchDraft) {
      setSwatchDraft(null);
    }
  }, [value, swatchDraft]);

  // The colour tile stays at control height in both sizes so it aligns with the
  // hex box; `type=color` opts out of the scoped field-model geometry (chrome.css)
  // so it can paint the picked colour edge-to-edge.
  const swatchClass = size === "sm" ? "w-10" : "w-12";

  const commitText = () => {
    if (!typed.current) return;
    typed.current = false;
    const clean = sanitizeHex(text);
    if (clean) {
      // Retyping the current colour changes nothing, so it writes nothing (no empty undo step).
      if (clean !== sanitizeHex(value)) onChange(clean);
      setText(clean);
    } else if (text.trim() === "" && allowUnset) {
      if (value) onChange("");
    } else {
      // Invalid/partial input — revert to whatever is currently effective.
      setText(resolvedText);
    }
  };

  return (
    <div className={className ?? "flex flex-col gap-[var(--chrome-label-gap)]"}>
      {label && (
        <Label
          htmlFor={id}
          className={fieldLabelClass}
        >
          {label}
        </Label>
      )}
      <div className="flex gap-1.5">
        <Input
          id={id}
          type="color"
          ref={swatchRef}
          value={swatchValue}
          onChange={(e) => {
            const next = e.target.value;
            setSwatchDraft(next);
            setText(next);
            gesture.run(() => { onChange(next); });
          }}
          onBlur={() => { setSwatchDraft(null); }}
          className={cn(
            swatchClass,
            "h-[var(--chrome-control-h)] shrink-0 cursor-pointer rounded-[var(--chrome-control-r)] border-chrome-line p-1",
          )}
          aria-label={label ? t("{{label}} picker", { label }) : t("Color picker")}
        />
        <Input
          type="text"
          value={text}
          onChange={(e) => {
            typed.current = true;
            setText(e.target.value);
          }}
          onFocus={() => { setFocused(true); }}
          onBlur={() => {
            setFocused(false);
            commitText();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") { commitText(); }
          }}
          placeholder={placeholder ?? defaultValue}
          className="flex-1 font-mono text-[13px] tabular-nums"
          aria-label={label ? t("{{label}} hex value", { label }) : t("Color hex value")}
        />
      </div>
    </div>
  );
}
