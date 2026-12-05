/**
 * @file organizer-api.ts
 * @description The published app's client for the festival app backend (the
 * festival's own Supabase project, see supabase-app/), used by the management
 * screen (`/manage`): organizers sign in with an emailed one-time code and manage
 * attendees — the people behind tickets and wristbands. Plain `fetch` against the
 * project's Auth and REST APIs with the PUBLIC anon key the page was published
 * with; row-level security in the project (`is_app_organizer()`) is the gate, so
 * nothing here is privileged. No Supabase SDK: the app bundle stays small and the
 * calls are explicit. Where the session lives is injected (`sessionStore`), and the
 * DEFAULT is memory only (`createMemoryOrganizerSessionStore`): this module
 * ships to the published app, where any editor's Script or Shortcode block runs on the
 * app origin, so page-readable storage there would hand it the organizer's refresh
 * token — a caller that forgets the store must fail safe. The editor opts
 * in to localStorage explicitly (`persistentOrganizerSessionStore`; author scripts
 * never run on the editor origin, and logout clears it). Export-safe: no editor imports.
 */

import {
  EMAIL_RE,
  LOGOUT_PATH,
  classifyRefreshAnswer,
  createBackendCall,
  gotrueMessage,
  isTokenFresh,
  singleFlight,
  loadStoredSession,
  parseTokenAnswer,
  refreshTokenRequest,
  saveStoredSession,
  type BackendCallInit,
  type BackendDeps,
} from "./app-backend-client";
import { appBackendFromPage, type AppBackendPublic } from "./app-backend-public";
import { removeStorageItemsWithPrefix, type EnumerableStorage } from "../storage";
import { WRISTBAND_ID_PATTERN, generateWristbandId } from "./wristband-id";
import { ANNOUNCEMENT_TEAM_MAX, DEFAULT_ANNOUNCEMENT_KIND, announcementKind, announcementTeamColor, type AnnouncementKind } from "@shared/announcement-kinds";

export { appBackendFromPage };
export type { AppBackendPublic };

export interface OrganizerSession {
  accessToken: string;
  refreshToken: string;
  /** Epoch seconds. */
  expiresAt: number;
  email: string;
}

export const ORGANIZER_SESSION_KEY = "sdc-organizer-session";

/**
 * Sessions are kept per festival project: the editor can be signed in to several
 * festivals' projects in one browser (one per app page).
 */
export function organizerSessionKey(backendUrl: string): string {
  return `${ORGANIZER_SESSION_KEY}:${backendUrl.replace(/^https?:\/\//, "")}`;
}

/**
 * Forget every festival project's organizer session stored in this browser (the editor's logout: the
 * next person at a shared computer must not inherit organizer access to attendee data). Local only:
 * the stored tokens are removed, the project is not called (the editor does not hold each project's
 * anon key at logout). The prefix covers every `sdc-organizer-session:<project host>` key and the
 * unscoped `sdc-organizer-session` default. Returns the removed keys.
 */
export function forgetOrganizerSessions(storage?: EnumerableStorage | null): string[] {
  return removeStorageItemsWithPrefix(ORGANIZER_SESSION_KEY, storage);
}

export function loadOrganizerSession(key: string = ORGANIZER_SESSION_KEY): OrganizerSession | null {
  return loadStoredSession(key, "email");
}

/** Storage errors are swallowed (private mode): the session then lasts the page. */
export function saveOrganizerSession(session: OrganizerSession | null, key: string = ORGANIZER_SESSION_KEY): void {
  saveStoredSession(key, session);
}

/** Where an organizer client keeps its session, per festival project key (`organizerSessionKey`). */
export interface OrganizerSessionStore {
  load: (key: string) => OrganizerSession | null;
  save: (key: string, session: OrganizerSession | null) => void;
}

/**
 * localStorage, so staff stay signed in across reloads. For origins that run no author scripts:
 * the EDITOR's, and the published `/manage` on the staff app's own address (use-organizer-session.ts).
 */
export const persistentOrganizerSessionStore: OrganizerSessionStore = {
  load: (key) => loadOrganizerSession(key),
  save: (key, session) => { saveOrganizerSession(session, key); },
};

/**
 * Memory only: the tokens live as long as the page, so a reload signs the organizer out (they sign
 * in again with a code). The published app's `/manage` uses it on the site's own address: script that
 * other editors add to the site runs on that origin and could read anything in localStorage /
 * sessionStorage (on the staff app's own address it saves the session instead).
 */
export function createMemoryOrganizerSessionStore(): OrganizerSessionStore {
  const sessions = new Map<string, OrganizerSession>();
  return {
    load: (key) => sessions.get(key) ?? null,
    save: (key, session) => {
      if (session) sessions.set(key, session);
      else sessions.delete(key);
    },
  };
}

export type OrganizerErrorKind = "network" | "auth" | "forbidden" | "conflict" | "invalid" | "server";

export class OrganizerApiError extends Error {
  readonly kind: OrganizerErrorKind;
  readonly status: number;
  /** PostgREST / Postgres error code when known (e.g. "23505"). */
  readonly code: string;
  /**
   * Stable id of an error the client itself raises ("bad_email", "code_wrong",
   * "wristband_taken"…), so the UI can translate it without matching English text.
   * Empty for errors that come from the backend (use `code` / `status` for those).
   */
  readonly reason: string;
  /** Values the translated message needs (e.g. `{ owner }` for "wristband_taken"). */
  readonly params: Readonly<Record<string, string>>;
  constructor(kind: OrganizerErrorKind, status: number, message: string, code = "", reason = "", params: Readonly<Record<string, string>> = {}) {
    super(message);
    this.name = "OrganizerApiError";
    this.kind = kind;
    this.status = status;
    this.code = code;
    this.reason = reason;
    this.params = params;
  }
}

export interface Attendee {
  id: string;
  name: string;
  email: string | null;
  ticket_id: string | null;
  wristband_id: string | null;
  profile_public: boolean;
  photo_url: string | null;
  bio: string | null;
  instagram: string | null;
  website: string | null;
  notes: string | null;
  wristband_attached_at: string | null;
  updated_at: string;
  /** Schema 14 identity columns: absent when the project is older. The 7-character code for the desk. */
  ref?: string;
  kind?: AttendeeKind;
  /** The attendee account linked to this person (one account = one person). */
  user_id?: string | null;
  link_method?: string | null;
  /** The first wristband; never undone. */
  checked_in_at?: string | null;
  /** Schema 15: the team chosen at checkout (by team name) or set at the desk, and the dance role. */
  team?: string | null;
  dance_role?: string | null;
  /** Schema 18: the email the buyer gave this ticket to (it replaces the ticket emails for sign-in). */
  assigned_email?: string | null;
  /** Schema 26: an artist's clickable link-box image on the public profile (an https URL); opens `website`. */
  link_image_url?: string | null;
}

/** How a person came in (schema 14): from the ticket list, as a guest, paying at the door, or added by hand. */
export type AttendeeKind = "ticket" | "guest" | "door" | "manual";

/** One imported ticket (schema 14): unique per source and ticket id, never deleted (void instead). */
export interface Ticket {
  id: string;
  attendee_id: string;
  /** `tickettailor`, `other-platform`, `manual`, …: ticket ids are unique per source only. */
  source: string;
  external_id: string;
  order_ref: string | null;
  ticket_type: string | null;
  holder_name: string | null;
  holder_email: string | null;
  buyer_email: string | null;
  /** The email an account must prove to claim it: the holder's, else the buyer's. */
  match_email: string | null;
  status: "valid" | "void";
  /** A complete list of this source no longer has it (refund?): review it. */
  missing_since: string | null;
  email_changed_at: string | null;
  /** When the ticket last changed (an import); absent in a list kept on the phone by an older build. */
  updated_at?: string;
  /** Schema 15: Full pass, Battle pass, …: the same in the app, a different wristband at the door. */
  pass_kind?: string | null;
  /** Schema 15: the buyer's name (on every ticket of an order) and the attendee's own answer. */
  buyer_name?: string | null;
  holder_alias?: string | null;
}

/** A band that may not be attached again (schema 14). */
export interface WristbandBlock {
  wristband_id: string;
  reason: "lost" | "damaged" | "void";
  attendee_name: string | null;
  blocked_at: string;
}

/** One personal points award (schema 16): ±1–1000 points, why, when. */
export interface PointsAward {
  id: number;
  attendee_id: string;
  points: number;
  reason: string | null;
  created_at: string;
}

/**
 * A festival team member's role (schema 21): admins do everything, door runs the entrance,
 * score only scans points; door_score (schema 29) does both, never as an admin. Schemas 16–20
 * call door "staff" (read as door here).
 */
export type OrganizerRole = "admin" | "door" | "score" | "door_score";

/** A role as the project answers it: schema 16–20's "staff" is door. */
export function organizerRoleOf(value: unknown): OrganizerRole | null {
  if (value === "staff") return "door";
  return value === "admin" || value === "door" || value === "score" || value === "door_score" ? value : null;
}

/** A special event (a battle) and the points it gives a person (schema 21; `repeatable` schema 28). */
export interface PointsEvent {
  id: string;
  name: string;
  points: number;
  /** Schema 28: give the points on every scan (a battle), not once per person. */
  repeatable?: boolean;
  /** Schema 32: a score-role team member (not only an admin) may give this event's points. */
  scoreAllowed?: boolean;
}

/** What the points scanner needs (schema 21): the points one class gives, and (admins) the events. */
export interface ScoreSetup {
  classPoints: number;
  events: PointsEvent[];
}

/** A preset amount for a team-points quick button (schema 27). */
export interface TeamPreset {
  id: string;
  name: string;
  points: number;
}

/** A team's current scoreboard total (schema 27). */
export interface TeamScore {
  teamId: string;
  points: number;
}

/** What the /manage team-points screen needs (schema 27): the presets and every team's current total. */
export interface TeamPointsSetup {
  presets: TeamPreset[];
  teams: TeamScore[];
  /** Lower-cased team name → its members' personal points, part of the team's score (schema 34; empty before). */
  members: Record<string, number>;
}

/** Adjusting a team's score returns (schema 27) the delta added and the team's new total. */
export interface TeamScoreResult {
  teamId: string;
  points: number;
  total: number;
}

/** A class of the published schedule a scan is for: `sessionRef` = `<schedule section id>/<session id>`, times ISO. */
export interface ScoredClass {
  sessionRef: string;
  room: string;
  title: string;
  start: string;
  end: string;
  /** Points to give for this session, when it overrides the festival's class points
   *  (the schedule's per-session `points`, e.g. a Chore Challenge worth 4). Omitted
   *  (or undefined) = the normal class points. */
  points?: number;
  /** Minutes before `start` the scan window opens (a party = 0). Omitted = the default 20. */
  before?: number;
  /** Minutes after `start` the scan window closes (a party arrival = 30, closing = 120).
   *  Omitted = the default 20. */
  after?: number;
}

/**
 * The project's answer to a scan (schema 21): `scored`, `already` (this class or event),
 * `busy` (scored in another room at that time: `room`, `reason`), `closed` (schema 22: not
 * within 20 minutes of the class's start), `unknown` (no one wears the code) or `blocked` (a
 * lost or damaged band). Name, team and points come with a person.
 */
export interface ScoreAnswer {
  status: "scored" | "already" | "busy" | "closed" | "unknown" | "blocked";
  name?: string;
  team?: string | null;
  /** What this scan gave (0 unless scored). */
  points?: number;
  total?: number;
  room?: string;
  reason?: string | null;
}

const SCORE_STATUSES = new Set<ScoreAnswer["status"]>(["scored", "already", "busy", "closed", "unknown", "blocked"]);

export interface TeamMember {
  email: string;
  role: OrganizerRole;
}

/** Most points one award gives or takes (the points_awards CHECK and award_points()). */
export const POINTS_AWARD_MAX = 1000;

/** One row of a ticket list, as `import_tickets()` takes it. */
export interface TicketImportRow {
  external_id: string;
  holder_name?: string | null;
  /** Schema 15 fields (an older project ignores them). */
  holder_alias?: string | null;
  buyer_name?: string | null;
  pass_kind?: string | null;
  instagram?: string | null;
  team?: string | null;
  dance_role?: string | null;
  holder_email?: string | null;
  buyer_email?: string | null;
  ticket_type?: string | null;
  order_ref?: string | null;
  status?: "valid" | "void";
}

/** What an import did (or, for a dry run, would do). */
export interface TicketImportReport {
  import_id: string | null;
  dry_run: boolean;
  rows: number;
  people_created: number;
  tickets_new: number;
  tickets_grouped: number;
  tickets_updated: number;
  tickets_unchanged: number;
  tickets_voided: number;
  tickets_revived: number;
  tickets_missing_now: number;
  tickets_missing_total: number;
  emails_changed: number;
  bad_emails: number;
  accounts_linked: number;
  accounts_ambiguous: number;
  skipped: number;
  skipped_rows: { row: number; reason: string; external_id?: string }[];
}

/** Most rows one import takes (import_tickets() in supabase-app/migrations/0014_attendee_identity.sql). */
export const MAX_TICKETS_PER_IMPORT = 5000;
/** A ticket source id (the same CHECK as tickets.source). */
export const TICKET_SOURCE_PATTERN = /^[a-z0-9][a-z0-9_-]{0,39}$/;
/** Why a band is replaced: lost and damaged block it for good, swap does not. */
export type WristbandReplaceReason = "lost" | "damaged" | "swap";

/** A generated wristband code (schema 4 registry). */
export interface WristbandCode {
  id: string;
  batch: string;
  /** `https://<app host>` printed in the code's QR. */
  base_url: string;
  created_at: string;
  /** Schema 15: the pass this batch is printed for ("Battle pass"); null = any. */
  pass_kind?: string | null;
}

/** Largest batch generated in one go (printers take a CSV of this size easily). */
export const MAX_CODES_PER_BATCH = 5000;
const CODE_COLUMNS_SCHEMA_4 = "id,batch,base_url,created_at";
const CODE_COLUMNS = [CODE_COLUMNS_SCHEMA_4 + ",pass_kind", CODE_COLUMNS_SCHEMA_4] as const;
const INSERT_CHUNK = 500;

/** An announcement row with its delivery log (Notifications plugin). */
export interface Announcement {
  id: string;
  title: string;
  body: string | null;
  url: string | null;
  /** Schema 10 (normalized: `info` for rows from before it and on a schema-9 project). */
  kind: AnnouncementKind;
  /** Schema 25, a house announcement: the house's name and colour, and "only this house". */
  team?: string | null;
  team_color?: string | null;
  team_only?: boolean;
  /** ISO; in the future = scheduled. */
  publish_at: string;
  created_at: string;
  /** Set by the app server once the push fan-out ran. */
  sent_at: string | null;
  announcement_deliveries: { sent: number; failed: number; finished_at: string | null }[] | null;
}

/** What an organizer writes (the app server owns created_by and sent_at). */
export interface AnnouncementInput {
  title: string;
  body?: string | null;
  url?: string | null;
  /** ISO; omitted = now. */
  publish_at?: string;
  /** Schema 10; omitted or `info` = an untyped announcement (accepted by a schema-9 project too). */
  kind?: AnnouncementKind;
  /** Schema 25, with kind `team` (required there): the house it comes from, and whether only its members get it. */
  team?: { name: string; color?: string; keys: readonly string[]; only: boolean };
}

/** organizer_push_stats(): subscribed phones and the ones that keep failing. */
export interface PushStats {
  subscribers: number;
  stale: number;
}

/** One option's live vote count for the Stats tab (schema 31). */
/** One free-text question's anonymous answers (newest first), for the Stats tab. */
export interface PollTextAnswers {
  pollId: string;
  answers: string[];
}

/** One survey in the admin report (schema 39): its settings, the definition it was
 *  published with, the per-team tally and the anonymous answers (random order). From schema
 *  42 the backend sends only the latest 1000 answers, with the total and `truncated`. */
export interface SurveyReport {
  surveyId: string;
  title?: string;
  points: number;
  open: boolean;
  definition: unknown;
  submissions: number;
  /** Submissions that earned points (signed-in account with a pass, first time; schema 40). */
  counted: number;
  teams: { team: string | null; submissions: number; points: number }[];
  responses: Record<string, unknown>[];
  /** Every response the survey received (before schema 42: the ones sent). */
  responsesTotal: number;
  /** Only the latest responses were sent (schema 42: more than 1000). */
  truncated: boolean;
}

export interface PollTally {
  pollId: string;
  optionId: string;
  votes: number;
}

const ANNOUNCEMENT_DELIVERY_COLUMNS = "created_at,sent_at,announcement_deliveries(sent,failed,finished_at)";
/**
 * The announcement columns, newest schema first: a project before schema 25 has no house
 * columns, one at schema 9 no `kind`, and PostgREST refuses a select naming a column the
 * project lacks (Postgres 42703), so a read falls back to the next set.
 */
const ANNOUNCEMENT_COLUMN_SETS = [
  `id,title,body,url,publish_at,kind,team,team_color,team_only,${ANNOUNCEMENT_DELIVERY_COLUMNS}`,
  `id,title,body,url,publish_at,kind,${ANNOUNCEMENT_DELIVERY_COLUMNS}`,
  `id,title,body,url,publish_at,${ANNOUNCEMENT_DELIVERY_COLUMNS}`,
] as const;

/**
 * live_scores bounds (schema 1 CHECKs: team_id 1–80 chars, points ±1e9) and the most teams one publish may
 * hold: the same numbers as `publish_live_scores()` (schema 13) and the media-CDN route
 * (server/web/routes/live-scores.ts), pinned by live-scores-bounds.parity.test.ts.
 */
export const LIVE_SCORE_TEAM_ID_MAX = 80;
export const LIVE_SCORE_POINTS_MAX = 1_000_000_000;
export const LIVE_SCORE_TEAMS_MAX = 200;

/** Is this team id → points entry inside the live-score bounds (id 1–80 chars, points finite and within ±1e9)? */
export function isLiveScoreEntry(teamId: string, points: unknown): boolean {
  return teamId.length >= 1 && teamId.length <= LIVE_SCORE_TEAM_ID_MAX
    && typeof points === "number" && Number.isFinite(points) && Math.abs(points) <= LIVE_SCORE_POINTS_MAX;
}

/** PostgREST's answer for an RPC the project does not have yet (a schema-12 project has no publish_live_scores). */
function isMissingFunction(error: unknown): boolean {
  return error instanceof OrganizerApiError && (error.code === "PGRST202" || error.status === 404);
}

/** A feature the festival project's schema does not have yet: an admin runs the setup SQL again. */
function needsSetup(): OrganizerApiError {
  return new OrganizerApiError("invalid", 404, "The festival project needs its newest setup.", "PGRST202", "needs_setup");
}

/** A scan answer as the screens use it (an unexpected one is an error, not a guess). */
function scoreAnswer(data: unknown): ScoreAnswer {
  const a = (typeof data === "object" && data !== null ? data : {}) as Partial<ScoreAnswer>;
  if (!a.status || !SCORE_STATUSES.has(a.status)) throw new OrganizerApiError("server", 200, "The festival project did not answer the scan.");
  return a as ScoreAnswer;
}

/** A table the project does not have yet (PostgREST: PGRST205, older 42P01, or a 404). */
function isMissingTable(error: unknown): boolean {
  return error instanceof OrganizerApiError && (error.code === "PGRST205" || error.code === "42P01" || error.status === 404);
}

/** A column a select names that the project does not have (an older schema): Postgres 42703. */
function isMissingColumn(error: unknown): boolean {
  return error instanceof OrganizerApiError && error.code === "42703";
}

/** A missing `kind` column (schema 9): 42703 on select, PGRST204 on insert. */
function isMissingKindColumn(error: unknown): boolean {
  return error instanceof OrganizerApiError && (error.code === "42703" || error.code === "PGRST204");
}

/**
 * `announcement_deliveries` is keyed by `announcement_id` (primary key = foreign key), so
 * PostgREST embeds it as ONE object (or null), not a list. Read either shape into a list, so
 * the history finds the delivery counts instead of showing "Sending…" for ever.
 */
const deliveriesOf = (value: unknown): Announcement["announcement_deliveries"] => {
  if (Array.isArray(value)) return value as NonNullable<Announcement["announcement_deliveries"]>;
  return value && typeof value === "object" ? [value as NonNullable<Announcement["announcement_deliveries"]>[number]] : null;
};

const withKind = (row: unknown): Announcement => {
  const { team, team_color: teamColor, team_only: teamOnly, ...a } = row as Announcement;
  const kind = announcementKind((a as { kind?: unknown }).kind);
  const base = { ...a, announcement_deliveries: deliveriesOf(a.announcement_deliveries) };
  // A house announcement keeps its house (a row without one reads as info); every other type has none.
  if (kind === "team" && typeof team === "string" && team) {
    return { ...base, kind, team, team_color: announcementTeamColor(teamColor) ?? null, team_only: teamOnly === true };
  }
  return { ...base, kind: kind === "team" ? DEFAULT_ANNOUNCEMENT_KIND : kind };
};

/** Read with the newest column set the project has (see ANNOUNCEMENT_COLUMN_SETS). */
async function withAnnouncementColumns<T>(read: (columns: string) => Promise<T>): Promise<T> {
  for (const columns of ANNOUNCEMENT_COLUMN_SETS.slice(0, -1)) {
    try {
      return await read(columns);
    } catch (err) {
      if (!isMissingKindColumn(err)) throw err;
    }
  }
  return read(ANNOUNCEMENT_COLUMN_SETS[2]);
}

/**
 * The columns organizers write. Never `profile_public`: a profile is private unless
 * the attendee makes it public (schema 6 revokes the organizers' grant on it).
 */
export type AttendeeInput = Partial<Pick<Attendee, "name" | "email" | "ticket_id" | "wristband_id" | "photo_url" | "bio" | "instagram" | "website" | "notes" | "team" | "dance_role" | "link_image_url">>;

const ATTENDEE_COLUMNS_SCHEMA_13 = "id,name,email,ticket_id,wristband_id,profile_public,photo_url,bio,instagram,website,notes,wristband_attached_at,updated_at";
const ATTENDEE_COLUMNS_SCHEMA_14 = ATTENDEE_COLUMNS_SCHEMA_13 + ",ref,kind,user_id,link_method,checked_in_at";
const ATTENDEE_COLUMNS_SCHEMA_15 = ATTENDEE_COLUMNS_SCHEMA_14 + ",team,dance_role";
/** Newest first: a project that refuses a column (42703) is read with the next set. */
const ATTENDEE_COLUMNS_SCHEMA_18 = ATTENDEE_COLUMNS_SCHEMA_15 + ",assigned_email";
const ATTENDEE_COLUMNS = [ATTENDEE_COLUMNS_SCHEMA_18 + ",link_image_url", ATTENDEE_COLUMNS_SCHEMA_18, ATTENDEE_COLUMNS_SCHEMA_15, ATTENDEE_COLUMNS_SCHEMA_14, ATTENDEE_COLUMNS_SCHEMA_13] as const;
const TICKET_COLUMNS_SCHEMA_14 = "id,attendee_id,source,external_id,order_ref,ticket_type,holder_name,holder_email,buyer_email,match_email,status,missing_since,email_changed_at,updated_at";
const TICKET_COLUMNS = [TICKET_COLUMNS_SCHEMA_14 + ",pass_kind,buyer_name,holder_alias", TICKET_COLUMNS_SCHEMA_14] as const;
const BLOCK_COLUMNS = "wristband_id,reason,attendee_name,blocked_at";
/** Supabase's PostgREST caps a response at 1000 rows: page through with Range. */
export const PAGE_SIZE = 1000;

interface Deps extends BackendDeps {
  /** Test seam for code generation. */
  newCode?: () => string;
  /**
   * Where the session lives. Default: a new memory-only store, so a published-app caller can
   * never persist organizer tokens by omission; the editor passes `persistentOrganizerSessionStore`.
   */
  sessionStore?: OrganizerSessionStore;
}

type Json = Record<string, unknown>;
type CallInit = BackendCallInit;

/**
 * Schema 14's functions raise a stable slug as the message (`wristband_taken`) with the
 * detail (who wears it) in `details`: it becomes the error's `reason`, which the screens translate.
 */
const BACKEND_SLUG = /^[a-z][a-z_]{2,40}$/;
/** The SQLSTATEs those functions raise with a slug (forbidden, conflict, invalid, blocked, rate limited). */
const SLUG_CODES = new Set(["42501", "23505", "22023", "23514", "23503", "54000"]);

function errorFrom(status: number, body: unknown, fallback: string): OrganizerApiError {
  const b = (typeof body === "object" && body !== null ? body : {}) as Json;
  const message = gotrueMessage(b, ["error", "details"]);
  const code = typeof b.code === "string" ? b.code : "";
  const slug = SLUG_CODES.has(code) && typeof b.message === "string" && BACKEND_SLUG.test(b.message) ? b.message : "";
  const detail = typeof b.details === "string" ? b.details : "";
  const params: Record<string, string> = !detail ? {} : slug === "wristband_taken" ? { owner: detail } : { detail };
  if (status === 401) return new OrganizerApiError("auth", status, message ?? "Your session has ended. Sign in again.", code);
  if (status === 403 || code === "42501") return new OrganizerApiError("forbidden", status, "This email is not an organizer of this app.", code, slug, params);
  if (status === 409 || code === "23505") return new OrganizerApiError("conflict", status, message ?? "Already in use.", code, slug, params);
  if (status === 400 || status === 422 || code === "23514" || code === "22P02" || code === "22023") return new OrganizerApiError("invalid", status, message ?? "Invalid value.", code, slug, params);
  if (status === 429) return new OrganizerApiError("server", status, "Too many attempts. Wait a moment and try again.", code);
  return new OrganizerApiError("server", status, message ?? fallback, code, slug, params);
}

/**
 * Organizer client for one app backend. `getSession` / `setSession` let the UI own
 * the session state; an expired access token is refreshed once before a call,
 * and a 401 from the project refreshes once and retries (the session ends only when the refresh is revoked).
 */
export function createOrganizerApi(backend: AppBackendPublic, deps: Deps = {}) {
  const newCode = deps.newCode ?? (() => generateWristbandId());
  const now = deps.now ?? (() => Date.now());
  const sessionKey = organizerSessionKey(backend.url);
  const sessionStore = deps.sessionStore ?? createMemoryOrganizerSessionStore();
  let session: OrganizerSession | null = sessionStore.load(sessionKey);
  const listeners = new Set<(session: OrganizerSession | null) => void>();

  const setSession = (next: OrganizerSession | null) => {
    session = next;
    sessionStore.save(sessionKey, next);
    for (const listener of listeners) listener(next);
  };

  const call = createBackendCall(backend, deps, () => new OrganizerApiError("network", 0, "No connection. Check the wifi or mobile data and try again."));

  const sessionFrom = (body: unknown, email: string): OrganizerSession => {
    const answer = parseTokenAnswer(body, now);
    if (!answer) throw new OrganizerApiError("server", 200, "The sign-in answer was incomplete.");
    return { accessToken: answer.accessToken, refreshToken: answer.refreshToken, expiresAt: answer.expiresAt, email: typeof answer.user.email === "string" ? answer.user.email : email };
  };

  /**
   * One refresh at a time (singleFlight): parallel calls share it. Only a refresh GoTrue refuses as
   * revoked (classifyRefreshAnswer) signs the organizer out; 429, 5xx and network errors keep the
   * session and throw a retryable error. A sign-out while the refresh ran wins over its answer.
   */
  const refreshSession = singleFlight(async (): Promise<OrganizerSession> => {
    const started = session;
    if (!started) throw new OrganizerApiError("auth", 401, "Sign in to continue.");
    const refresh = refreshTokenRequest(started.refreshToken);
    const { status, body } = await call(refresh.path, refresh.init);
    const verdict = classifyRefreshAnswer(status, body);
    if (verdict === "revoked") {
      if (session === started) setSession(null);
      throw new OrganizerApiError("auth", 401, "Your session has ended. Sign in again.");
    }
    if (verdict === "unavailable") {
      throw new OrganizerApiError("server", status, status === 429 ? "Too many attempts. Wait a moment and try again." : "The app backend is not answering right now. Try again in a moment.");
    }
    const next = sessionFrom(body, started.email);
    if (session !== started) throw new OrganizerApiError("auth", 401, "Sign in to continue.");
    setSession(next);
    return next;
  });

  /** Refresh when the token is within a minute of expiring (see refreshSession). */
  const ensureFresh = async (): Promise<OrganizerSession> => {
    if (!session) throw new OrganizerApiError("auth", 401, "Sign in to continue.");
    if (isTokenFresh(session.expiresAt, now)) return session;
    return refreshSession();
  };

  /**
   * An authenticated REST call. A 401 ("JWT expired" and the like) first renews the session once
   * (refreshSession is single-flight and ends the session only on a definite revocation) and retries;
   * if the renewed token is still refused, the organizer is signed out.
   */
  const rest = async (path: string, init: CallInit = {}): Promise<{ data: unknown; headers: Headers }> => {
    const attempt = async (token: string) => call("/rest/v1" + path, { ...init, headers: { Authorization: "Bearer " + token, ...init.headers } });
    const current = await ensureFresh();
    let { status, body, headers } = await attempt(current.accessToken);
    if (status === 401) {
      // (If a concurrent call already renewed the session, just retry with its token.)
      const renewed = session && session.accessToken !== current.accessToken ? session : await refreshSession();
      ({ status, body, headers } = await attempt(renewed.accessToken));
      if (status === 401) {
        setSession(null);
        throw errorFrom(status, body, "Signed out.");
      }
    }
    if (status < 200 || status >= 300) throw errorFrom(status, body, "The app backend answered with an error.");
    return { data: body, headers };
  };

  /** Rows from a REST answer (anything else is treated as none). */
  const rows = (data: unknown): Attendee[] => (Array.isArray(data) ? (data as Attendee[]) : []);
  const codeRows = (data: unknown): WristbandCode[] => (Array.isArray(data) ? (data as WristbandCode[]) : []);

  // Schemas 14 and 15 added columns; an older project refuses a select naming them (42703). Each
  // table steps down to the next column set once per client, so an older project keeps working.
  const columnFallback = (sets: readonly string[]) => {
    let level = 0;
    return async <T>(task: (columns: string) => Promise<T>): Promise<T> => {
      for (;;) {
        try {
          return await task(sets[level] ?? sets[sets.length - 1] ?? "");
        } catch (err) {
          if (level >= sets.length - 1 || !isMissingColumn(err)) throw err;
          level += 1;
        }
      }
    };
  };
  const withAttendeeColumns = columnFallback(ATTENDEE_COLUMNS);
  const withTicketColumns = columnFallback(TICKET_COLUMNS);
  const withCodeColumns = columnFallback(CODE_COLUMNS);
  /** Every row of a table, 1000 at a time; [] on a project without the table (older schema). */
  const listAll = async <T>(path: string): Promise<T[]> => {
    const all: T[] = [];
    try {
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data } = await rest(path, { headers: { Range: `${String(from)}-${String(from + PAGE_SIZE - 1)}`, "Range-Unit": "items" } });
        const page = Array.isArray(data) ? (data as T[]) : [];
        all.push(...page);
        if (page.length < PAGE_SIZE) break;
      }
    } catch (err) {
      if (isMissingTable(err)) return [];
      throw err;
    }
    return all;
  };

  /** A schema-21 function; a project without it says `needs_setup` (an admin runs the setup SQL again). */
  const scoreRpc = async (name: string, args: Json): Promise<unknown> => {
    try {
      return (await rest("/rpc/" + name, { method: "POST", body: JSON.stringify(args) })).data;
    } catch (err) {
      if (isMissingFunction(err)) throw needsSetup();
      throw err;
    }
  };

  return {
    get session() {
      return session;
    },
    onSession(listener: (session: OrganizerSession | null) => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Step 1: the project emails a one-time code to `email`. */
    async requestCode(email: string): Promise<void> {
      const address = email.trim().toLowerCase();
      if (!EMAIL_RE.test(address)) throw new OrganizerApiError("invalid", 400, "Enter a valid email address.", "", "bad_email");
      const { status, body } = await call("/auth/v1/otp", { method: "POST", body: JSON.stringify({ email: address, create_user: true }) });
      if (status < 200 || status >= 300) throw errorFrom(status, body, "The code could not be sent.");
    },

    /** Step 2: exchange the emailed code for a session. */
    async verifyCode(email: string, code: string): Promise<OrganizerSession> {
      const address = email.trim().toLowerCase();
      const token = code.replace(/\s+/g, "");
      if (!token) throw new OrganizerApiError("invalid", 400, "Enter the code from the email.", "", "code_required");
      const { status, body } = await call("/auth/v1/verify", { method: "POST", body: JSON.stringify({ type: "email", email: address, token }) });
      if (status < 200 || status >= 300) {
        const err = errorFrom(status, body, "The code was not accepted.");
        throw err.kind === "auth" || err.kind === "forbidden" ? new OrganizerApiError("invalid", status, "That code is wrong or has expired. Request a new one.", err.code, "code_wrong") : err;
      }
      const next = sessionFrom(body, address);
      setSession(next);
      return next;
    },

    /**
     * Sign THIS device out. `scope=local` revokes only this session's refresh token: GoTrue's default
     * (`global`) would sign out every door phone sharing the organizer's email, and the editor.
     */
    async signOut(): Promise<void> {
      const current = session;
      setSession(null);
      if (current) {
        await call(LOGOUT_PATH, { method: "POST", headers: { Authorization: "Bearer " + current.accessToken } }).catch(() => undefined);
      }
    },

    /** A fresh access token for the app's own server (announcement dispatch, prune). */
    async accessToken(): Promise<string> {
      return (await ensureFresh()).accessToken;
    },

    /**
     * Newest 50 announcements (scheduled ones included) with their delivery logs. A project
     * still at schema 9 (no `kind`) is read without it: every row is then `info`.
     */
    async listAnnouncements(): Promise<Announcement[]> {
      const query = "&order=publish_at.desc&limit=50";
      const { data } = await withAnnouncementColumns((columns) => rest(`/announcements?select=${columns}${query}`));
      return Array.isArray(data) ? data.map(withKind) : [];
    },

    /**
     * Save an announcement. `kind` is sent only when it is not `info`, so an untyped
     * announcement still saves on a schema-9 project; a typed one there, or a house one
     * before schema 25, fails with reason "kind_unsupported" (the project must run the
     * latest setup SQL).
     */
    async createAnnouncement(input: AnnouncementInput): Promise<Announcement> {
      const title = input.title.trim();
      if (!title) throw new OrganizerApiError("invalid", 400, "Enter a title.", "", "title_required");
      const kind = announcementKind(input.kind);
      const body: Record<string, unknown> = { title, body: input.body?.trim() || null, url: input.url?.trim() || null };
      if (input.publish_at) body.publish_at = input.publish_at;
      if (kind !== DEFAULT_ANNOUNCEMENT_KIND) body.kind = kind;
      if (kind === "team") {
        const name = input.team?.name.trim().slice(0, ANNOUNCEMENT_TEAM_MAX) ?? "";
        if (!name) throw new OrganizerApiError("invalid", 400, "Pick a house.", "", "team_required");
        const keys = (input.team?.keys ?? []).slice(0, 3);
        body.team = name;
        body.team_color = announcementTeamColor(input.team?.color) ?? null;
        body.team_keys = keys;
        body.team_only = input.team?.only === true && keys.length > 0;
      }
      const post = (columns: string) => rest(`/announcements?select=${columns}`, {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(body),
      });
      const outOfDate = (code: string) => new OrganizerApiError("invalid", 400, "This festival backend is out of date: run the latest setup SQL (Admin → App backend) to send typed announcements.", code, "kind_unsupported");
      // The newest columns first; an older project gets the columns it has, as long as what
      // is written fits it (a house before schema 25, a type at schema 9: "kind_unsupported").
      const [latest, schema10, schema9] = ANNOUNCEMENT_COLUMN_SETS;
      let data: unknown;
      try {
        ({ data } = await post(latest));
      } catch (err) {
        if (!(err instanceof OrganizerApiError)) throw err;
        // A house announcement before schema 25: no house columns (PGRST204), or the kind CHECK refuses it (23514).
        if (body.team !== undefined && (isMissingKindColumn(err) || err.code === "23514")) throw outOfDate(err.code);
        if (!isMissingKindColumn(err)) throw err;
        try {
          ({ data } = await post(schema10));
        } catch (err10) {
          if (!isMissingKindColumn(err10)) throw err10;
          if (body.kind !== undefined) throw outOfDate((err10 as OrganizerApiError).code);
          ({ data } = await post(schema9));
        }
      }
      const row = Array.isArray(data) ? (data[0] as unknown) : undefined;
      if (!row) throw new OrganizerApiError("server", 200, "The announcement was not returned.");
      return withKind(row);
    },

    /**
     * Edit one announcement that has not been sent yet (the organizer changes its title,
     * message, link, type, house or scheduled time). The filter pins `sent_at=is.null`, so
     * an announcement the app server has already claimed (mid-send) or sent is left alone and
     * updates zero rows ("announcement_sent"): editing it then would race the dispatcher.
     *
     * Unlike a create, `kind` is written on every save so switching a typed announcement back
     * to `info` clears the type, and the house columns are written (or cleared to null) to
     * follow the chosen type. The same schema fallback as {@link createAnnouncement} keeps an
     * older project working: a house edit needs schema 25 ("kind_unsupported"), a typed one
     * schema 10, and a plain one saves even at schema 9 (where `kind` is dropped).
     */
    async updateAnnouncement(id: string, input: AnnouncementInput): Promise<Announcement> {
      const title = input.title.trim();
      if (!title) throw new OrganizerApiError("invalid", 400, "Enter a title.", "", "title_required");
      const kind = announcementKind(input.kind);
      const base: Record<string, unknown> = { title, body: input.body?.trim() || null, url: input.url?.trim() || null, kind };
      if (input.publish_at) base.publish_at = input.publish_at;
      // House columns follow the type: a house announcement carries its house, every other
      // type clears any house the row held. Both need schema 25; a plain edit on an older
      // project drops them (the row never had a house there).
      const teamCols: Record<string, unknown> = (() => {
        if (kind !== "team") return { team: null, team_color: null, team_keys: [], team_only: false };
        const name = input.team?.name.trim().slice(0, ANNOUNCEMENT_TEAM_MAX) ?? "";
        if (!name) throw new OrganizerApiError("invalid", 400, "Pick a house.", "", "team_required");
        const keys = (input.team?.keys ?? []).slice(0, 3);
        return { team: name, team_color: announcementTeamColor(input.team?.color) ?? null, team_keys: keys, team_only: input.team?.only === true && keys.length > 0 };
      })();
      const filter = `id=eq.${encodeURIComponent(id)}&sent_at=is.null`;
      const patch = (columns: string, payload: Record<string, unknown>) => rest(`/announcements?${filter}&select=${columns}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(payload),
      });
      const outOfDate = (code: string) => new OrganizerApiError("invalid", 400, "This festival backend is out of date: run the latest setup SQL (Admin → App backend) to send typed announcements.", code, "kind_unsupported");
      const [latest, schema10, schema9] = ANNOUNCEMENT_COLUMN_SETS;
      let data: unknown;
      try {
        ({ data } = await patch(latest, { ...base, ...teamCols }));
      } catch (err) {
        if (!(err instanceof OrganizerApiError)) throw err;
        // A house announcement before schema 25: no house columns (PGRST204), or the kind CHECK refuses it (23514).
        if (kind === "team" && (isMissingKindColumn(err) || err.code === "23514")) throw outOfDate(err.code);
        if (!isMissingKindColumn(err)) throw err;
        try {
          // Pre-25: write content + kind only (there is no house to clear).
          ({ data } = await patch(schema10, base));
        } catch (err10) {
          if (!isMissingKindColumn(err10)) throw err10;
          if (kind !== DEFAULT_ANNOUNCEMENT_KIND) throw outOfDate((err10 as OrganizerApiError).code);
          const noKind = { ...base };
          delete noKind.kind;
          ({ data } = await patch(schema9, noKind));
        }
      }
      const row = Array.isArray(data) ? (data[0] as unknown) : undefined;
      // Zero rows: RLS refused it (not an organizer), or it was already sent/removed.
      if (!row) throw new OrganizerApiError("invalid", 409, "This announcement was already sent or removed.", "", "announcement_sent");
      return withKind(row);
    },

    /**
     * Teams & scores → "Publish scores" into the festival project (organizers only, RLS):
     * the scoreboard becomes exactly `points` (team id → points) and the PROJECT's clock
     * stamps the publish time, never the editor's. Like `publish_live_scores()` and the
     * media-CDN route, it refuses before anything is written: more than
     * LIVE_SCORE_TEAMS_MAX teams ("too_many_teams"), and any entry outside the CHECKs
     * (team id 1–80 chars, points finite and within ±1e9: "score_out_of_bounds", with the
     * team id). Leaving such an entry out instead would DELETE that team from the live
     * scoreboard (the publish keeps only the teams it is given) while reporting success.
     * Schema 13: ONE call, `publish_live_scores()`, one transaction. A project still at
     * schema 12 (no such function: PGRST202 / 404) gets the older separate requests:
     * upsert the points, delete the teams that left, delete and re-insert
     * live_scores_meta (its `updated_at` takes the column default). The published app's
     * server.js reads the time, the points and the time again (`/api/live-scores`) and
     * serves them only when both times match, so it never pairs a new time with older
     * points. Returns the new time.
     */
    async publishLiveScores(points: Readonly<Record<string, number>>): Promise<{ updatedAt: string }> {
      const entries = Object.entries(points);
      if (entries.length > LIVE_SCORE_TEAMS_MAX) {
        throw new OrganizerApiError("invalid", 400, "Too many teams", "", "too_many_teams", { max: String(LIVE_SCORE_TEAMS_MAX) });
      }
      const outOfBounds = entries.find(([id, n]) => !isLiveScoreEntry(id, n));
      if (outOfBounds) {
        throw new OrganizerApiError("invalid", 400, "A team id or score is out of bounds", "", "score_out_of_bounds", {
          team: outOfBounds[0],
          max: String(LIVE_SCORE_POINTS_MAX),
        });
      }
      const rowsToWrite = entries.map(([team_id, n]) => ({ team_id, points: n }));
      try {
        const { data } = await rest("/rpc/publish_live_scores", {
          method: "POST",
          body: JSON.stringify({ points: Object.fromEntries(rowsToWrite.map((r) => [r.team_id, r.points])) }),
        });
        if (typeof data !== "string" || !data) throw new OrganizerApiError("server", 200, "The festival project did not confirm the scores.");
        return { updatedAt: data };
      } catch (err) {
        if (!isMissingFunction(err)) throw err;
      }
      // Schema 12: the separate requests.
      if (rowsToWrite.length > 0) {
        await rest("/live_scores", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify(rowsToWrite),
        });
      }
      // Teams that are no longer on the scoreboard.
      const keep = rowsToWrite.map((r) => `"${r.team_id.replace(/["\\]/g, (c) => `\\${c}`)}"`).join(",");
      await rest(keep ? `/live_scores?team_id=not.in.${encodeURIComponent(`(${keep})`)}` : "/live_scores?team_id=not.is.null", {
        method: "DELETE",
        headers: { Prefer: "return=minimal" },
      });
      await rest("/live_scores_meta?id=eq.1", { method: "DELETE", headers: { Prefer: "return=minimal" } });
      const { data } = await rest("/live_scores_meta?select=updated_at", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({ id: 1 }),
      });
      const row = Array.isArray(data) ? (data[0] as { updated_at?: unknown } | undefined) : undefined;
      if (typeof row?.updated_at !== "string") throw new OrganizerApiError("server", 200, "The festival project did not confirm the scores.");
      return { updatedAt: row.updated_at };
    },

    /**
     * Delete one announcement. RLS filters a delete the session may not make to ZERO rows
     * with a 204, so the deleted rows are returned and counted: a published
     * announcement that is still visible after a zero-row delete means this session is not
     * an organizer ("forbidden"); one that is gone was already deleted elsewhere (success).
     */
    async deleteAnnouncement(id: string): Promise<void> {
      const filter = `id=eq.${encodeURIComponent(id)}`;
      const { data } = await rest(`/announcements?${filter}&select=id`, {
        method: "DELETE",
        headers: { Prefer: "return=representation" },
      });
      if (Array.isArray(data) && data.length > 0) return;
      const { data: still } = await rest(`/announcements?${filter}&select=id`);
      if (Array.isArray(still) && still.length > 0) {
        throw new OrganizerApiError("forbidden", 403, "This email is not an organizer of this app.", "", "not_organizer");
      }
    },

    async pushStats(): Promise<PushStats> {
      const { data } = await rest("/rpc/organizer_push_stats", { method: "POST", body: "{}" });
      const row = Array.isArray(data) ? (data[0] as Partial<PushStats> | undefined) : undefined;
      const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" ? Number(v) || 0 : 0);
      return { subscribers: count(row?.subscribers), stale: count(row?.stale) };
    },

    /**
     * Every attendee, by name. Also the organizer check: a signed-in address that is
     * not listed in app_organizers sees an empty list, which the UI reports as such.
     */
    async listAttendees(): Promise<Attendee[]> {
      return withAttendeeColumns(async (columns) => {
        const all: Attendee[] = [];
        for (let from = 0; ; from += PAGE_SIZE) {
          const { data } = await rest(`/attendees?select=${columns}&order=name.asc,id.asc`, {
            headers: { Range: `${String(from)}-${String(from + PAGE_SIZE - 1)}`, "Range-Unit": "items" },
          });
          const page = rows(data);
          all.push(...page);
          if (page.length < PAGE_SIZE) break;
        }
        return all;
      });
    },

    /**
     * The attendees changed since `since` (an ISO time from an earlier answer: `updated_at`
     * is set by the project on every change, a wristband included), oldest change first,
     * at most PAGE_SIZE: a full page means more changed (an import), so reload the list.
     */
    async listAttendeesChangedSince(since: string): Promise<Attendee[]> {
      return withAttendeeColumns(async (columns) => {
        const { data } = await rest(`/attendees?select=${columns}&updated_at=gte.${encodeURIComponent(since)}&order=updated_at.asc,id.asc&limit=${String(PAGE_SIZE)}`);
        return rows(data);
      });
    },

    async createAttendee(input: AttendeeInput): Promise<Attendee> {
      const { data } = await withAttendeeColumns((columns) =>
        rest(`/attendees?select=${columns}`, {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(cleanInput(input)),
        }),
      );
      const row = rows(data)[0];
      if (!row) throw new OrganizerApiError("server", 200, "The attendee was not returned after saving.");
      return row;
    },

    async updateAttendee(id: string, input: AttendeeInput): Promise<Attendee> {
      const { data } = await withAttendeeColumns((columns) =>
        rest(`/attendees?id=eq.${encodeURIComponent(id)}&select=${columns}`, {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(cleanInput(input)),
        }),
      );
      const row = rows(data)[0];
      if (!row) throw new OrganizerApiError("forbidden", 404, "This attendee no longer exists, or you may not edit them.", "", "attendee_gone");
      return row;
    },

    async deleteAttendee(id: string): Promise<void> {
      await rest(`/attendees?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
    },

    /** The attendee wearing a wristband, straight from the project (null when unattached). */
    async findByWristband(wristbandId: string): Promise<Attendee | null> {
      if (!WRISTBAND_ID_PATTERN.test(wristbandId)) throw new OrganizerApiError("invalid", 400, "Not a wristband id.", "", "bad_wristband");
      const { data } = await withAttendeeColumns((columns) => rest(`/attendees?wristband_id=eq.${wristbandId}&select=${columns}&limit=1`));
      return rows(data)[0] ?? null;
    },

    /**
     * Attach a wristband to an attendee. A wristband already on someone else is a
     * `conflict` error that names them, so staff can sort it out at the desk.
     */
    async attachWristband(attendeeId: string, wristbandId: string): Promise<Attendee> {
      if (!WRISTBAND_ID_PATTERN.test(wristbandId)) throw new OrganizerApiError("invalid", 400, "Not a wristband id.", "", "bad_wristband");
      try {
        return await this.updateAttendee(attendeeId, { wristband_id: wristbandId });
      } catch (error) {
        if (error instanceof OrganizerApiError && error.kind === "conflict") {
          const owner = await this.findByWristband(wristbandId).catch(() => null);
          throw new OrganizerApiError(
            "conflict",
            error.status,
            owner ? `This wristband is already attached to ${owner.name}.` : "This wristband is already attached to another attendee.",
            error.code,
            "wristband_taken",
            owner ? { owner: owner.name } : {},
          );
        }
        throw error;
      }
    },

    async detachWristband(attendeeId: string): Promise<Attendee> {
      return this.updateAttendee(attendeeId, { wristband_id: null });
    },

    /**
     * Attach a band through `assign_wristband()` (schema 14): a lost or damaged band is
     * refused (`wristband_blocked`), one on someone else is `wristband_taken` naming them
     * unless `move`, and the band the person wore is released with `replaceReason`
     * (lost and damaged block it). On an older project: the plain attach.
     */
    async assignWristband(attendeeId: string, wristbandId: string, options: { replaceReason?: WristbandReplaceReason; move?: boolean } = {}): Promise<Attendee> {
      if (!WRISTBAND_ID_PATTERN.test(wristbandId)) throw new OrganizerApiError("invalid", 400, "Not a wristband id.", "", "bad_wristband");
      try {
        const { data } = await rest("/rpc/assign_wristband", {
          method: "POST",
          body: JSON.stringify({ p_attendee_id: attendeeId, p_wristband_id: wristbandId, p_replace_reason: options.replaceReason ?? null, p_move: options.move ?? false }),
        });
        if (!data || typeof data !== "object") throw new OrganizerApiError("server", 200, "The attendee was not returned after saving.");
        return data as Attendee;
      } catch (err) {
        if (!isMissingFunction(err)) throw err;
      }
      return this.attachWristband(attendeeId, wristbandId);
    },

    /**
     * Unlink the person's app account (admins only, `organizer_unlink_account()`): the
     * account's email never links them again by itself. Attendees cannot unlink (schema 17).
     */
    async unlinkAccount(attendeeId: string): Promise<Attendee> {
      const { data } = await rest("/rpc/organizer_unlink_account", { method: "POST", body: JSON.stringify({ p_attendee_id: attendeeId }) });
      if (!data || typeof data !== "object") throw new OrganizerApiError("server", 200, "The attendee was not returned after saving.");
      return data as Attendee;
    },

    /**
     * Set, change or clear ("") the email a ticket was given to (`organizer_set_assigned_email()`:
     * admins, schema 19; door staff for an unlinked person whose ticket email is on another
     * ticket too, schema 23). It links and unlinks nobody.
     */
    async setAssignedEmail(attendeeId: string, email: string): Promise<Attendee> {
      const value = email.trim();
      if (value && !EMAIL_RE.test(value)) throw new OrganizerApiError("invalid", 400, "Enter a valid email address.", "", "bad_email");
      const { data } = await rest("/rpc/organizer_set_assigned_email", { method: "POST", body: JSON.stringify({ p_attendee_id: attendeeId, p_email: value }) });
      if (!data || typeof data !== "object") throw new OrganizerApiError("server", 200, "The attendee was not returned after saving.");
      return data as Attendee;
    },

    /** Every ticket (schema 14; [] on an older project). */
    async listTickets(): Promise<Ticket[]> {
      return withTicketColumns((columns) => listAll<Ticket>(`/tickets?select=${columns}&order=created_at.asc,id.asc`));
    },

    /**
     * A ticket added by hand for a person (an admin adding someone on /manage): source
     * `manual`, the pass (Full pass, Battle pass) as its pass kind (schema 15). `ticketType`
     * marks a full-pass role ("Artist", "Quest Dancer") so the door reads "Artist · Full pass";
     * it defaults to the pass kind for a plain pass.
     */
    async addManualTicket(attendeeId: string, input: { externalId: string; passKind: string; ticketType?: string; holderName?: string }): Promise<Ticket> {
      const passKind = input.passKind.trim().slice(0, 40);
      const ticketType = input.ticketType?.trim().slice(0, 40) || passKind;
      const { data } = await rest(`/tickets?select=${TICKET_COLUMNS[0]}`, {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify({
          attendee_id: attendeeId,
          source: "manual",
          external_id: input.externalId.trim().slice(0, 128),
          ticket_type: ticketType,
          pass_kind: passKind,
          holder_name: input.holderName?.trim().slice(0, 120) || null,
        }),
      });
      const row = (Array.isArray(data) ? data[0] : undefined) as Ticket | undefined;
      if (!row) throw new OrganizerApiError("server", 200, "The ticket was not returned after saving.");
      return row;
    },

    /** The tickets changed since `since` (an import made while the door screen is open). */
    async listTicketsChangedSince(since: string): Promise<Ticket[]> {
      return withTicketColumns((columns) => listAll<Ticket>(`/tickets?select=${columns}&updated_at=gte.${encodeURIComponent(since)}&order=updated_at.asc,id.asc`));
    },

    /**
     * This session's role (schema 16). A project before it has no roles: every organizer
     * is an admin there. null = not on the team.
     */
    async myRole(): Promise<OrganizerRole | null> {
      try {
        const { data } = await rest("/rpc/my_organizer_role", { method: "POST", body: "{}" });
        return organizerRoleOf(data);
      } catch (err) {
        if (isMissingFunction(err)) return "admin";
        throw err;
      }
    },

    /** The festival team (admins only). */
    async listTeam(): Promise<TeamMember[]> {
      const { data } = await rest("/rpc/organizer_team", { method: "POST", body: "{}" });
      return Array.isArray(data) ? (data as { email: string; role: unknown }[]).map((m) => ({ email: m.email, role: organizerRoleOf(m.role) ?? "door" })) : [];
    },

    /**
     * Add a team member or change their role (admins only; the last admin cannot be demoted).
     * A project before schema 21 knows door as "staff" and has no score role (`needs_setup`).
     */
    async setTeamMember(email: string, role: OrganizerRole): Promise<void> {
      if (!EMAIL_RE.test(email.trim())) throw new OrganizerApiError("invalid", 400, "Enter a valid email address.", "", "bad_email");
      const send = (r: string) => rest("/rpc/set_organizer", { method: "POST", body: JSON.stringify({ p_email: email.trim(), p_role: r }) });
      try {
        await send(role);
      } catch (err) {
        if (!(err instanceof OrganizerApiError) || err.reason !== "bad_role" || role === "admin") throw err;
        if (role === "score") throw needsSetup();
        await send("staff");
      }
    },

    /** What the points scanner needs (schema 21; `needs_setup` before it). */
    async scoreSetup(): Promise<ScoreSetup> {
      const data = (await scoreRpc("score_setup", {})) as { class_points?: unknown; events?: unknown } | null;
      const events = Array.isArray(data?.events)
        ? (data.events as Array<PointsEvent & { score_allowed?: boolean }>).map((e) => ({
            id: e.id,
            name: e.name,
            points: e.points,
            repeatable: e.repeatable === true,
            scoreAllowed: e.score_allowed === true,
          }))
        : [];
      return { classPoints: typeof data?.class_points === "number" ? data.class_points : 0, events };
    },

    /**
     * A scan in a class (admin or score, schema 21); `clientRef` (a uuid) makes a retry count
     * once. `scannedAt` (ISO, schema 22) is when the phone scanned, checked against the class's
     * start; a schema-21 project is sent the scan without it.
     */
    async scoreClass(code: string, cls: ScoredClass, clientRef: string, scannedAt?: string): Promise<ScoreAnswer> {
      const args: Json = {
        p_code: code,
        p_session_ref: cls.sessionRef,
        p_room: cls.room,
        p_title: cls.title,
        p_start: cls.start,
        p_end: cls.end,
        p_client_ref: clientRef,
        p_points: typeof cls.points === "number" ? cls.points : null,
      };
      // A non-default scan window (a party, schema 31); omitting it keeps the project's
      // default 20, so a normal class still matches a project not yet on schema 31.
      if (typeof cls.before === "number" && cls.before !== 20) args.p_before = cls.before;
      if (typeof cls.after === "number" && cls.after !== 20) args.p_after = cls.after;
      if (scannedAt) {
        try {
          return scoreAnswer(await scoreRpc("score_class", { ...args, p_scanned_at: scannedAt }));
        } catch (err) {
          if (!(err instanceof OrganizerApiError) || err.reason !== "needs_setup") throw err;
        }
      }
      return scoreAnswer(await scoreRpc("score_class", args));
    },

    /** A scan at a special event (admins; a scorer for a score-allowed event, schema 32): its points, once per person. */
    async scoreEvent(code: string, eventId: string, clientRef: string): Promise<ScoreAnswer> {
      return scoreAnswer(await scoreRpc("score_event", { p_code: code, p_event_id: eventId, p_client_ref: clientRef }));
    },

    /** The points one class gives (admins, schema 21, 1–1000). */
    async setClassPoints(points: number): Promise<number> {
      if (!Number.isInteger(points) || points < 1 || points > POINTS_AWARD_MAX) {
        throw new OrganizerApiError("invalid", 400, "Not a points award.", "", "bad_points", { max: String(POINTS_AWARD_MAX) });
      }
      const data = await scoreRpc("set_class_points", { p_points: points });
      return typeof data === "number" ? data : points;
    },

    /** Add (no id) or change a special event (admins, schema 21; `repeatable` schema 28, `scoreAllowed` schema 32). */
    async savePointsEvent(event: { id?: string; name: string; points: number; repeatable?: boolean; scoreAllowed?: boolean }): Promise<PointsEvent> {
      if (!Number.isInteger(event.points) || event.points < 1 || event.points > POINTS_AWARD_MAX) {
        throw new OrganizerApiError("invalid", 400, "Not a points award.", "", "bad_points", { max: String(POINTS_AWARD_MAX) });
      }
      const data = (await scoreRpc("save_points_event", {
        p_id: event.id ?? null,
        p_name: event.name,
        p_points: event.points,
        p_repeatable: event.repeatable === true,
        p_score_allowed: event.scoreAllowed === true,
      })) as (PointsEvent & { score_allowed?: boolean }) | null;
      if (!data || typeof data !== "object") throw new OrganizerApiError("server", 200, "The event was not returned after saving.");
      return { id: data.id, name: data.name, points: data.points, repeatable: data.repeatable === true, scoreAllowed: data.score_allowed === true };
    },

    /** Remove a special event that gave no points yet (admins, schema 21; `event_has_points` otherwise). */
    async removePointsEvent(id: string): Promise<void> {
      await scoreRpc("remove_points_event", { p_id: id });
    },

    /**
     * Publish the TRUSTED per-option point weights for one points-pool quiz (admins, schema
     * 35). The editor pushes a pool section's options here on publish so the backend can
     * enforce them when an attendee answers (`answer_poll` reads the points from
     * `pool_options`, never from the answering client, so the app never reveals the answer).
     * Replaces the pool's option set: options no longer listed are dropped. Each option is
     * `{ optionId, points, teamPoints?, label? }`; `teamPoints` maps a team name to the
     * points its members earn (the backend lower-cases the keys).
     */
    async savePollOptions(
      pollId: string,
      options: { optionId: string; points: number; teamPoints?: Record<string, number>; label?: string; team?: string }[],
    ): Promise<void> {
      await scoreRpc("save_poll_options", {
        p_poll_id: pollId,
        p_options: options
          .filter((o) => o.optionId.trim().length > 0)
          .map((o) => ({
            option_id: o.optionId,
            points: Math.min(1000, Math.max(0, Math.round(o.points))),
            team_points: Object.fromEntries(
              Object.entries(o.teamPoints ?? {})
                .filter(([team]) => team.trim().length > 0)
                .map(([team, pts]) => [team, Math.min(1000, Math.max(0, Math.round(pts)))]),
            ),
            label: o.label ?? null,
            team: o.team?.trim() ? o.team.trim() : null,
          })),
      });
    },

    /**
     * Publish a points-pool question's server-side settings (admins, schema 37): its kind
     * ("choice" = pick an option, "text" = free-text answer), the points a free-text answer
     * earns, and the explanation shown to the attendee after answering. Kept out of the
     * published bundle (it often gives the answer away); the editor pushes it on publish.
     */
    async savePollQuestion(
      pollId: string,
      question: { kind: "choice" | "text" | "vote"; points: number; explanation?: string },
    ): Promise<void> {
      await scoreRpc("save_poll_question", {
        p_poll_id: pollId,
        p_kind: question.kind,
        p_points: Math.min(1000, Math.max(0, Math.round(question.points))),
        p_explanation: question.explanation?.trim() ? question.explanation.trim() : null,
      });
    },

    /**
     * Publish one survey (admins, schema 39): its title, the team points one submission
     * earns, whether it accepts answers, and its question definition (the admin report
     * labels its columns with it). The editor pushes every survey section on publish.
     */
    async saveSurvey(
      surveyId: string,
      survey: { title?: string; points: number; open: boolean; definition: Record<string, unknown> },
    ): Promise<void> {
      await scoreRpc("save_survey", {
        p_survey_id: surveyId,
        p_title: survey.title?.trim() ? survey.title.trim() : null,
        p_points: Math.min(1000, Math.max(0, Math.round(survey.points))),
        p_open: survey.open,
        p_definition: survey.definition,
      });
    },

    /**
     * Every published survey with its per-team tally and anonymous answers, for the Stats
     * tab (admins, schema 39; from schema 42 the latest 1000 answers, the total and
     * `truncated`). A project not yet on schema 39 (no function) yields [].
     */
    async surveyReport(): Promise<SurveyReport[]> {
      let data: unknown;
      try {
        data = (await rest("/rpc/survey_report", { method: "POST", body: "{}" })).data;
      } catch (err) {
        if (isMissingFunction(err)) return [];
        throw err;
      }
      if (!Array.isArray(data)) return [];
      return data.flatMap((row): SurveyReport[] => {
        if (typeof row !== "object" || row === null) return [];
        const r = row as Record<string, unknown>;
        if (typeof r.survey_id !== "string") return [];
        const teams = Array.isArray(r.teams) ? r.teams : [];
        const responses = (Array.isArray(r.responses) ? r.responses : [])
          .filter((a): a is Record<string, unknown> => typeof a === "object" && a !== null && !Array.isArray(a));
        return [{
          surveyId: r.survey_id,
          title: typeof r.title === "string" && r.title ? r.title : undefined,
          points: Number(r.points) || 0,
          open: r.open !== false,
          definition: r.definition ?? {},
          submissions: Number(r.submissions) || 0,
          // Before schema 40 every submission earned its points.
          counted: r.counted === undefined ? Number(r.submissions) || 0 : Number(r.counted) || 0,
          teams: teams.flatMap((t) => {
            if (typeof t !== "object" || t === null) return [];
            const x = t as Record<string, unknown>;
            return [{
              team: typeof x.team === "string" && x.team ? x.team : null,
              submissions: Number(x.submissions) || 0,
              points: Number(x.points) || 0,
            }];
          }),
          responses,
          // Before schema 42 every response was sent.
          responsesTotal: Math.max(Number(r.responses_total) || 0, responses.length),
          truncated: r.truncated === true,
        }];
      });
    },

    /**
     * The free-text answers per question for the Stats tab (admins, schema 37), newest
     * first. Anonymous by design: the backend stores no author with them. A project not yet
     * on schema 37 (no function) yields an empty list.
     */
    async pollTextAnswers(): Promise<PollTextAnswers[]> {
      let data: unknown;
      try {
        data = (await rest("/rpc/pool_text_answer_list", { method: "POST", body: "{}" })).data;
      } catch (err) {
        if (isMissingFunction(err)) return [];
        throw err;
      }
      if (!Array.isArray(data)) return [];
      return data.flatMap((row) => {
        if (typeof row !== "object" || row === null) return [];
        const r = row as Record<string, unknown>;
        if (typeof r.poll_id !== "string" || !Array.isArray(r.answers)) return [];
        return [{ pollId: r.poll_id, answers: r.answers.filter((a): a is string => typeof a === "string") }];
      });
    },

    /** The team-points presets and every team's current scoreboard total (admins, schema 27; `needs_setup` before it). */
    /**
     * Live per-option poll tallies for the Stats tab (admins, schema 31). Only options
     * with at least one vote are returned; a project not yet on schema 31 (no function)
     * yields an empty list rather than an error, so the Stats block just shows nothing.
     */
    async pollResults(): Promise<PollTally[]> {
      let data: unknown;
      try {
        data = (await rest("/rpc/poll_vote_counts", { method: "POST", body: "{}" })).data;
      } catch (err) {
        if (isMissingFunction(err)) return [];
        throw err;
      }
      if (!Array.isArray(data)) return [];
      return data.flatMap((row) => {
        if (typeof row !== "object" || row === null) return [];
        const r = row as Record<string, unknown>;
        const pollId = typeof r.poll_id === "string" ? r.poll_id : null;
        const optionId = typeof r.option_id === "string" ? r.option_id : null;
        const votes = typeof r.votes === "number" ? r.votes : Number(r.votes);
        if (!pollId || !optionId || !Number.isFinite(votes)) return [];
        return [{ pollId, optionId, votes }];
      });
    },

    async teamPointsSetup(): Promise<TeamPointsSetup> {
      const data = (await scoreRpc("team_points_setup", {})) as { presets?: unknown; teams?: unknown; members?: unknown } | null;
      const presets = Array.isArray(data?.presets) ? (data.presets as TeamPreset[]) : [];
      const teams = Array.isArray(data?.teams)
        ? (data.teams as { team_id: string; points: number }[]).map((t) => ({ teamId: t.team_id, points: t.points }))
        : [];
      const members: Record<string, number> = {};
      if (data?.members && typeof data.members === "object" && !Array.isArray(data.members)) {
        for (const [team, n] of Object.entries(data.members as Record<string, unknown>)) {
          if (typeof n === "number" && Number.isFinite(n)) members[team] = n;
        }
      }
      return { presets, teams, members };
    },

    /**
     * Add (or subtract) points to a team's scoreboard total (admins, schema 27). `clientRef`
     * (a uuid) makes a retry count once; the published app shows the new total within a minute.
     */
    async adjustTeamScore(teamId: string, points: number, reason: string | null, clientRef: string): Promise<TeamScoreResult> {
      if (!Number.isInteger(points) || points < -POINTS_AWARD_MAX || points > POINTS_AWARD_MAX || points === 0) {
        throw new OrganizerApiError("invalid", 400, "Not a points amount.", "", "bad_points", { max: String(POINTS_AWARD_MAX) });
      }
      const data = (await scoreRpc("adjust_team_score", {
        p_team_id: teamId,
        p_points: points,
        p_reason: reason,
        p_client_ref: clientRef,
      })) as { team_id?: unknown; points?: unknown; total?: unknown } | null;
      return {
        teamId: typeof data?.team_id === "string" ? data.team_id : teamId,
        points: typeof data?.points === "number" ? data.points : points,
        total: typeof data?.total === "number" ? data.total : 0,
      };
    },

    /** Add (no id) or change a team-points preset (admins, schema 27). */
    async saveTeamPreset(preset: { id?: string; name: string; points: number }): Promise<TeamPreset> {
      if (!Number.isInteger(preset.points) || preset.points < -POINTS_AWARD_MAX || preset.points > POINTS_AWARD_MAX || preset.points === 0) {
        throw new OrganizerApiError("invalid", 400, "Not a points amount.", "", "bad_points", { max: String(POINTS_AWARD_MAX) });
      }
      const data = await scoreRpc("save_team_preset", { p_id: preset.id ?? null, p_name: preset.name, p_points: preset.points });
      if (!data || typeof data !== "object") throw new OrganizerApiError("server", 200, "The preset was not returned after saving.");
      return data as TeamPreset;
    },

    /** Remove a team-points preset (admins, schema 27). */
    async removeTeamPreset(id: string): Promise<void> {
      await scoreRpc("remove_team_preset", { p_id: id });
    },

    /** Remove a team member (admins only; never the last admin). */
    async removeTeamMember(email: string): Promise<void> {
      await rest("/rpc/remove_organizer", { method: "POST", body: JSON.stringify({ p_email: email }) });
    },

    /** Every personal points award, oldest first (schema 16; [] on an older project). */
    async listPointsAwards(): Promise<PointsAward[]> {
      return listAll<PointsAward>("/points_awards?select=id,attendee_id,points,reason,created_at&order=created_at.asc,id.asc");
    },

    /** The awards newer than award `afterId`, oldest first (schema 16; [] on an older project). */
    async listPointsAwardsAfter(afterId: number): Promise<PointsAward[]> {
      return listAll<PointsAward>(`/points_awards?select=id,attendee_id,points,reason,created_at&id=gt.${String(afterId)}&order=id.asc`);
    },

    /**
     * Give (or, negative, take) a person points (`award_points()`, schema 16); returns their new
     * total. `clientRef` (a uuid, schema 20) makes a retry count once; an older project adds
     * without it.
     */
    async awardPoints(attendeeId: string, points: number, reason?: string, clientRef?: string): Promise<number> {
      if (!Number.isInteger(points) || points === 0 || Math.abs(points) > POINTS_AWARD_MAX) {
        throw new OrganizerApiError("invalid", 400, "Not a points award.", "", "bad_points", { max: String(POINTS_AWARD_MAX) });
      }
      const send = async (ref: string | undefined) => {
        const { data } = await rest("/rpc/award_points", {
          method: "POST",
          body: JSON.stringify({ p_attendee_id: attendeeId, p_points: points, p_reason: reason?.trim() || null, ...(ref ? { p_client_ref: ref } : {}) }),
        });
        if (typeof data !== "number") throw new OrganizerApiError("server", 200, "The festival project did not return the new total.");
        return data;
      };
      try {
        return await send(clientRef);
      } catch (err) {
        if (!clientRef || !isMissingFunction(err)) throw err;
      }
      return send(undefined);
    },

    /** Undo an award. */
    async deletePointsAward(id: number): Promise<void> {
      await rest(`/points_awards?id=eq.${String(id)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
    },

    /** Every blocked band (schema 14; [] on an older project). */
    async listBlocks(): Promise<WristbandBlock[]> {
      return listAll<WristbandBlock>(`/wristband_blocks?select=${BLOCK_COLUMNS}&order=blocked_at.asc`);
    },

    /**
     * Import one source's ticket list (`import_tickets()`, schema 14). A dry run returns the
     * same report and changes nothing; `complete` flags tickets the list no longer has.
     */
    async importTickets(
      source: string,
      list: readonly TicketImportRow[],
      options: { fileName?: string; complete?: boolean; dryRun?: boolean; group?: boolean } = {},
    ): Promise<TicketImportReport> {
      if (!TICKET_SOURCE_PATTERN.test(source)) throw new OrganizerApiError("invalid", 400, "Not a ticket source.", "", "bad_source");
      if (list.length > MAX_TICKETS_PER_IMPORT) {
        throw new OrganizerApiError("invalid", 400, "Too many tickets for one import.", "", "too_many_rows", { max: String(MAX_TICKETS_PER_IMPORT) });
      }
      const { data } = await rest("/rpc/import_tickets", {
        method: "POST",
        // p_group (schema 15) only when it is off: a schema-14 project has no such argument and always groups.
        body: JSON.stringify({
          p_source: source, p_rows: list, p_file_name: options.fileName ?? null, p_complete: options.complete ?? false, p_dry_run: options.dryRun ?? false,
          ...(options.group === false ? { p_group: false } : {}),
        }),
      });
      if (!data || typeof data !== "object" || typeof (data as { rows?: unknown }).rows !== "number") {
        throw new OrganizerApiError("server", 200, "The festival project did not return an import report.");
      }
      return data as TicketImportReport;
    },

    /** Every generated code, oldest first (1000-row pages). */
    async listCodes(): Promise<WristbandCode[]> {
      return withCodeColumns(async (columns) => {
        const all: WristbandCode[] = [];
        for (let from = 0; ; from += PAGE_SIZE) {
          const { data } = await rest(`/wristband_codes?select=${columns}&order=created_at.asc,id.asc`, {
            headers: { Range: `${String(from)}-${String(from + PAGE_SIZE - 1)}`, "Range-Unit": "items" },
          });
          const page = codeRows(data);
          all.push(...page);
          if (page.length < PAGE_SIZE) break;
        }
        return all;
      });
    },

    /**
     * Generate `count` new codes for `batch`, printed with `baseUrl`. Codes are
     * random; the project's primary key guarantees uniqueness across every batch:
     * inserts skip codes that already exist (ignore-duplicates) and the shortfall
     * is regenerated until the batch is complete.
     */
    async createCodes(batch: string, baseUrl: string, count: number, passKind?: string): Promise<WristbandCode[]> {
      const kind = passKind?.trim().slice(0, 40) ?? "";
      const label = batch.trim();
      if (!label || label.length > 80) throw new OrganizerApiError("invalid", 400, "Give the batch a name (up to 80 characters).", "", "batch_name");
      if (!Number.isInteger(count) || count < 1 || count > MAX_CODES_PER_BATCH) {
        throw new OrganizerApiError("invalid", 400, `Choose between 1 and ${String(MAX_CODES_PER_BATCH)} codes.`, "", "code_count", { max: String(MAX_CODES_PER_BATCH) });
      }
      if (!isHttpsOrigin(baseUrl)) throw new OrganizerApiError("invalid", 400, "The address must be an https address without a path.", "", "base_url");
      const created: WristbandCode[] = [];
      const tried = new Set<string>();
      for (let round = 0; created.length < count; round += 1) {
        if (round > 20) throw new OrganizerApiError("server", 0, "Couldn't generate enough unique codes. Try again.");
        const wanted = Math.min(INSERT_CHUNK, count - created.length);
        const ids: string[] = [];
        while (ids.length < wanted) {
          const id = newCode();
          if (!tried.has(id)) {
            tried.add(id);
            ids.push(id);
          }
        }
        // pass_kind (schema 15) only when given, so an older project still takes unlabelled batches.
        const { data } = await rest(`/wristband_codes?on_conflict=id&select=${kind ? CODE_COLUMNS[0] : CODE_COLUMNS_SCHEMA_4}`, {
          method: "POST",
          headers: { Prefer: "return=representation,resolution=ignore-duplicates" },
          body: JSON.stringify(ids.map((id) => ({ id, batch: label, base_url: baseUrl, ...(kind ? { pass_kind: kind } : {}) }))),
        });
        created.push(...codeRows(data));
      }
      return created;
    },

    /** Label a batch with the pass it is for (schema 15); empty = any pass. */
    async setBatchPassKind(batch: string, passKind: string): Promise<void> {
      const kind = passKind.trim().slice(0, 40);
      await rest(`/wristband_codes?batch=eq.${encodeURIComponent(batch)}`, {
        method: "PATCH",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ pass_kind: kind || null }),
      });
    },

    /** Remove every code of a batch (before it is printed). */
    async deleteBatch(batch: string): Promise<void> {
      await rest(`/wristband_codes?batch=eq.${encodeURIComponent(batch)}`, { method: "DELETE" });
    },
  };
}

export type OrganizerApi = ReturnType<typeof createOrganizerApi>;

/** `https://host[:port]` and nothing else (mirrors the wristband_codes.base_url check). */
function isHttpsOrigin(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return url.protocol === "https:" && `https://${url.host}` === value && /^[a-z0-9.-]+$/.test(url.hostname);
}

/** Trim strings; an empty string becomes null so a cleared field clears the column. */
function cleanInput(input: AttendeeInput): AttendeeInput {
  const out: AttendeeInput = {};
  const text = (value: string | null | undefined): string | null | undefined => {
    if (value === undefined || value === null) return value;
    return value.trim() || null;
  };
  if (input.name !== undefined) out.name = input.name.trim();
  if (input.email !== undefined) out.email = text(input.email)?.toLowerCase() ?? null;
  if (input.ticket_id !== undefined) out.ticket_id = text(input.ticket_id) ?? null;
  if (input.wristband_id !== undefined) out.wristband_id = text(input.wristband_id) ?? null;
  if (input.photo_url !== undefined) out.photo_url = text(input.photo_url) ?? null;
  if (input.bio !== undefined) out.bio = text(input.bio) ?? null;
  if (input.instagram !== undefined) out.instagram = text(input.instagram)?.replace(/^@/, "") ?? null;
  if (input.website !== undefined) out.website = text(input.website) ?? null;
  if (input.link_image_url !== undefined) out.link_image_url = text(input.link_image_url) ?? null;
  if (input.notes !== undefined) out.notes = text(input.notes) ?? null;
  if (input.team !== undefined) out.team = text(input.team) ?? null;
  if (input.dance_role !== undefined) out.dance_role = text(input.dance_role) ?? null;
  return out;
}
