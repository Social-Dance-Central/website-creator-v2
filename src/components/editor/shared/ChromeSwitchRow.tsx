/**
 * @file ChromeSwitchRow.tsx
 * @description The one in-body switch for the editor (control-set §3.2, §6). A
 * 34px field-model box with the state word `On`/`Off` (14px `--chrome-ink`) at the
 * left and the 32×19 `ui/switch` at the right. The word is required — colour alone
 * cannot carry the state (§5). The field label comes from `FieldRow`; the switch
 * is `role="switch"` + `aria-checked` (base-ui). Do NOT use a bare `Switch` beside
 * a heading in a panel body — this is the wrapper for that; the only exception is
 * `PanelGroup`'s own header switch. Chrome-only tokens.
 */

import { useId } from "react";
import { Switch } from "@/components/ui/switch";
import { FieldRow } from "./FieldRow";

export interface ChromeSwitchRowProps {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  help?: string;
}

export function ChromeSwitchRow({ label, checked, onChange, help }: ChromeSwitchRowProps) {
  const id = useId();
  return (
    <FieldRow label={label} help={help} htmlFor={id}>
      <div className="flex h-[var(--chrome-control-h)] items-center justify-between rounded-[var(--chrome-control-r)] border border-chrome-line pr-2 pl-[10px]">
        <span className="text-[14px] text-chrome-ink">{checked ? "On" : "Off"}</span>
        <Switch id={id} checked={checked} onCheckedChange={onChange} aria-label={label} />
      </div>
    </FieldRow>
  );
}
