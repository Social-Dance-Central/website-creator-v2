/**
 * @file DividerSelector.tsx
 * @description Visual radio-grid selector for section bottom dividers with live preview.
 * Restored from the v1 editor (`Social-Dance-Central/website-creator`, `src/components/editor/section-editors/DividerSelector.tsx`).
 */

import { useTranslation } from "react-i18next";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ColorField } from "./ColorField";
import { FieldRow } from "./FieldRow";
import { Button } from "@/components/ui/button";
import { RotateCcw, Sparkles, Eclipse } from "lucide-react";
import { SectionDivider } from "@/components/public/SectionDivider";

type DividerIntensity = "subtle" | "normal" | "strong";

interface DividerSelectorProps {
  value: string;
  onChange: (value: string) => void;
  dividerColor?: string;
  onColorChange?: (color: string | undefined) => void;
  dividerIntensity?: DividerIntensity;
  onIntensityChange?: (intensity: DividerIntensity) => void;
  pageBackgroundColor?: string;
  sectionId: string | number;
}

const dividerOptions = [
  { value: "none", label: "None", preview: null },
  {
    value: "wave",
    label: "Wave",
    preview: (
      <svg viewBox="0 0 100 20" className="w-full h-4">
        <path d="M0,10 Q25,0 50,10 T100,10 V20 H0 Z" fill="currentColor" opacity="0.5" />
      </svg>
    ),
  },
  {
    value: "slant",
    label: "Slant",
    preview: (
      <svg viewBox="0 0 100 20" className="w-full h-4">
        <path d="M0,20 L100,5 V20 H0 Z" fill="currentColor" opacity="0.5" />
      </svg>
    ),
  },
  {
    value: "curve",
    label: "Curve",
    preview: (
      <svg viewBox="0 0 100 20" className="w-full h-4">
        <path d="M0,20 Q50,0 100,20 Z" fill="currentColor" opacity="0.5" />
      </svg>
    ),
  },
  {
    value: "triangle",
    label: "Tri",
    preview: (
      <svg viewBox="0 0 100 20" className="w-full h-4">
        <path d="M0,20 L50,5 L100,20 Z" fill="currentColor" opacity="0.5" />
      </svg>
    ),
  },
  {
    value: "glow",
    label: "Glow",
    preview: (
      <div className="w-full h-4 flex items-center justify-center">
        <Sparkles className="h-4 w-4 text-yellow-400" />
      </div>
    ),
  },
  {
    value: "shadow",
    label: "Shadow",
    preview: (
      <div className="w-full h-4 flex items-center justify-center">
        <Eclipse className="h-4 w-4 text-chrome-ink-3" />
      </div>
    ),
  },
];

const intensityOptions: { value: DividerIntensity; label: string }[] = [
  { value: "subtle", label: "Subtle" },
  { value: "normal", label: "Normal" },
  { value: "strong", label: "Strong" },
];

export function DividerSelector({
  value,
  onChange,
  dividerColor,
  onColorChange,
  dividerIntensity = "normal",
  onIntensityChange,
  pageBackgroundColor,
  sectionId,
}: DividerSelectorProps) {
  const { t } = useTranslation("editor");
  const safeValue = value;
  const safeIntensity = dividerIntensity;

  const showColorPicker = safeValue !== "none" && safeValue !== "shadow";
  const showIntensityOptions = safeValue === "glow" || safeValue === "shadow";

  const targetColor = dividerColor ?? pageBackgroundColor ?? "hsl(var(--background))";

  return (
    <div className="space-y-3">
      <FieldRow label={t("Bottom divider")}>
        <RadioGroup
          value={safeValue}
          onValueChange={onChange}
          className="grid grid-cols-4 gap-2"
        >
          {dividerOptions.map((option) => (
            <div key={option.value} className="flex flex-col items-center">
              <RadioGroupItem
                value={option.value}
                id={`divider-${String(sectionId)}-${option.value}`}
                className="sr-only"
              />
              <label
                htmlFor={`divider-${String(sectionId)}-${option.value}`}
                className={[
                  "cursor-pointer w-full p-2 rounded-md border-2 transition-all flex flex-col items-center gap-1",
                  safeValue === option.value
                    ? "border-chrome-accent bg-chrome-accent/10"
                    : "border-chrome-line hover:border-chrome-line-strong",
                ].join(" ")}
              >
                <div className="h-4 w-full flex items-end justify-center text-foreground">
                  {option.preview}
                </div>
                <span className="text-xs">{t(option.label)}</span>
              </label>
            </div>
          ))}
        </RadioGroup>
      </FieldRow>

      {/* Live Preview */}
      <FieldRow label={t("Preview")} className="pt-2 border-t min-h-[100px]">
        {safeValue === "none" ? (
          <div className="rounded-md border h-20 flex items-center justify-center text-xs text-chrome-ink-3">
            {t("Select a divider to preview")}
          </div>
        ) : (
          <div className="rounded-md border overflow-hidden">
            <div
              className="h-10 flex items-center justify-center text-xs"
              style={{
                backgroundColor:
                  safeValue === "shadow"
                    ? "hsl(var(--muted))"
                    : "hsl(var(--foreground))",
                color:
                  safeValue === "shadow"
                    ? "hsl(var(--foreground))"
                    : "hsl(var(--background))",
              }}
            >
              {t("Section Above")}
            </div>
            <div className="relative">
              <SectionDivider
                type={
                  safeValue as
                    | "wave"
                    | "slant"
                    | "curve"
                    | "triangle"
                    | "glow"
                    | "shadow"
                }
                color={targetColor}
                intensity={showIntensityOptions ? safeIntensity : undefined}
                layout="card-half"
              />
            </div>
            <div
              className="h-10 flex items-center justify-center text-xs"
              style={{
                backgroundColor: targetColor,
                color:
                  safeValue === "shadow" ||
                  targetColor.includes("--background")
                    ? "hsl(var(--foreground))"
                    : "hsl(var(--background))",
              }}
            >
              {t("Next Section")}
            </div>
          </div>
        )}
      </FieldRow>

      {/* Color Picker */}
      {onColorChange && (
        <div
          className={[
            "pt-2 border-t min-h-[80px] transition-opacity",
            showColorPicker
              ? "opacity-100"
              : "opacity-50 pointer-events-none",
          ].join(" ")}
        >
          <FieldRow
            label={t("Divider color")}
            action={
              dividerColor && showColorPicker ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => { onColorChange(undefined); }}
                  className="h-7 px-2 text-xs"
                >
                  <RotateCcw className="h-3 w-3 mr-1" />
                  {t("Auto")}
                </Button>
              ) : undefined
            }
          >
            {showColorPicker ? (
              <div className="space-y-2">
                <ColorField
                  value={dividerColor}
                  defaultValue={pageBackgroundColor ?? "#000000"}
                  onChange={(v) => { onColorChange(v || undefined); }}
                  size="md"
                  allowUnset
                  placeholder={t("Auto (page background)")}
                />
                <p className="text-xs text-chrome-ink-3">
                  {dividerColor
                    ? t("Custom color")
                    : t("Matches page background automatically")}
                </p>
              </div>
            ) : (
              <p className="text-xs text-chrome-ink-3">
                {safeValue === "none"
                  ? t("Select a divider first")
                  : t("Shadow uses automatic gradient")}
              </p>
            )}
          </FieldRow>
        </div>
      )}

      {/* Intensity Options */}
      {onIntensityChange && (
        <div
          className={[
            "pt-2 border-t min-h-[56px] transition-opacity",
            showIntensityOptions
              ? "opacity-100"
              : "opacity-50 pointer-events-none",
          ].join(" ")}
        >
          <FieldRow label={t("Intensity")} htmlFor="divider-intensity">
            {showIntensityOptions ? (
              <Select
                value={safeIntensity}
                onValueChange={(v) => { onIntensityChange(v as DividerIntensity); }}
              >
                <SelectTrigger id="divider-intensity">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {intensityOptions.map((o) => (
                    <SelectItem key={o.value} value={o.value}>{t(o.label)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : (
              <p className="text-xs text-chrome-ink-3">
                {t("Available for Glow and Shadow dividers")}
              </p>
            )}
          </FieldRow>
        </div>
      )}
    </div>
  );
}
