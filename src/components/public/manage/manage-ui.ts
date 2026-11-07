/**
 * @file manage-ui.ts
 * @description Small shared pieces of the `/manage` screens: the Tailwind class
 * strings every form control and button uses, the translator hook bound to the
 * site language and the attendee search predicate. Export-safe.
 */
import { useCallback } from "react";
import { usePublicLanguageCode } from "@/components/public/PublicLanguageContext";
import { tm, type ManageStringKey } from "@/lib/public/manage-strings";
import type { Attendee, PointsAward, Ticket } from "@/lib/public/organizer-api";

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
  const values = [attendee.name, attendee.ticket_id, attendee.email, attendee.wristband_id, attendee.team];
  for (const t of tickets) values.push(t.external_id, t.order_ref, t.holder_name, t.holder_email, t.buyer_email, t.buyer_name, t.holder_alias);
  return values.some((v) => v && v.toLowerCase().includes(q));
}

/** The pass kinds of a person's valid tickets (schema 15), as labelled, without repeats. */
export function passKindsOf(tickets: readonly Ticket[]): string[] {
  const seen = new Map<string, string>();
  for (const t of tickets) {
    const kind = t.status === "valid" ? t.pass_kind?.trim() : "";
    if (kind && !seen.has(kind.toLowerCase())) seen.set(kind.toLowerCase(), kind);
  }
  return [...seen.values()];
}

/** A band printed for one pass going on someone without that pass: warn first. Unknown on either side = no warning. */
export function bandKindMismatch(bandKind: string | null | undefined, personKinds: readonly string[]): boolean {
  const kind = bandKind?.trim().toLowerCase();
  return Boolean(kind) && personKinds.length > 0 && !personKinds.some((k) => k.toLowerCase() === kind);
}

/** Personal points awards by person (schema 16), and the way to reload them after a change. */
export interface PointsData {
  byPerson: ReadonlyMap<string, readonly PointsAward[]>;
  reload: () => void;
}

/** The pass the codes of a batch are printed for, by code (schema 15; unlabelled codes are absent). */
export type BandKinds = ReadonlyMap<string, string>;

/** The ticket summary under a person's name: ticket types (or ids), else the legacy ticket id, then the email. */
export function attendeeSubtitle(attendee: Attendee, tickets: readonly Ticket[], text: ManageText): string {
  const valid = tickets.filter((t) => t.status === "valid");
  const ticketText = valid.length
    ? valid.map((t) => t.pass_kind ?? t.ticket_type ?? text("ticketNumber", { ticket: t.external_id })).join(", ")
    : attendee.ticket_id ? text("ticketNumber", { ticket: attendee.ticket_id }) : "";
  return [ticketText, attendee.email].filter(Boolean).join(" · ") || text("noTicket");
}
