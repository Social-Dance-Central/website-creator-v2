/**
 * @file ChromeSwitchRow.tsx
 * @description The one boolean row for the editor (control-set §3.2, redesigned to
 * board 31a "the switch row"). A boolean is NOT a field you type into, so it gets
 * no bordered box and no restated "On/Off" word — just the setting name (loudest
 * thing in the row, so 12.5px/600 in Respect) with an optional helper beneath, left;
 * the switch, right. The WHOLE row is the hit target (a `<label>` wrapping both, so
 * min 44px of click area — larger than the switch alone), and it is min-height, not
 * fixed, so a helper wrapping to a second line just makes the row taller. The switch
 * carries the state (off = a Clarity-family grey track from `ui/switch`, on = accent);
 * colour is not the only cue because the label always names the setting. Never render
 * a bare `Switch` beside a heading in a panel body — this is the wrapper for that; the
 * only exception is `PanelGroup`'s own header switch. Chrome-only tokens.
 */

import { useId } from "react";
import { Switch } from "@/components/ui/switch";
import { PanelNote } from "@/components/editor/shared/PanelNote";

export interface ChromeSwitchRowProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  help?: string;
  disabled?: boolean;
}

export function ChromeSwitchRow({ label, checked, onChange, help, disabled }: ChromeSwitchRowProps) {
  const id = useId();
  const labelId = `${id}-label`;
  const descId = help ? `${id}-desc` : undefined;

  return (
    // The <label> makes the entire row the switch's hit target — clicking anywhere
    // (name, helper, or the gap) toggles the switch it wraps. min-h keeps it ≥44px
    // but lets a wrapped helper grow the row. The switch takes its accessible name
    // from the name span via aria-labelledby (NOT the label's whole text, so the
    // helper never leaks into the name), and the helper via aria-describedby.
    <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3 py-2">
      <span className="min-w-0 flex-1">
        <span id={labelId} className="block text-[12.5px] font-semibold text-chrome-ink">
          {label}
        </span>
        {help && (
          <PanelNote as="span" className="mt-0.5 block leading-snug" id={descId}>
            {help}
          </PanelNote>
        )}
      </span>
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        aria-labelledby={labelId}
        aria-describedby={descId}
        disabled={disabled}
        className="shrink-0"
      />
    </label>
  );
}
