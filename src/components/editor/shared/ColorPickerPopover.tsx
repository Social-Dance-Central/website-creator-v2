/**
 * @file ColorPickerPopover.tsx
 * @description Shared color picker popover: preset swatch grid + native color
 * input + hex text field + "reset to default". Ported from the v1 editor so the
 * title/subtitle pickers and the rich-text color control share one UX.
 *
 * Undo: the native picker and the hex box both write on every change, so each
 * runs one visit (picker opened to dismissed, typing to Enter/blur) in one undo
 * gesture (`use-undo-gesture`) and it is ONE undo step. A preset click is a step.
 */

import { useTranslation } from "react-i18next";
import { Palette } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SWATCH_PRESET_COLORS } from "@/lib/editor/color-presets";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { sanitizeHex } from "@/lib/colors";
import { useInputUndoGesture } from "@/hooks/editor/use-undo-gesture";

interface ColorPickerPopoverProps {
  /** Current custom color (hex). Undefined means "use the default". */
  value: string | undefined;
  /** Color shown when no custom value is set (e.g. the effective heading/text token). */
  defaultColor: string;
  onChange: (color: string) => void;
  onReset: () => void;
  presetColors?: string[];
  label?: string;
  size?: "sm" | "md";
}

export function ColorPickerPopover({
  value,
  defaultColor,
  onChange,
  onReset,
  presetColors = SWATCH_PRESET_COLORS,
  label = "Color",
  size = "sm",
}: ColorPickerPopoverProps) {
  const { t } = useTranslation("editor");
  const effectiveColor = value || defaultColor;
  const isCustom = Boolean(value);
  const { gesture: pickerGesture, inputRef: pickerRef } = useInputUndoGesture();
  const { gesture: hexGesture, inputRef: hexRef } = useInputUndoGesture();
  // Touch screens get a ~40px tap area (same as the rich-text toolbar glyphs).
  const buttonSize = cn(size === "sm" ? "h-7 w-7" : "h-8 w-8", "pointer-coarse:h-10 pointer-coarse:w-10");
  const barWidth = size === "sm" ? "w-3.5" : "w-4";

  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className={`${buttonSize} p-0 relative shrink-0`}
            title={t(label)}
            aria-label={t(label)}
          >
            <Palette className="h-4 w-4" />
            <span
              className={`absolute bottom-0.5 left-1/2 -translate-x-1/2 ${barWidth} h-1 rounded-sm`}
              style={{ backgroundColor: effectiveColor }}
            />
          </Button>
        }
      />
      <PopoverContent className="w-auto p-3" align="start">
        <div className="space-y-3">
          <div className="grid grid-cols-5 gap-1">
            {presetColors.map((color) => (
              <button
                key={color}
                type="button"
                className="w-6 h-6 rounded border border-border hover:scale-110 transition-transform"
                style={{ backgroundColor: color }}
                onClick={() => { onChange(color); }}
                aria-label={t("Set color {{color}}", { color })}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Input
              type="color"
              ref={pickerRef}
              value={sanitizeHex(effectiveColor) ?? "#000000"}
              onChange={(e) => {
                const next = e.target.value;
                pickerGesture.run(() => { onChange(next); });
              }}
              className="w-8 h-8 p-0 border-0 cursor-pointer"
              aria-label={t("{{label}} picker", { label })}
            />
            <Input
              type="text"
              ref={hexRef}
              value={effectiveColor}
              onChange={(e) => {
                const next = e.target.value;
                hexGesture.run(() => { onChange(next); });
              }}
              placeholder="#000000"
              className="flex-1 h-8 text-xs"
            />
          </div>
          {isCustom && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onReset}
            >
              {t("Reset to default")}
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
