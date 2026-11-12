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

/** "18:42" in the site language; "" without a time. */
export function timeOf(iso: string | null | undefined, lang: string): string {
  const at = iso ? new Date(iso) : null;
  return at && !Number.isNaN(at.getTime()) ? at.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" }) : "";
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

/**
 * The person a scanned or typed ticket code belongs to (a Ticket Tailor QR holds just the
 * ticket code): an exact match first, then ignoring case, spaces and hyphens; a valid
 * ticket wins over a cancelled one. The legacy `ticket_id` counts too. Null when no one has it.
 */
export function findByTicketCode(
  raw: string,
  attendees: readonly Attendee[],
  tickets: TicketsByAttendee,
): { attendee: Attendee; code: string; cancelled: boolean } | null {
  const code = raw.trim();
  if (!code) return null;
  const loose = (value: string) => value.replace(/[\s-]+/g, "").toUpperCase();
  for (const same of [(v: string) => v === code, (v: string) => loose(v) === loose(code)]) {
    let cancelled: { attendee: Attendee; code: string; cancelled: boolean } | null = null;
    for (const attendee of attendees) {
      for (const t of tickets.get(attendee.id) ?? []) {
        if (!same(t.external_id)) continue;
        if (t.status === "valid") return { attendee, code: t.external_id, cancelled: false };
        cancelled ??= { attendee, code: t.external_id, cancelled: true };
      }
      if (attendee.ticket_id && same(attendee.ticket_id)) return { attendee, code: attendee.ticket_id, cancelled: false };
    }
    if (cancelled) return cancelled;
  }
  return null;
}

/** The pass Artists and Quest Dancers get (when their ticket is not labelled with a full pass already). */
export const FULL_PASS = "Full pass";
const FULL_PASS_ROLES = [/\bartists?\b/i, /\b[gq]uest[\s-]*dancers?\b/i] as const;

/** "Artist" or "Quest Dancer" as the ticket type or pass kind writes it: those tickets come with a full pass. Null for any other ticket. */
export function fullPassRoleOf(ticket: Ticket): string | null {
  const label = `${ticket.ticket_type ?? ""} ${ticket.pass_kind ?? ""}`;
  for (const role of FULL_PASS_ROLES) {
    const found = role.exec(label)?.[0];
    if (found) return found.replace(/\s+/g, " ");
  }
  return null;
}

/** A valid ticket's pass kind: an Artist or Quest Dancer ticket counts as a full pass. */
export function ticketPassKind(ticket: Ticket): string {
  if (ticket.status !== "valid") return "";
  const kind = ticket.pass_kind?.trim() ?? "";
  return fullPassRoleOf(ticket) && !/full/i.test(kind) ? FULL_PASS : kind;
}

/** The passes an admin adding someone by hand chooses from (the list's own spelling wins). */
const MANUAL_PASSES = [[/full/i, FULL_PASS], [/battle/i, "Battle pass"]] as const;

/**
 * The passes to choose from when adding someone by hand: Full pass or Battle pass, spelled as
 * the list spells them. Empty on a project before schema 15 (tickets without the column),
 * which cannot store a pass.
 */
export function passChoices(tickets: Iterable<Ticket>): string[] {
  const kinds: string[] = [];
  let schema15 = false;
  for (const t of tickets) {
    if (t.pass_kind === undefined) continue;
    schema15 = true;
    const kind = t.pass_kind?.trim();
    if (kind) kinds.push(kind);
  }
  if (!schema15) return [];
  return MANUAL_PASSES.map(([pattern, fallback]) => kinds.find((k) => pattern.test(k)) ?? fallback);
}

/** The pass kinds of a person's valid tickets (schema 15), as labelled, without repeats. */
export function passKindsOf(tickets: readonly Ticket[]): string[] {
  const seen = new Map<string, string>();
  for (const t of tickets) {
    const kind = ticketPassKind(t);
    if (kind && !seen.has(kind.toLowerCase())) seen.set(kind.toLowerCase(), kind);
  }
  return [...seen.values()];
}

/** The ticket emails on more than one valid ticket: one buyer, several passes (the friends' among them). */
export function sharedTicketEmails(tickets: Iterable<Ticket>): ReadonlySet<string> {
  const seen = new Set<string>();
  const shared = new Set<string>();
  for (const t of tickets) {
    if (t.status !== "valid" || !t.match_email) continue;
    if (seen.has(t.match_email)) shared.add(t.match_email);
    else seen.add(t.match_email);
  }
  return shared;
}

/**
 * May the door give this person's ticket to a friend's email (schema 23): no app account yet,
 * and a valid ticket whose email bought another ticket too. The project checks the same.
 */
export function canGiveTicket(attendee: Attendee, tickets: readonly Ticket[], shared: ReadonlySet<string>): boolean {
  return attendee.assigned_email !== undefined && !attendee.user_id && tickets.some((t) => t.status === "valid" && t.match_email !== null && shared.has(t.match_email));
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
