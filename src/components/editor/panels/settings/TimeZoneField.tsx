/**
 * @file TimeZoneField.tsx
 * @description Settings → App → "Festival time zone": a searchable IANA time-zone
 * picker for `app_timezone` (bookmark reminders are scheduled in festival local
 * time). Native `<datalist>` over `Intl.supportedValuesOf("timeZone")` (plus "UTC",
 * which that list omits) — type to filter, no extra dependency. Free text is accepted
 * when it passes `isValidTimeZone`, the SAME check the export and the reminder
 * scheduler use, so the editor never rejects a zone they accept ("UTC", a newer zone
 * than this browser lists) nor accepts one that silently disables reminders. Only a
 * valid zone name (or empty = unset) is ever committed; the browser's own zone is the
 * placeholder.
 */
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Input } from "@/components/ui/input";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { isValidTimeZone } from "@shared/session-reminders";

function supportedTimeZones(): string[] {
  try {
    const zones = Intl.supportedValuesOf("timeZone");
    return zones.includes("UTC") ? zones : [...zones, "UTC"];
  } catch {
    return ["UTC"];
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
  const { t } = useTranslation("editor");
  const zones = useMemo(supportedTimeZones, []);
  const [draft, setDraft] = useState(value ?? "");
  useEffect(() => { setDraft(value ?? ""); }, [value]);

  const trimmed = draft.trim();
  const invalid = trimmed !== "" && !isValidTimeZone(trimmed);

  return (
    <>
    <FieldRow
      label={t("Festival time zone")}
      help={value
        ? t("Bookmark reminders are scheduled in this zone.")
        : t("Not set, so bookmark reminders are off. Pick the festival's time zone to turn them on.")}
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
          else if (isValidTimeZone(next.trim())) onChange(next.trim());
        }}
      />
    </FieldRow>
    <datalist id="app-timezone-options">
      {zones.map((zone) => <option key={zone} value={zone} />)}
    </datalist>
    </>
  );
}
