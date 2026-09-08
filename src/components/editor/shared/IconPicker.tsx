/**
 * @file IconPicker.tsx
 * @description The shared icon-grid body used inside the editors' icon-picker popovers
 * (Attributes add-row + per-attribute, Highlights). Extracted from three near-identical
 * `AVAILABLE_ICONS.map` → ghost/active Button grids. The per-site differences (column
 * count, button/icon size, optional scroll) are passed as *literal* class strings so
 * Tailwind still statically sees `grid-cols-8/6/7` etc. — do not template them. The
 * trigger stays at each call site. Chrome-only.
 */

import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { AVAILABLE_ICONS } from "@/components/editor/section-editors/iconUtils";

export interface IconPickerProps {
  /** Currently-selected icon name (drives the active button). */
  value: string | undefined;
  /** Pick an icon by name. */
  onSelect: (name: string) => void;
  /** Full literal grid class, e.g. "grid grid-cols-8 gap-1". */
  gridClass: string;
  /** Full literal button class, e.g. "h-7 w-7 p-0". */
  buttonClass: string;
  /** Full literal icon class, e.g. "h-3.5 w-3.5". */
  iconClass: string;
  /** When set, wrap the grid in a ScrollArea of this literal height, e.g. "h-48". */
  scrollClass?: string;
}

export function IconPicker({ value, onSelect, gridClass, buttonClass, iconClass, scrollClass }: IconPickerProps) {
  const grid = (
    <div className={gridClass}>
      {AVAILABLE_ICONS.map(({ name, icon: Icon }) => (
        <Button
          key={name}
          type="button"
          size="sm"
          variant={value === name ? "default" : "ghost"}
          className={buttonClass}
          onClick={() => { onSelect(name); }}
        >
          <Icon className={iconClass} />
        </Button>
      ))}
    </div>
  );
  return scrollClass ? <ScrollArea className={scrollClass}>{grid}</ScrollArea> : grid;
}
