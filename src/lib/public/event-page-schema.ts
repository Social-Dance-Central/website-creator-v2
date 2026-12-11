/**
 * @file event-page-schema.ts
 * @description Schema.org `Event` for a sub-page that is about ONE event (Pages → Event
 * details). Search engines list an event from the page that describes it, so the block is
 * built per page, never for the whole site.
 *
 * Follows Google's Event rules (developers.google.com/search/docs/appearance/structured-data/event):
 * a name, a start date and an address are required; an unknown time is left out instead of
 * written as midnight; a time carries no UTC offset, so it is read in the venue's time zone.
 *
 * Pure and export-safe: the prerendered head and the client hook build the same block.
 */
import type { Page, Section } from "@/types";
import { toPlainText } from "@/lib/public/rich-text";
import { subPageHeadFields } from "@/lib/public/subpage-head";
import { normalizeWebsiteUrl } from "@shared/website-url";

type Json = Record<string, unknown>;

export type MissingEventField = "name" | "date" | "address";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Page content reaches exported sites unparsed, so every read is checked. */
function text(content: Json, key: string): string {
  const value = content[key];
  return typeof value === "string" ? value.trim() : "";
}

function matching(value: string, pattern: RegExp): string {
  return pattern.test(value) ? value : "";
}

function nextDay(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

/** Start and end; a party given only an end time (22:00–04:00) ends the next morning. */
function eventDates(content: Json): { startDate: string; endDate?: string } | null {
  const start = matching(text(content, "event_start_date"), DATE);
  if (!start || Number.isNaN(Date.parse(start))) return null;
  const startTime = matching(text(content, "event_start_time"), TIME);
  const endTime = matching(text(content, "event_end_time"), TIME);
  const at = (date: string, time: string) => (time ? `${date}T${time}:00` : date);
  const startDate = at(start, startTime);

  let end = matching(text(content, "event_end_date"), DATE);
  if (Number.isNaN(Date.parse(end))) end = "";
  if (!end && startTime && endTime) end = endTime > startTime ? start : nextDay(start);
  if (!end) return { startDate };
  const endDate = at(end, endTime);
  // An end before the start is a typing mistake: publish the start alone.
  const backwards = end < start || (end === start && startTime !== "" && endTime !== "" && endTime <= startTime);
  return backwards ? { startDate } : { startDate, endDate };
}

function eventAddress(content: Json): Json | null {
  const street = text(content, "event_street");
  const city = text(content, "event_city");
  if (!street && !city) return null;
  const postalCode = text(content, "event_postal_code");
  const country = text(content, "event_country");
  return {
    "@type": "PostalAddress",
    ...(street ? { streetAddress: street } : {}),
    ...(city ? { addressLocality: city } : {}),
    ...(postalCode ? { postalCode } : {}),
    ...(country ? { addressCountry: country } : {}),
  };
}

/** The typed price ("25", "12,50") as a number; 0 is a free event, undefined = none or unreadable. */
export function parseEventPrice(raw: unknown): number | undefined {
  if (typeof raw !== "string") return undefined;
  const value = raw.trim().replace(",", ".");
  return /^\d+$/.test(value) || /^\d+\.\d\d?$/.test(value) ? Number(value) : undefined;
}

function eventName(node: Section, content: Json): string {
  return text(content, "event_name") || toPlainText(node.label).trim();
}

/** What the page still needs before its event can be published as structured data. */
export function missingEventFields(node: Section): MissingEventField[] {
  const content = node.content as Json | undefined ?? {};
  const missing: MissingEventField[] = [];
  if (!eventName(node, content)) missing.push("name");
  if (!eventDates(content)) missing.push("date");
  if (!eventAddress(content)) missing.push("address");
  return missing;
}

/** The page's `Event`, or null when it is not an event page or a required detail is missing. */
export function buildEventPageSchema(page: Page, node: Section | undefined, origin: string): Json | null {
  if (!node) return null;
  const content = node.content as Json | undefined ?? {};
  if (content.event_enabled !== true) return null;
  const name = eventName(node, content);
  const dates = eventDates(content);
  const address = eventAddress(content);
  if (!name || !dates || !address) return null;

  const head = subPageHeadFields(page, node);
  const venue = text(content, "event_venue");
  const price = parseEventPrice(content.event_price);
  const ticketUrl = normalizeWebsiteUrl(text(content, "event_ticket_url"));
  const organizerUrl = normalizeWebsiteUrl(page.business_website) || origin;

  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name,
    ...(head.description ? { description: head.description } : {}),
    ...dates,
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: { "@type": "Place", ...(venue ? { name: venue } : {}), address },
    ...(head.ogImage ? { image: head.ogImage } : {}),
    ...(origin && node.page_slug ? { url: `${origin}/${node.page_slug}` } : {}),
    ...(price !== undefined
      ? {
          offers: {
            "@type": "Offer",
            price,
            priceCurrency: text(content, "event_currency") || "EUR",
            ...(ticketUrl ? { url: ticketUrl } : {}),
          },
        }
      : {}),
    ...(page.business_name
      ? { organizer: { "@type": "Organization", name: page.business_name, ...(organizerUrl ? { url: organizerUrl } : {}) } }
      : {}),
  };
}
