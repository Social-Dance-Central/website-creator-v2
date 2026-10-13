import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Clock } from "lucide-react";
import { FieldRow, fieldLabelClass } from "@/components/editor/shared/FieldRow";
import { ChromeItemList } from "@/components/editor/shared/ChromeItemList";
import { PanelFieldLabel } from "@/components/editor/shared/PanelGroup";
import { ToggleChip } from "@/components/editor/shared/ToggleChip";
import { useEditorLanguage } from "@/contexts/EditorLanguageContext";
import {
  BUSINESS_TYPE_OPTIONS,
  OPENING_HOURS_DAYS,
  parseCoordinate,
} from "@/lib/public/schema-org";
import { useTranslation } from "react-i18next";
import type { OpeningHoursRow, Page, Translation } from "@/types";
import type { UpdatePage } from "@/store";

interface FooterInfoEditorProps {
  page: Page;
  updatePage: UpdatePage;
  /** Hide the internal "Footer Information" heading + Card box (used when embedded
   * in a PanelGroup, which supplies its own title). Default false keeps standalone use. */
  hideHeading?: boolean;
}

/** A non-blank coordinate that does not parse to a finite number within ±limit. */
function isCoordinateInvalid(value: unknown, limit: number): boolean {
  const raw = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
  return raw !== "" && parseCoordinate(value, limit) === null;
}

type OpeningDay = (typeof OPENING_HOURS_DAYS)[number];

/**
 * Per-day short label (Spanish shows L M X J V S D) and full name (accessible name).
 * Literal `t()` calls so the i18n extractor sees every key.
 */
function useDayLabels(): Record<OpeningDay, { short: string; full: string }> {
  const { t } = useTranslation("editor");
  return {
    Monday: { short: t("Mon"), full: t("Monday") },
    Tuesday: { short: t("Tue"), full: t("Tuesday") },
    Wednesday: { short: t("Wed"), full: t("Wednesday") },
    Thursday: { short: t("Thu"), full: t("Thursday") },
    Friday: { short: t("Fri"), full: t("Friday") },
    Saturday: { short: t("Sat"), full: t("Saturday") },
    Sunday: { short: t("Sun"), full: t("Sunday") },
  };
}

/** Compact list of opening-hours rows (weekday toggles + opens/closes), published as JSON-LD. */
function OpeningHoursField({ page, updatePage }: { page: Page; updatePage: UpdatePage }) {
  const { t } = useTranslation("editor");
  const dayLabels = useDayLabels();
  const rows: OpeningHoursRow[] = page.business_opening_hours ?? [];

  // Read-modify-write against the LIVE page (see setT): `page` is a render snapshot.
  const mutate = (fn: (current: OpeningHoursRow[]) => OpeningHoursRow[]) => {
    updatePage((live) => ({ business_opening_hours: fn(live.business_opening_hours ?? []) }));
  };
  const patchRow = (index: number, patch: Partial<OpeningHoursRow>) => {
    mutate((current) => current.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  };
  const toggleDay = (index: number, day: string) => {
    mutate((current) =>
      current.map((r, i) => {
        if (i !== index) return r;
        const days = r.days.includes(day) ? r.days.filter((d) => d !== day) : [...r.days, day];
        return { ...r, days };
      }),
    );
  };

  return (
    <div role="group" aria-labelledby="business_opening_hours_label" className="flex flex-col gap-[var(--chrome-label-gap)]">
      <span id="business_opening_hours_label" className={fieldLabelClass}>{t("Opening hours")}</span>
      <div>
        <ChromeItemList
          items={rows}
          getKey={(row, i) => row.id ?? String(i)}
          reorderable={false}
          onAdd={() => {
            mutate((current) => [
              ...current,
              {
                id: crypto.randomUUID(),
                days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
                opens: "09:00",
                closes: "18:00",
              },
            ]);
          }}
          addLabel={t("Add hours")}
          emptyLabel={t("No opening hours added yet.")}
          renderItem={(row, index) => ({
            icon: <Clock />,
            label: t("Hours {{n}}", { n: index + 1 }),
            onDelete: () => { mutate((current) => current.filter((_, i) => i !== index)); },
            name: (
              <span className="truncate text-[12.5px] font-semibold text-chrome-ink-2">
                {t("Hours {{n}}", { n: index + 1 })}
              </span>
            ),
            control: (
              <div className="space-y-2">
                <div role="group" aria-label={t("Hours {{n}} days", { n: index + 1 })} className="flex flex-wrap gap-1">
                  {OPENING_HOURS_DAYS.map((day) => (
                    <ToggleChip
                      key={day}
                      label={dayLabels[day].short}
                      ariaLabel={dayLabels[day].full}
                      checked={row.days.includes(day)}
                      onChange={() => { toggleDay(index, day); }}
                    />
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <FieldRow label={t("Opens")} htmlFor={`business_hours_${String(index)}_opens`}>
                    <Input
                      id={`business_hours_${String(index)}_opens`}
                      type="time"
                      value={row.opens}
                      onChange={(e) => { patchRow(index, { opens: e.target.value }); }}
                    />
                  </FieldRow>
                  <FieldRow label={t("Closes")} htmlFor={`business_hours_${String(index)}_closes`}>
                    <Input
                      id={`business_hours_${String(index)}_closes`}
                      type="time"
                      value={row.closes}
                      onChange={(e) => { patchRow(index, { closes: e.target.value }); }}
                    />
                  </FieldRow>
                </div>
              </div>
            ),
          })}
        />
      </div>
      <p className="text-[length:var(--chrome-help-size)] text-chrome-ink-3">
        {t("Published to search engines as structured data. Add one row per group of days that share the same hours.")}
      </p>
    </div>
  );
}

export function FooterInfoEditor({ page, updatePage, hideHeading = false }: FooterInfoEditorProps) {
  const { t } = useTranslation("editor");
  const { isDefaultLanguage, getTranslatedValue, updateTranslation } = useEditorLanguage();

  const tv = (field: keyof Translation) =>
    (getTranslatedValue(page, field) as string | undefined) ?? "";

  const setT = (field: keyof Translation, value: string) => {
    if (isDefaultLanguage) {
      updatePage({ [field]: value });
    } else {
      // Read-modify-write against the LIVE page: `page` here is a render
      // snapshot, and writing the whole `translations` object back from it
      // reverts anything edited since that render (C8).
      updatePage((live) => ({
        translations: updateTranslation(live, field, value).translations,
      }));
    }
  };

  const Wrapper = hideHeading ? "div" : Card;

  return (
    <div className="space-y-4">
      {!hideHeading && <PanelFieldLabel>{t("Footer Information")}</PanelFieldLabel>}
      <Wrapper className={hideHeading ? "space-y-4" : "p-4 space-y-4"}>
        <FieldRow label={t("Business name")} htmlFor="business_name">
          <Input
            id="business_name"
            value={tv("business_name")}
            onChange={(e) => { setT("business_name", e.target.value); }}
            placeholder={t("Your Dance Studio")}
          />
        </FieldRow>

        <FieldRow label={t("Description")} htmlFor="business_description">
          <Textarea
            id="business_description"
            value={tv("business_description")}
            onChange={(e) => { setT("business_description", e.target.value); }}
            placeholder={t("A brief description of your business")}
            rows={3}
          />
        </FieldRow>

        <FieldRow
          label={t("Business type")}
          htmlFor="business_type"
          help={t("Sets the structured-data type search engines use for local SEO.")}
        >
          <Select
            value={page.business_type ?? "organization"}
            onValueChange={(value) => {
              updatePage({
                business_type: value && value !== "organization" ? value : undefined,
              });
            }}
          >
            <SelectTrigger id="business_type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {BUSINESS_TYPE_OPTIONS.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {t(opt.label)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldRow>

        <FieldRow label={t("Street address")} htmlFor="business_address">
          <Input
            id="business_address"
            value={page.business_address ?? ""}
            onChange={(e) => { updatePage({ business_address: e.target.value }); }}
            placeholder={t("123 Dance Street")}
          />
        </FieldRow>

        <div className="grid grid-cols-2 gap-3">
          <FieldRow label={t("City")} htmlFor="business_locality">
            <Input
              id="business_locality"
              value={page.business_locality ?? ""}
              onChange={(e) => { updatePage({ business_locality: e.target.value }); }}
              placeholder={t("City")}
            />
          </FieldRow>
          <FieldRow label={t("Region / state")} htmlFor="business_region">
            <Input
              id="business_region"
              value={page.business_region ?? ""}
              onChange={(e) => { updatePage({ business_region: e.target.value }); }}
              placeholder={t("Region")}
            />
          </FieldRow>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <FieldRow label={t("Postal code")} htmlFor="business_postal_code">
            <Input
              id="business_postal_code"
              value={page.business_postal_code ?? ""}
              onChange={(e) => { updatePage({ business_postal_code: e.target.value }); }}
              placeholder="00000"
            />
          </FieldRow>
          <FieldRow label={t("Country")} htmlFor="business_country">
            <Input
              id="business_country"
              value={page.business_country ?? ""}
              onChange={(e) => { updatePage({ business_country: e.target.value }); }}
              placeholder={t("Country")}
            />
          </FieldRow>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <FieldRow
            label={t("Latitude")}
            htmlFor="business_latitude"
            error={
              isCoordinateInvalid(page.business_latitude, 90)
                ? t("Enter a number between -90 and 90")
                : undefined
            }
          >
            <Input
              id="business_latitude"
              inputMode="decimal"
              value={String(page.business_latitude ?? "")}
              onChange={(e) => { updatePage({ business_latitude: e.target.value || undefined }); }}
              placeholder="40.4168"
            />
          </FieldRow>
          <FieldRow
            label={t("Longitude")}
            htmlFor="business_longitude"
            error={
              isCoordinateInvalid(page.business_longitude, 180)
                ? t("Enter a number between -180 and 180")
                : undefined
            }
          >
            <Input
              id="business_longitude"
              inputMode="decimal"
              value={String(page.business_longitude ?? "")}
              onChange={(e) => { updatePage({ business_longitude: e.target.value || undefined }); }}
              placeholder="-3.7038"
            />
          </FieldRow>
        </div>
        <p className="-mt-2 text-[length:var(--chrome-help-size)] text-chrome-ink-3">
          {t("Optional, for search engines only (structured data): adds the exact coordinates to the address above, which stays as is. Decimal degrees, e.g. 39.8628 / -4.0273; both are needed.")}
        </p>

        <OpeningHoursField page={page} updatePage={updatePage} />

        <FieldRow label={t("Email")} htmlFor="business_email">
          <Input
            id="business_email"
            type="email"
            value={page.business_email ?? ""}
            onChange={(e) => { updatePage({ business_email: e.target.value }); }}
            placeholder="hello@example.com"
          />
        </FieldRow>

        <FieldRow label={t("Phone")} htmlFor="business_phone">
          <Input
            id="business_phone"
            type="tel"
            value={page.business_phone ?? ""}
            onChange={(e) => { updatePage({ business_phone: e.target.value }); }}
            placeholder="+1 234 567 8900"
          />
        </FieldRow>

        <FieldRow label={t("Website")} htmlFor="business_website">
          <Input
            id="business_website"
            type="url"
            value={page.business_website ?? ""}
            onChange={(e) => { updatePage({ business_website: e.target.value }); }}
            placeholder="https://example.com"
          />
        </FieldRow>
      </Wrapper>
    </div>
  );
}
