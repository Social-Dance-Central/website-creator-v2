/**
 * @file event-details-group.tsx
 * @description Builds PageDetail's "Event details" PanelGroup: the date, place and price of
 * the ONE event a page is about. They are published as structured data for search engines
 * (`src/lib/public/event-page-schema.ts`), never as visible text. Returned as a plain
 * `<PanelGroup>` element for the same reason as `page-settings-group.tsx`. Only rendered by
 * the caller when the page owns a URL. Stored in the page node's `content` bag as `event_*`.
 */
import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { i18nextEditor } from "@/i18n/i18n";
import { DatePair } from "@/components/editor/shared/DatePair";
import { FieldRow } from "@/components/editor/shared/FieldRow";
import { PanelCallout } from "@/components/editor/shared/PanelCallout";
import { PanelGroup } from "@/components/editor/shared/PanelGroup";
import { PanelNote } from "@/components/editor/shared/PanelNote";
import { useInputUndoGesture } from "@/hooks/editor/use-undo-gesture";
import { eventDetailsSummary } from "@/lib/editor/panel-summaries";
import { missingEventFields, parseEventPrice, type MissingEventField } from "@/lib/public/event-page-schema";
import type { Section } from "@/types";

/** ISO 4217 codes offered for the ticket price. */
const CURRENCIES = ["EUR", "GBP", "USD", "CHF", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF", "RON", "CAD", "AUD", "MXN", "BRL", "ARS", "CLP", "COP"];

/** A text box whose whole edit is one undo step (it writes on every keystroke). */
function EventInput({ onValue, ...props }: Omit<ComponentProps<typeof Input>, "onChange" | "ref"> & { onValue: (value: string) => void }) {
  const { gesture, inputRef } = useInputUndoGesture();
  return (
    <Input
      {...props}
      ref={inputRef}
      onChange={(e) => {
        const { value } = e.target;
        gesture.run(() => { onValue(value); });
      }}
      className="h-9"
    />
  );
}

export function buildEventDetailsGroup({
  node,
  updateContent,
}: {
  node: Section;
  updateContent: (patch: Record<string, unknown>) => void;
}) {
  const t = i18nextEditor.t.bind(i18nextEditor);
  const content = node.content as Record<string, unknown>;
  const enabled = content.event_enabled === true;
  const read = (key: string) => (typeof content[key] === "string" ? content[key] : "");
  const field = (key: string) => ({
    value: read(key),
    onValue: (value: string) => { updateContent({ [key]: value }); },
  });
  const missing = missingEventFields(node);
  const missingText: Record<MissingEventField, string> = {
    name: t("Event name"),
    date: t("Start date"),
    address: t("Street or city"),
  };
  const price = read("event_price");

  return (
    <PanelGroup id="event-details-group"
      key="event-details"
      title={t("Event details")}
      summary={eventDetailsSummary(enabled, missing.length > 0)}
      toggle={{
        checked: enabled,
        onChange: (v) => { updateContent({ event_enabled: v }); },
        label: t("This page is about one event"),
      }}
    >
      <PanelNote>
        {t("Tells Google the date, place and price, so it can list the event. Visitors don't see these fields: write the same details on the page too.")}
      </PanelNote>
      {missing.length > 0 && (
        <PanelCallout lead={t("Not sent to search engines yet")}>
          <p>{t("Still missing: {{fields}}", { fields: missing.map((key) => missingText[key]).join(", ") })}</p>
        </PanelCallout>
      )}
      <FieldRow label={t("Event name")} help={t("Leave empty to use the page name.")}>
        <EventInput {...field("event_name")} placeholder={node.label} />
      </FieldRow>
      <DatePair
        start={{ value: read("event_start_date"), onChange: (v) => { updateContent({ event_start_date: v }); } }}
        end={{ value: read("event_end_date"), onChange: (v) => { updateContent({ event_end_date: v }); } }}
      />
      <div className="grid grid-cols-2 gap-2">
        <FieldRow label={t("Start time")}>
          <EventInput type="time" {...field("event_start_time")} />
        </FieldRow>
        <FieldRow label={t("End time")}>
          <EventInput type="time" {...field("event_end_time")} />
        </FieldRow>
      </div>
      <PanelNote>{t("Use the local time of the venue. Leave a time empty if it isn't decided yet.")}</PanelNote>
      <FieldRow label={t("Venue name")}>
        <EventInput {...field("event_venue")} />
      </FieldRow>
      <FieldRow label={t("Street and number")}>
        <EventInput {...field("event_street")} />
      </FieldRow>
      <div className="grid grid-cols-2 gap-2">
        <FieldRow label={t("Postal code")}>
          <EventInput {...field("event_postal_code")} />
        </FieldRow>
        <FieldRow label={t("City")}>
          <EventInput {...field("event_city")} />
        </FieldRow>
      </div>
      <FieldRow label={t("Country")}>
        <EventInput {...field("event_country")} />
      </FieldRow>
      <div className="grid grid-cols-2 gap-2">
        <FieldRow
          label={t("Price from")}
          help={t("Cheapest ticket, fees included. 0 = free.")}
          error={price.trim() !== "" && parseEventPrice(price) === undefined ? t("Enter a number, for example 25 or 12.50") : undefined}
        >
          <EventInput inputMode="decimal" {...field("event_price")} />
        </FieldRow>
        <FieldRow label={t("Currency")}>
          <Select value={read("event_currency") || "EUR"} onValueChange={(v) => { updateContent({ event_currency: v ?? "EUR" }); }}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {CURRENCIES.map((code) => <SelectItem key={code} value={code}>{code}</SelectItem>)}
            </SelectContent>
          </Select>
        </FieldRow>
      </div>
      <FieldRow label={t("Ticket link")} help={t("The page where people buy this event's ticket. Sent together with the price.")}>
        <EventInput type="url" {...field("event_ticket_url")} placeholder="https://" />
      </FieldRow>
    </PanelGroup>
  );
}
