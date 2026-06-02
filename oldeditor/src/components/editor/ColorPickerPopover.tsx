import { Palette } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

const DEFAULT_PRESET_COLORS = [
  '#000000', '#374151', '#6B7280', '#9CA3AF',
  '#EF4444', '#F97316', '#F59E0B', '#EAB308',
  '#22C55E', '#10B981', '#14B8A6', '#06B6D4',
  '#3B82F6', '#6366F1', '#8B5CF6', '#A855F7',
  '#EC4899', '#F43F5E', '#FFFFFF',
];

interface ColorPickerPopoverProps {
  value: string | undefined;
  defaultColor: string;
  onChange: (color: string) => void;
  onReset: () => void;
  presetColors?: string[];
  label?: string;
  size?: "sm" | "md";
}

export const ColorPickerPopover = ({
  value,
  defaultColor,
  onChange,
  onReset,
  presetColors = DEFAULT_PRESET_COLORS,
  label = "Color",
  size = "sm",
}: ColorPickerPopoverProps) => {
  const effectiveColor = value || defaultColor;
  const isCustom = Boolean(value);
  const buttonSize = size === "sm" ? "h-7 w-7" : "h-8 w-8";
  const barWidth = size === "sm" ? "w-3.5" : "w-4";

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={`${buttonSize} p-0 relative`}
          title={label}
        >
          <Palette className="h-4 w-4" />
          <div
            className={`absolute bottom-0.5 left-1/2 -translate-x-1/2 ${barWidth} h-1 rounded-sm`}
            style={{ backgroundColor: effectiveColor }}
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-3" align="start">
        <div className="space-y-3">
          <div className="grid grid-cols-5 gap-1">
            {presetColors.map((color) => (
              <button
                key={color}
                type="button"
                className="w-6 h-6 rounded border border-gray-300 hover:scale-110 transition-transform"
                style={{ backgroundColor: color }}
                onClick={() => onChange(color)}
              />
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Input
              type="color"
              value={effectiveColor}
              onChange={(e) => onChange(e.target.value)}
              className="w-8 h-8 p-0 border-0 cursor-pointer"
            />
            <Input
              type="text"
              value={effectiveColor}
              onChange={(e) => onChange(e.target.value)}
              placeholder="#000000"
              className="flex-1 h-8 text-xs"
            />
          </div>
          {isCustom && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full h-7 text-xs"
              onClick={onReset}
            >
              Reset to default
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};
