/**
 * @file manage-sync.ts
 * @description The door phone's copy of the festival data on `/manage`, for slow internet:
 * the last list it downloaded (people, tickets, codes, blocked bands, awards) and a queue of
 * the wristbands and points given here that are not sent yet, plus the points scanner's own
 * queue of scans (schema 21; it keeps no list). The screen shows the list with
 * the queue applied on top, so a scan or a tap answers at once; the queue goes out in order
 * as the connection allows (use-manage-data.ts).
 *
 * Where it is kept: where the organizer session is (use-organizer-session.ts `staysSignedIn`):
 * on the phone (localStorage) on the staff app's own address, the origin no author page or
 * script shares; in memory for the open page on the site's address, where author scripts run.
 * Signing out deletes both. Export-safe.
 */
import { readStorageString, removeStorageItem, writeStorageString } from "@/lib/storage";
import {
  OrganizerApiError,
  organizerRoleOf,
  type Attendee,
  type OrganizerRole,
  type PointsAward,
  type ScoredClass,
  type Ticket,
  type WristbandBlock,
  type WristbandCode,
  type WristbandReplaceReason,
} from "./organizer-api";

/** Everything the screen loads, as the project last answered. */
export interface ManageData {
  /** Null: the signed-in email is not on the team. */
  role: OrganizerRole | null;
  attendees: Attendee[];
  tickets: Ticket[];
  codes: WristbandCode[];
  blocks: WristbandBlock[];
  awards: PointsAward[];
}

/** A change made on this phone and not sent yet. `at` is when it was made (ISO). */
export type PendingOp =
  | { id: string; kind: "assign"; at: string; attendeeId: string; wristbandId: string; replaceReason?: WristbandReplaceReason; move?: boolean }
  /** `id` is also the award's `client_ref` (schema 20); `tempId` (negative) stands for it until it is saved. */
  | { id: string; kind: "award"; at: string; attendeeId: string; points: number; reason: string | null; tempId: number }
  | { id: string; kind: "unaward"; at: string; awardId: number };

/** A points scan made on this phone and not sent yet (schema 21). `id` is also the award's `client_ref`. */
export type ScoreOp =
  | { id: string; kind: "class"; at: string; code: string; cls: ScoredClass }
  | { id: string; kind: "event"; at: string; code: string; eventId: string; eventName: string };

/** Where the copy is kept: the phone's storage, or memory for the open page. */
export interface ManageDeviceStore {
  read: (key: string) => string | null;
  write: (key: string, value: string) => void;
  remove: (key: string) => void;
}

export function createMemoryManageStore(): ManageDeviceStore {
  const items = new Map<string, string>();
  return {
    read: (key) => items.get(key) ?? null,
    write: (key, value) => {
      items.set(key, value);
    },
    remove: (key) => {
      items.delete(key);
    },
  };
}

/** localStorage; a full or unavailable storage keeps working without it. */
export const browserManageStore: ManageDeviceStore = {
  read: (key) => readStorageString(key),
  write: (key, value) => {
    writeStorageString(key, value);
  },
  remove: (key) => {
    removeStorageItem(key);
  },
};

const snapshotKey = (backendUrl: string) => `sdc-manage-snapshot:${backendUrl}`;
const outboxKey = (backendUrl: string) => `sdc-manage-outbox:${backendUrl}`;
const scoreOutboxKey = (backendUrl: string) => `sdc-manage-score-outbox:${backendUrl}`;

/** Small choices kept with the session: this organizer's role, the admin's "View as", the scanner's room. */
export type ManageChoice = "role" | "view" | "score-place";
const choiceKey = (name: ManageChoice, backendUrl: string) => `sdc-manage-${name}:${backendUrl}`;

export function loadManageChoice(store: ManageDeviceStore, backendUrl: string, name: ManageChoice): unknown {
  return parse(store.read(choiceKey(name, backendUrl)));
}

export function saveManageChoice(store: ManageDeviceStore, backendUrl: string, name: ManageChoice, value: unknown): void {
  if (value === null || value === undefined) store.remove(choiceKey(name, backendUrl));
  else store.write(choiceKey(name, backendUrl), JSON.stringify(value));
}

interface Snapshot extends ManageData {
  v: 1;
  email: string;
  savedAt: string;
}

const parse = (text: string | null): unknown => {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
};

/** The last list this organizer downloaded on this phone, with when; null for another organizer or none. */
export function loadSnapshot(store: ManageDeviceStore, backendUrl: string, email: string): { data: ManageData; savedAt: string } | null {
  const s = parse(store.read(snapshotKey(backendUrl))) as Partial<Snapshot> | null;
  if (!s || s.v !== 1 || s.email !== email || typeof s.savedAt !== "string") return null;
  const lists = [s.attendees, s.tickets, s.codes, s.blocks, s.awards];
  // A snapshot from before schema 21 says "staff" (door).
  const role = s.role === null ? null : organizerRoleOf(s.role);
  if (!lists.every(Array.isArray) || role === null && s.role !== null) return null;
  const { attendees = [], tickets = [], codes = [], blocks = [], awards = [] } = s;
  return { data: { role, attendees, tickets, codes, blocks, awards }, savedAt: s.savedAt };
}

export function saveSnapshot(store: ManageDeviceStore, backendUrl: string, email: string, data: ManageData, savedAt: string): void {
  const snapshot: Snapshot = { v: 1, email, savedAt, ...data };
  store.write(snapshotKey(backendUrl), JSON.stringify(snapshot));
}

export function loadOutbox(store: ManageDeviceStore, backendUrl: string): PendingOp[] {
  const ops = parse(store.read(outboxKey(backendUrl)));
  return Array.isArray(ops) ? (ops as PendingOp[]).filter((op) => typeof op.id === "string" && typeof op.kind === "string") : [];
}

export function saveOutbox(store: ManageDeviceStore, backendUrl: string, ops: readonly PendingOp[]): void {
  if (ops.length) store.write(outboxKey(backendUrl), JSON.stringify(ops));
  else store.remove(outboxKey(backendUrl));
}

export function loadScoreOutbox(store: ManageDeviceStore, backendUrl: string): ScoreOp[] {
  const ops = parse(store.read(scoreOutboxKey(backendUrl)));
  if (!Array.isArray(ops)) return [];
  return ops.filter((op): op is ScoreOp => {
    const o = (typeof op === "object" && op !== null ? op : {}) as Record<string, unknown>;
    return typeof o.id === "string" && typeof o.code === "string" && (o.kind === "class" || o.kind === "event");
  });
}

export function saveScoreOutbox(store: ManageDeviceStore, backendUrl: string, ops: readonly ScoreOp[]): void {
  if (ops.length) store.write(scoreOutboxKey(backendUrl), JSON.stringify(ops));
  else store.remove(scoreOutboxKey(backendUrl));
}

/** Changes made here and not sent yet: wristbands and points, and points scans. */
export function pendingOnDevice(store: ManageDeviceStore, backendUrl: string): number {
  return loadOutbox(store, backendUrl).length + loadScoreOutbox(store, backendUrl).length;
}

/** Sign-out: the list and the queues leave the phone. */
export function forgetManageDevice(store: ManageDeviceStore, backendUrl: string): void {
  store.remove(snapshotKey(backendUrl));
  store.remove(outboxKey(backendUrl));
  store.remove(scoreOutboxKey(backendUrl));
  for (const name of ["role", "view", "score-place"] as const) store.remove(choiceKey(name, backendUrl));
}

/** A random uuid (the queue id, and an award's `client_ref`). */
export function newOpId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const byName = (a: Attendee, b: Attendee) => a.name.localeCompare(b.name);
const older = (a: Attendee, b: Attendee) => Date.parse(a.updated_at) < Date.parse(b.updated_at);

/**
 * Changed rows into the list: a row replaces the one with its id unless that one is newer
 * (an answer that left before a save on this phone arrives after it). Sorted by name.
 */
export function mergeAttendees(list: readonly Attendee[], changed: readonly Attendee[]): Attendee[] {
  const byId = new Map(list.map((a) => [a.id, a]));
  for (const row of changed) {
    const current = byId.get(row.id);
    if (!current || !older(row, current)) byId.set(row.id, row);
  }
  return [...byId.values()].sort(byName);
}

/** A full list replaces the current one (people removed elsewhere go), keeping a newer row already here. */
export function replaceAttendees(current: readonly Attendee[], fresh: readonly Attendee[]): Attendee[] {
  const byId = new Map(current.map((a) => [a.id, a]));
  return fresh.map((row) => {
    const mine = byId.get(row.id);
    return mine && older(row, mine) ? mine : row;
  }).sort(byName);
}

/** Changed tickets into the list: a ticket replaces the one with its id, a new one is added. */
export function mergeTickets(list: readonly Ticket[], changed: readonly Ticket[]): Ticket[] {
  const byId = new Map(list.map((t) => [t.id, t]));
  for (const row of changed) byId.set(row.id, row);
  return [...byId.values()];
}

/** The newest `updated_at` in the list (where the next "changed since" starts), or null. */
export function latestChange(rows: readonly { updated_at?: string }[]): string | null {
  let latest: string | null = null;
  for (const { updated_at: at } of rows) if (at && (!latest || Date.parse(at) > Date.parse(latest))) latest = at;
  return latest;
}

/** The list as the screen shows it: the project's answer with the queued changes applied, in order. */
export function applyPending(data: ManageData, ops: readonly PendingOp[]): ManageData {
  if (!ops.length) return data;
  const people = new Map(data.attendees.map((a) => [a.id, a]));
  let blocks = data.blocks;
  let awards = data.awards;
  for (const op of ops) {
    if (op.kind === "award") {
      awards = [...awards, { id: op.tempId, attendee_id: op.attendeeId, points: op.points, reason: op.reason, created_at: op.at }];
      continue;
    }
    if (op.kind === "unaward") {
      awards = awards.filter((a) => a.id !== op.awardId);
      continue;
    }
    const person = people.get(op.attendeeId);
    if (!person || person.wristband_id === op.wristbandId) continue;
    if (op.move) {
      for (const a of people.values()) if (a.wristband_id === op.wristbandId) people.set(a.id, { ...a, wristband_id: null });
    }
    const old = person.wristband_id;
    if (old && (op.replaceReason === "lost" || op.replaceReason === "damaged") && !blocks.some((b) => b.wristband_id === old)) {
      blocks = [...blocks, { wristband_id: old, reason: op.replaceReason, attendee_name: person.name, blocked_at: op.at }];
    }
    people.set(person.id, { ...person, wristband_id: op.wristbandId, wristband_attached_at: op.at, checked_in_at: person.checked_in_at ?? op.at });
  }
  return { ...data, attendees: data.attendees.map((a) => people.get(a.id) ?? a), blocks, awards };
}

/**
 * What the project would answer to attaching `wristbandId` to the person, known from the list:
 * a blocked band, or one someone else wears (unless `move`). Same errors as `assign_wristband()`,
 * so the screens explain them the same way. Null when nothing stands in the way.
 */
export function localAssignError(data: ManageData, attendeeId: string, wristbandId: string, move = false): OrganizerApiError | null {
  const block = data.blocks.find((b) => b.wristband_id === wristbandId);
  if (block) return new OrganizerApiError("invalid", 400, "wristband_blocked", "23514", "wristband_blocked", { detail: block.reason });
  const holder = data.attendees.find((a) => a.wristband_id === wristbandId && a.id !== attendeeId);
  if (holder && !move) return new OrganizerApiError("conflict", 409, "wristband_taken", "23505", "wristband_taken", { owner: holder.name });
  return null;
}

/**
 * Try again later: no connection, a session being renewed, a project that is busy (429, a
 * statement timeout, a gateway 5xx) or answered without a database error. A database error
 * (a limit reached, a refused value) is refused for good.
 */
export function isRetryable(err: unknown): boolean {
  if (!(err instanceof OrganizerApiError)) return true;
  if (err.kind === "network" || err.kind === "auth") return true;
  return err.kind === "server" && (err.code === "" || err.code === "57014" || err.status === 429 || err.status >= 502);
}
