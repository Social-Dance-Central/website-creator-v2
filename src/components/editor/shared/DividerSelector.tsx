/**
 * @file DividerSelector.tsx
 * @description Visual radio-grid selector for section bottom dividers with live preview.
 * Restored from v1 oldeditor/src/components/editor/section-editors/DividerSelector.tsx.
 */

import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Input } from "@/components/ui/input";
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
        <Eclipse className="h-4 w-4 text-gray-400" />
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
  const safeValue = value;
  const safeIntensity = dividerIntensity;

  const showColorPicker = safeValue !== "none" && safeValue !== "shadow";
  const showIntensityOptions = safeValue === "glow" || safeValue === "shadow";

  const targetColor = dividerColor ?? pageBackgroundColor ?? "hsl(var(--background))";

  return (
    <div className="space-y-3">
      <Label className="text-sm font-medium">Bottom Divider</Label>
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
                  ? "border-primary bg-primary/10"
                  : "border-border hover:border-primary/50",
              ].join(" ")}
            >
              <div className="h-4 w-full flex items-end justify-center text-foreground">
                {option.preview}
              </div>
              <span className="text-xs">{option.label}</span>
            </label>
          </div>
        ))}
      </RadioGroup>

      {/* Live Preview */}
      <div className="space-y-2 pt-2 border-t min-h-[100px]">
        <Label className="text-sm">Preview</Label>
        {safeValue === "none" ? (
          <div className="rounded-md border h-20 flex items-center justify-center text-xs text-muted-foreground">
            Select a divider to preview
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
              Section Above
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
              Next Section
            </div>
          </div>
        )}
      </div>

      {/* Color Picker */}
      {onColorChange && (
        <div
          className={[
            "space-y-2 pt-2 border-t min-h-[80px] transition-opacity",
            showColorPicker
              ? "opacity-100"
              : "opacity-50 pointer-events-none",
          ].join(" ")}
        >
          <div className="flex items-center justify-between">
            <Label className="text-sm">Divider Color</Label>
            {dividerColor && showColorPicker && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { onColorChange(undefined); }}
                className="h-7 px-2 text-xs"
              >
                <RotateCcw className="h-3 w-3 mr-1" />
                Auto
              </Button>
            )}
          </div>
          {showColorPicker ? (
            <>
              <div className="flex gap-2 items-center">
                <Input
                  type="color"
                  value={dividerColor ?? "#000000"}
                  onChange={(e) => { onColorChange(e.target.value); }}
                  className="w-12 h-9 p-1 cursor-pointer"
                />
                <Input
                  type="text"
                  value={dividerColor ?? ""}
                  onChange={(e) => { onColorChange(e.target.value || undefined); }}
                  placeholder="Auto (page background)"
                  className="flex-1 h-9"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                {dividerColor
                  ? "Custom color"
                  : "Matches page background automatically"}
              </p>
            </>
          ) : (
            <p className="text-xs text-muted-foreground">
              {safeValue === "none"
                ? "Select a divider first"
                : "Shadow uses automatic gradient"}
            </p>
          )}
        </div>
      )}

      {/* Intensity Options */}
      {onIntensityChange && (
        <div
          className={[
            "space-y-2 pt-2 border-t min-h-[56px] transition-opacity",
            showIntensityOptions
              ? "opacity-100"
              : "opacity-50 pointer-events-none",
          ].join(" ")}
        >
          <Label className="text-sm">Intensity</Label>
          {showIntensityOptions ? (
            <RadioGroup
              value={safeIntensity}
              onValueChange={(val) => {
                onIntensityChange(val as DividerIntensity);
              }}
              className="grid grid-cols-3 gap-2"
            >
              {intensityOptions.map((option) => (
                <div key={option.value} className="flex flex-col items-center">
                  <RadioGroupItem
                    value={option.value}
                    id={`intensity-${String(sectionId)}-${option.value}`}
                    className="sr-only"
                  />
                  <label
                    htmlFor={`intensity-${String(sectionId)}-${option.value}`}
                    className={[
                      "cursor-pointer w-full py-1.5 px-3 rounded-md border-2 transition-all text-center",
                      safeIntensity === option.value
                        ? "border-primary bg-primary/10"
                        : "border-border hover:border-primary/50",
                    ].join(" ")}
                  >
                    <span className="text-xs">{option.label}</span>
                  </label>
                </div>
              ))}
            </RadioGroup>
          ) : (
            <p className="text-xs text-muted-foreground">
              Available for Glow and Shadow dividers
            </p>
          )}
        </div>
      )}
    </div>
  );
}
