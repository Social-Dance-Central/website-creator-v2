/**
 * @file TimeZoneField.tsx
 * @description Settings → App → "Festival time zone": a searchable IANA time-zone
 * picker for `app_timezone` (bookmark reminders are scheduled in festival local
 * time). Native `<datalist>` over `Intl.supportedValuesOf("timeZone")` — type to
 * filter, no extra dependency. Only a real zone name (or empty = unset) is ever
 * committed; the browser's own zone is the placeholder.
 */
import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { i18nextEditor } from "@/i18n/i18n";

function supportedTimeZones(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return [];
  }
}

function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    return "";
  }
}

export function TimeZoneField({ value, onChange }: { value: string | undefined; onChange: (zone: string) => void }) {
  const t = (key: string, options?: Record<string, unknown>) => i18nextEditor.t(key, options);
  const zones = useMemo(supportedTimeZones, []);
  const known = useMemo(() => new Set(zones), [zones]);
  const [draft, setDraft] = useState(value ?? "");
  useEffect(() => { setDraft(value ?? ""); }, [value]);

  const trimmed = draft.trim();
  const invalid = trimmed !== "" && !known.has(trimmed);

  return (
    <>
    <FieldRow
      label={t("Festival time zone")}
      help={value
        ? t("Bookmark reminders are scheduled in this zone.")
        : t("Not set. Bookmark reminders need the festival's time zone.")}
      error={invalid ? t("Pick a time zone from the list, e.g. Europe/Madrid.") : undefined}
    >
      <Input
        value={draft}
        list="app-timezone-options"
        placeholder={browserTimeZone()}
        spellCheck={false}
        autoComplete="off"
        onChange={(e) => {
          const next = e.target.value;
          setDraft(next);
          if (next.trim() === "") onChange("");
          else if (known.has(next.trim())) onChange(next.trim());
        }}
      />
    </FieldRow>
    <datalist id="app-timezone-options">
      {zones.map((zone) => <option key={zone} value={zone} />)}
    </datalist>
    </>
  );
}
