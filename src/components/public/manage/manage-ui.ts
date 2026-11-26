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
// A down-chevron drawn in-theme so a native <select> keeps an arrow once `appearance-none`
// removes the browser one. `stroke='currentColor'` makes it follow `text-card-foreground`
// in both light and dark; no padding or width here, so each select keeps its own sizing.
const SELECT_ARROW =
  "bg-[url(\"data:image/svg+xml;charset=utf-8,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20viewBox='0%200%2024%2024'%20fill='none'%20stroke='currentColor'%20stroke-width='2'%20stroke-linecap='round'%20stroke-linejoin='round'%3E%3Cpath%20d='M6%209l6%206%206-6'/%3E%3C/svg%3E\")]";
/** Append to a native <select> so it drops the browser's white/native chrome and shows a themed chevron. */
export const selectChevron = `cursor-pointer appearance-none bg-no-repeat ${SELECT_ARROW}`;
/** The standard full-width <select> styling: matches `inputClass` but honours the app theme and draws its own arrow. */
export const selectClass =
  `w-full cursor-pointer appearance-none rounded-xl border border-border bg-card py-2.5 pl-3 pr-10 text-base text-card-foreground outline-none focus:ring-2 focus:ring-primary bg-no-repeat bg-[right_0.75rem_center] bg-[length:0.75rem] ${SELECT_ARROW}`;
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
const FULL_PASS_ROLES = [/\bartists?\b/i, /\b[gq]uest[\s-]*dancers?\b/i, /\bstaff\b/i] as const;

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

/** The ticket type that marks the full-pass roles, so the door reads "Artist · Full pass" (see fullPassRoleOf). */
const ARTIST_TICKET_TYPE = "Artist";
const QUEST_DANCER_TICKET_TYPE = "Quest Dancer";
const STAFF_TICKET_TYPE = "Staff";

/** A pass an admin can give by hand when adding someone on /manage. */
export interface PassChoice {
  /** Shown in the Add dropdown, and the option's value. */
  label: string;
  /** Stored as the ticket's pass_kind (the project's own Battle/Full spelling). */
  passKind: string;
  /** Stored as the ticket's ticket_type: "Artist"/"Quest Dancer" for a role pass, else the pass kind. */
  ticketType: string;
  /** Role passes (Artist, Quest Dancer) get an auto-generated ticket id with this prefix; a plain pass
   *  takes the Ticket Tailor code the person gives at the door. */
  autoIdPrefix?: string;
}

/**
 * The passes to choose from when adding someone by hand: Battle pass, Full pass, and the
 * full-pass roles (Artist, Quest Dancer, Staff), each spelled with the project's own Battle/Full wording.
 * Empty on a project before schema 15 (tickets without the column), which cannot store a pass.
 */
export function passChoices(tickets: Iterable<Ticket>): PassChoice[] {
  const kinds: string[] = [];
  let schema15 = false;
  for (const t of tickets) {
    if (t.pass_kind === undefined) continue;
    schema15 = true;
    const kind = t.pass_kind?.trim();
    if (kind) kinds.push(kind);
  }
  if (!schema15) return [];
  const battle = kinds.find((k) => /battle/i.test(k)) ?? "Battle pass";
  const full = kinds.find((k) => /full/i.test(k)) ?? FULL_PASS;
  return [
    { label: battle, passKind: battle, ticketType: battle },
    { label: full, passKind: full, ticketType: full },
    { label: `${full} ${ARTIST_TICKET_TYPE}`, passKind: full, ticketType: ARTIST_TICKET_TYPE, autoIdPrefix: "ARTIST" },
    { label: `${full} ${QUEST_DANCER_TICKET_TYPE}`, passKind: full, ticketType: QUEST_DANCER_TICKET_TYPE, autoIdPrefix: "QUESTDANCER" },
    { label: `${full} ${STAFF_TICKET_TYPE}`, passKind: full, ticketType: STAFF_TICKET_TYPE, autoIdPrefix: "STAFF" },
  ];
}

/** The auto-generated ticket id for a role pass given by hand: the type prefix and the person's desk code. */
export function autoPassTicketId(prefix: string, ref: string): string {
  return `${prefix}-${ref}`;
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

/** Every distinct pass kind present across all valid tickets (schema 15), most people first, for a filter dropdown. */
export function allPassKinds(tickets: Iterable<Ticket>): string[] {
  const counts = new Map<string, { label: string; count: number }>();
  for (const t of tickets) {
    const kind = ticketPassKind(t);
    if (!kind) continue;
    const key = kind.toLowerCase();
    const cur = counts.get(key);
    if (cur) cur.count += 1;
    else counts.set(key, { label: kind, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).map((v) => v.label);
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

/**
 * Which role bucket a person's free-text dance role falls in. The value is entered by hand or
 * imported, so spelling varies ("Role Rotation", "Rolerotation", "Leader", "Follower", "Switch").
 * Null when unset.
 */
export type DanceRoleBucket = "rotation" | "leader" | "follower" | "other";
export function danceRoleBucket(role: string | null | undefined): DanceRoleBucket | null {
  const r = role?.trim();
  if (!r) return null;
  if (/lead/i.test(r)) return "leader";
  if (/follow/i.test(r)) return "follower";
  if (/rol|rotat|switch|both|ambos|indistint/i.test(r)) return "rotation";
  return "other";
}

/**
 * The pass category a person's valid tickets put them in: an Artist, Quest Dancer or Staff ticket
 * (by its type or pass kind, see fullPassRoleOf) wins; any other valid ticket is a participant;
 * "none" is nobody with a valid ticket (a guest or door entry added without one).
 */
export type TicketCategory = "artist" | "quest" | "staff" | "participant" | "none";
export function personTicketCategory(tickets: readonly Ticket[]): TicketCategory {
  let hasValid = false;
  let artist = false;
  let quest = false;
  let staff = false;
  for (const t of tickets) {
    if (t.status !== "valid") continue;
    hasValid = true;
    const role = fullPassRoleOf(t);
    if (role && /artist/i.test(role)) artist = true;
    else if (role && /staff/i.test(role)) staff = true;
    else if (role) quest = true;
  }
  if (artist) return "artist";
  if (quest) return "quest";
  if (staff) return "staff";
  return hasValid ? "participant" : "none";
}

/** The admin attendee-list filters (schema 15/29): each dimension, "all" = no filter on it. */
export type RoleFilter = "all" | DanceRoleBucket | "unset";
export type CategoryFilter = "all" | TicketCategory;
/** The Team filter's sentinel for "people with no house set" (a real house name is any other value). */
export const TEAM_FILTER_NONE = "\u0000none";
export interface AttendeeFilters {
  /** Dance-role bucket, or "unset" for people with no role. */
  role: RoleFilter;
  /** A house/team name, TEAM_FILTER_NONE for no house, or "all". */
  team: string;
  /** Pass category (one per person): participant/artist/quest/staff/none. */
  category: CategoryFilter;
  /** A pass-kind label (matched case-insensitively), or "all". */
  kind: string;
}

/** Does this person pass every active admin filter (an "all" dimension never excludes)? */
export function passesAttendeeFilters(attendee: Attendee, personTickets: readonly Ticket[], f: AttendeeFilters): boolean {
  if (f.role !== "all" && (danceRoleBucket(attendee.dance_role) ?? "unset") !== f.role) return false;
  if (f.team !== "all") {
    const house = attendee.team?.trim() ?? "";
    if (f.team === TEAM_FILTER_NONE ? house !== "" : house !== f.team) return false;
  }
  if (f.category !== "all" && personTicketCategory(personTickets) !== f.category) return false;
  if (f.kind !== "all" && !passKindsOf(personTickets).some((k) => k.toLowerCase() === f.kind.toLowerCase())) return false;
  return true;
}

/** A roster overview (the Stats tab): counts computed from the attendees and their tickets already on the phone. */
export interface ManageStats {
  /** Everyone on the list. */
  total: number;
  /** Dance role split; `unset` is the people with no role. */
  roles: Record<DanceRoleBucket, number> & { unset: number };
  /** People whose app account is linked (schema 14 `user_id`). */
  linked: number;
  /** People who have checked in (their first wristband, schema 14). */
  checkedIn: number;
  /** People who made their profile public. */
  profilePublic: number;
  /** People with no email of their own (not linked; no own/assigned email; no ticket holder email —
   *  only a buyer's shared email, or none): they can't link the app until someone adds one. */
  noEmail: number;
  /** People by pass category (one per person, Artist/Quest Dancer winning). */
  categories: Record<TicketCategory, number>;
  /** The house/team split, as a whole ("all") and filtered to one pass category (Stats tab filter). */
  housesByCategory: Record<HouseFilter, HouseSplit>;
  /** People by pass kind (Full pass, Battle pass, …), most first; a person is counted in each distinct kind they hold. */
  passKinds: { name: string; count: number }[];
}

/** The categories the Stats "Houses" card can be filtered to. */
export type HouseFilter = "all" | "artist" | "quest" | "staff" | "participant";
export interface HouseSplit {
  /** People by house/team, most first (ties by name). */
  houses: { name: string; count: number }[];
  /** People in this group with no house set. */
  noHouse: number;
}

/** The entries of a name→count map, most first and ties by name. */
function rankedCounts(counts: ReadonlyMap<string, number>): { name: string; count: number }[] {
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function computeManageStats(attendees: readonly Attendee[], tickets: TicketsByAttendee): ManageStats {
  const roles = { rotation: 0, leader: 0, follower: 0, other: 0, unset: 0 };
  const categories = { artist: 0, quest: 0, staff: 0, participant: 0, none: 0 };
  const houseMaps: Record<HouseFilter, Map<string, number>> = { all: new Map(), artist: new Map(), quest: new Map(), staff: new Map(), participant: new Map() };
  const noHouse: Record<HouseFilter, number> = { all: 0, artist: 0, quest: 0, staff: 0, participant: 0 };
  const passKindCounts = new Map<string, number>();
  let linked = 0;
  let checkedIn = 0;
  let profilePublic = 0;
  let noEmail = 0;
  for (const a of attendees) {
    roles[danceRoleBucket(a.dance_role) ?? "unset"] += 1;
    const personTickets = tickets.get(a.id) ?? [];
    const cat = personTicketCategory(personTickets);
    categories[cat] += 1;
    for (const kind of passKindsOf(personTickets)) passKindCounts.set(kind, (passKindCounts.get(kind) ?? 0) + 1);
    // The house split counts everyone under "all", and the artist/quest/participant filters under their own group.
    const buckets: HouseFilter[] = cat === "none" ? ["all"] : ["all", cat];
    const house = a.team?.trim();
    for (const b of buckets) {
      if (house) houseMaps[b].set(house, (houseMaps[b].get(house) ?? 0) + 1);
      else noHouse[b] += 1;
    }
    // "Has an email set up" = already linked, or an own/assigned email, or a ticket carrying THEIR
    // holder email. A quest dancer/artist with none, or a friend on a group order whose ticket has
    // only the buyer's email (no holder email), counts as needing one.
    const hasEmail = Boolean(a.user_id) || Boolean(a.email) || Boolean(a.assigned_email) || personTickets.some((t) => t.status === "valid" && Boolean(t.holder_email));
    if (!hasEmail) noEmail += 1;
    if (a.user_id) linked += 1;
    if (a.checked_in_at) checkedIn += 1;
    if (a.profile_public) profilePublic += 1;
  }
  const split = (b: HouseFilter): HouseSplit => ({ houses: rankedCounts(houseMaps[b]), noHouse: noHouse[b] });
  return {
    total: attendees.length,
    roles,
    linked,
    checkedIn,
    profilePublic,
    noEmail,
    categories,
    housesByCategory: { all: split("all"), artist: split("artist"), quest: split("quest"), staff: split("staff"), participant: split("participant") },
    passKinds: rankedCounts(passKindCounts),
  };
}

/** The ticket summary under a person's name: ticket types (or ids), else the legacy ticket id, then the email. */
export function attendeeSubtitle(attendee: Attendee, tickets: readonly Ticket[], text: ManageText): string {
  const valid = tickets.filter((t) => t.status === "valid");
  const ticketText = valid.length
    ? valid.map((t) => t.pass_kind ?? t.ticket_type ?? text("ticketNumber", { ticket: t.external_id })).join(", ")
    : attendee.ticket_id ? text("ticketNumber", { ticket: attendee.ticket_id }) : "";
  return [ticketText, attendee.email].filter(Boolean).join(" · ") || text("noTicket");
}

/** One spreadsheet cell: quoted when needed; a leading = + - @ is neutralised so Excel never runs it as a formula. */
function csvCell(value: string | null | undefined): string {
  let v = value ?? "";
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** The attendance list as CSV (with a BOM so Excel reads accents): one row per person, in the given order. */
export function attendeesCsv(attendees: readonly Attendee[], tickets: TicketsByAttendee): string {
  const header = ["Name", "Code", "Email", "House", "Dance role", "Passes", "Ticket ids", "Wristband", "Checked in at", "Added as"];
  const lines = attendees.map((a) => {
    const valid = (tickets.get(a.id) ?? []).filter((t) => t.status === "valid");
    return [
      a.name,
      a.ref ?? "",
      a.assigned_email || a.email || "",
      a.team?.trim() ?? "",
      a.dance_role?.trim() ?? "",
      [...new Set(valid.map((t) => t.pass_kind ?? t.ticket_type ?? ""))].filter(Boolean).join("; "),
      (valid.length ? valid.map((t) => t.external_id) : a.ticket_id ? [a.ticket_id] : []).join("; "),
      a.wristband_id ?? "",
      a.checked_in_at ?? "",
      a.kind ?? "",
    ].map(csvCell).join(",");
  });
  return `\uFEFF${[header.join(","), ...lines].join("\r\n")}\r\n`;
}
