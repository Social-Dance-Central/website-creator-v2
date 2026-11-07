/**
 * @file manage-ui.ts
 * @description Small shared pieces of the `/manage` screens: the Tailwind class
 * strings every form control and button uses, the translator hook bound to the
 * site language and the attendee search predicate. Export-safe.
 */
import { useCallback } from "react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { tm, type ManageStringKey } from "@/lib/public/manage-strings";
import type { Attendee, Ticket } from "@/lib/public/organizer-api";

export { formatRef } from "@/lib/public/attendee-pass";

export const inputClass =
  "w-full rounded-xl border border-border bg-card px-3 py-2.5 text-base text-card-foreground outline-none focus:ring-2 focus:ring-primary";
export const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50";
export const ghostButton = "inline-flex items-center justify-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-semibold";

export type ManageText = (key: ManageStringKey, vars?: Record<string, string | number>) => string;

/** `/manage` strings in the site language (English outside a language provider). */
export function useManageText(): ManageText {
  const lang = usePublicLanguageCode();
  return useCallback((key, vars) => tm(key, lang, vars), [lang]);
}

/** The person's tickets by person id (schema 14; empty on an older project). */
export type TicketsByAttendee = ReadonlyMap<string, readonly Ticket[]>;

/**
 * Does the search match this person: name, email, the desk code (`ref`, typed with
 * or without the hyphen), the wristband, or any of their tickets (id, order, holder,
 * emails)?
 */
export function matches(attendee: Attendee, query: string, tickets: readonly Ticket[] = []): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const compact = q.replace(/[\s-]+/g, "");
  if (attendee.ref && compact.length >= 3 && attendee.ref.toLowerCase().includes(compact)) return true;
  const values = [attendee.name, attendee.ticket_id, attendee.email, attendee.wristband_id];
  for (const t of tickets) values.push(t.external_id, t.order_ref, t.holder_name, t.holder_email, t.buyer_email);
  return values.some((v) => v && v.toLowerCase().includes(q));
}

/** The ticket summary under a person's name: ticket types (or ids), else the legacy ticket id, then the email. */
export function attendeeSubtitle(attendee: Attendee, tickets: readonly Ticket[], text: ManageText): string {
  const valid = tickets.filter((t) => t.status === "valid");
  const ticketText = valid.length
    ? valid.map((t) => t.ticket_type ?? text("ticketNumber", { ticket: t.external_id })).join(", ")
    : attendee.ticket_id ? text("ticketNumber", { ticket: attendee.ticket_id }) : "";
  return [ticketText, attendee.email].filter(Boolean).join(" · ") || text("noTicket");
}
