/**
 * @file attendee-api.ts
 * @description The published app's attendee client for the festival app backend
 * (the festival's own Supabase project, see supabase-app/): an ANONYMOUS
 * Supabase session per browser — no account needed — kept in localStorage,
 * and the calls the Notifications plugin needs: registering this browser's
 * push subscription (`register_push_subscription`, which re-claims the endpoint
 * after a reinstall and, since schema 9, records the push key it was made with) and
 * removing it, and mirroring the attendee's bookmarks for
 * session reminders (list / add / remove / clear, schema 7). Only endpoints of the browsers' known push
 * services are registered (`isAllowedPushEndpoint`, mirrored by the app server and
 * the schema-6 CHECK). `listPublishedAnnouncements` (the inbox) and
 * `fetchPublishedAnnouncement` (the popup a tapped notification opens) read PUBLISHED
 * announcements without any session, with their type (schema 10). The
 * session may also be an attendee ACCOUNT (Accounts plugin, attendee-account.ts):
 * `replaceSession` swaps the identity every call uses, `onSessionChange` tells the
 * push registration and the bookmark sync, and `sharedAttendeeApi` gives every
 * component of one app the same client. Plain
 * `fetch` with the PUBLIC anon key the page was published with; row-level security
 * scopes every row to the session. Export-safe: no editor imports, no SDK.
 */

import { ANNOUNCEMENT_TEAM_MAX, announcementKind, announcementTeamColor, type AnnouncementKind } from "@shared/announcement-kinds";
import { base64UrlToBytes } from "@shared/base64url";
import { BOOKMARK_KEY_RE, BOOKMARK_SYNC_MAX } from "@shared/session-reminders";
import { isUuid } from "@shared/uuid";
import {
  classifyRefreshAnswer,
  createBackendCall,
  defaultFetch,
  isTokenFresh,
  loadStoredSession,
  parseTokenAnswer,
  projectKey,
  refreshTokenRequest,
  saveStoredSession,
  type AppBackendPublic,
  type BackendCallInit,
  type BackendDeps,
} from "./app-backend-client";
import { browserStorage, readStorageString, type StorageLike } from "../storage";
import { timeoutSignal } from "./timeout-signal";

/** Rows per bookmark insert, and keys per delete (keeps the filter URL a few KB). */
const BOOKMARK_WRITE_CHUNK = 200;
const BOOKMARK_DELETE_CHUNK = 40;

export interface AttendeeSession {
  accessToken: string;
  refreshToken: string;
  /** Epoch seconds. */
  expiresAt: number;
  userId: string;
}

/** One session per festival project, so a browser visiting two apps keeps both. */
export function attendeeSessionKey(backend: AppBackendPublic): string {
  return projectKey("sdc-attendee-session", backend);
}

export class AttendeeApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "AttendeeApiError";
    this.status = status;
  }
}

/** A browser PushSubscription as the backend stores it (`PushSubscription.toJSON()`). */
export interface PushSubscriptionInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  /**
   * The site's VAPID public key the browser subscribed with (schema 9). The app server
   * deletes a subscription the push service refuses when it was made with another key
   * (after "Regenerate push keys"), instead of blaming its own credentials.
   */
  pushPublicKey?: string;
}

/** The server's answer to a points-pool answer (`answer_poll`). The first answer locks the
 *  question, right or wrong (schema 36):
 *  - `correct` — the pick earned points (now locked); `points` is what was awarded.
 *  - `wrong`   — the pick earned nothing (now locked, no second chance).
 *  - `already` — the attendee answered before; `optionId` / `correct` are that answer.
 *  - `voted`   — a vote question: the vote was cast or changed (schema 38); votes can be
 *    changed, but never to the attendee's own team's option (`own_team` error).
 *  `total` is the attendee's new points total. */
export interface PollAnswerResult {
  status: "correct" | "wrong" | "already" | "voted";
  optionId: string;
  /** Whether the (standing) answer earned points. */
  correct: boolean;
  points: number;
  total: number;
  /** The question's explanation, revealed now that it is answered (schema 37). */
  explanation?: string;
}

/** The server's answer to a free-text answer (`answer_poll_text`, schema 37). The text is
 *  stored anonymously; the first answer locks the question. */
export interface PollTextAnswerResult {
  status: "answered" | "already";
  points: number;
  total: number;
  explanation?: string;
}

/** An attendee's own locked answer to one pool: the option ("text" for a free-text answer),
 *  whether it was right, and the explanation it unlocked. */
export interface PollOwnAnswer {
  optionId: string;
  correct: boolean;
  explanation?: string;
}

/** The server's answer to a survey submission (`submit_survey`, schema 40): the team that
 *  earned the points (null = none) and how many — 0 unless a signed-in account with a pass
 *  submitted for the first time (`counted`). `already` = this session submitted before. */
export interface SurveySubmitResult {
  status: "submitted" | "already";
  team: string | null;
  points: number;
  counted: boolean;
}

/** The team and points of a survey submission (never the answers). */
interface SurveyTeamPoints {
  team: string | null;
  points: number;
}

/** Where the attendee's session stands with one survey (`survey_status`, schema 40; `full` =
 *  5000 responses, schema 42). */
export interface SurveyStatus extends SurveyTeamPoints {
  status: "open" | "submitted" | "closed" | "full";
}

function surveySubmissionOf(b: Record<string, unknown>): SurveyTeamPoints {
  return {
    team: typeof b.team === "string" && b.team.trim() ? b.team : null,
    points: typeof b.points === "number" ? b.points : Number(b.points) || 0,
  };
}

function explanationOf(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length > 0 ? value : undefined;
}

/** A VAPID public key as push_subscriptions.push_public_key stores it: 65 bytes, base64url without padding. */
const PUSH_PUBLIC_KEY_RE = /^[A-Za-z0-9_-]{87}$/;

/**
 * The longest push keys the project stores (schema 12 CHECKs): a P-256 key is 87 base64url
 * characters and an auth secret 22, so these leave room for padding without letting one row
 * grow a page of subscriptions past the app server's response cap.
 */
export const PUSH_P256DH_MAX = 100;
export const PUSH_AUTH_MAX = 32;

/** The part of the Web Locks API (`navigator.locks`) the client uses. */
export interface SessionLocks {
  request<T>(name: string, options: { signal?: AbortSignal }, callback: () => Promise<T>): Promise<T>;
}

/** How long a renewal waits for another tab's before it goes on without the lock (a frozen tab may hold it). */
export const SESSION_LOCK_WAIT_MS = 20_000;

interface Deps extends BackendDeps {
  storage?: StorageLike;
  /** Cross-tab lock around sign-in and refresh (default `navigator.locks`; null = none). */
  locks?: SessionLocks | null;
  /** Where other tabs' `storage` events arrive (default `window`; null = none). */
  storageEvents?: Pick<Window, "addEventListener"> | null;
}

/** A call made for a pinned identity (`pin()`) after the device moved on to another one; nothing was sent. */
export class SessionChangedError extends AttendeeApiError {
  constructor() {
    super(0, "The attendee changed while this ran.");
    this.name = "SessionChangedError";
  }
}

type AuthedCall = (path: string, init?: BackendCallInit) => Promise<{ status: number; body: unknown; headers: Headers }>;

/** The bookmark calls (schema 7), made through `request`: the current attendee, or a pinned one. */
function bookmarkCalls(request: AuthedCall) {
  return {
    /** The attendee's synced bookmark keys (row-level security: their own only). */
    async listBookmarks(): Promise<string[]> {
      const { status, body } = await request(`/rest/v1/bookmarks?select=session_id&limit=${String(BOOKMARK_SYNC_MAX)}`);
      if (status !== 200 || !Array.isArray(body)) throw new AttendeeApiError(status, "Could not load bookmarks.");
      return body.flatMap((row: unknown) => {
        const id = typeof row === "object" && row !== null ? (row as Record<string, unknown>).session_id : null;
        return typeof id === "string" ? [id] : [];
      });
    },

    /** Add bookmark keys (already-synced ones are ignored, so a retry is harmless). */
    async addBookmarks(keys: readonly string[]): Promise<void> {
      const valid = keys.filter((k) => BOOKMARK_KEY_RE.test(k));
      for (let i = 0; i < valid.length; i += BOOKMARK_WRITE_CHUNK) {
        const { status } = await request("/rest/v1/bookmarks", {
          method: "POST",
          body: JSON.stringify(valid.slice(i, i + BOOKMARK_WRITE_CHUNK).map((key) => ({ session_id: key }))),
          headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
        });
        if (status < 200 || status >= 300) throw new AttendeeApiError(status, "Could not save bookmarks.");
      }
    },

    /** Remove bookmark keys. */
    async removeBookmarks(keys: readonly string[]): Promise<void> {
      const valid = keys.filter((k) => BOOKMARK_KEY_RE.test(k));
      for (let i = 0; i < valid.length; i += BOOKMARK_DELETE_CHUNK) {
        const list = valid.slice(i, i + BOOKMARK_DELETE_CHUNK).map((k) => `"${k}"`).join(",");
        const { status } = await request(`/rest/v1/bookmarks?session_id=in.${encodeURIComponent(`(${list})`)}`, {
          method: "DELETE",
          headers: { Prefer: "return=minimal" },
        });
        if (status < 200 || status >= 300) throw new AttendeeApiError(status, "Could not remove bookmarks.");
      }
    },

    /** Remove every synced bookmark (notifications switched off: reminders no longer need them). */
    async clearBookmarks(): Promise<void> {
      const { status } = await request("/rest/v1/bookmarks?session_id=not.is.null", {
        method: "DELETE",
        headers: { Prefer: "return=minimal" },
      });
      if (status < 200 || status >= 300) throw new AttendeeApiError(status, "Could not remove bookmarks.");
    },
  };
}

/**
 * The browsers' push services: FCM (Chrome, Edge on Android, Samsung, Opera),
 * Mozilla autopush (Firefox), Apple (Safari) and Windows WNS. The app server only
 * ever sends to these, so any other endpoint is refused before it is stored. Keep
 * in step with PUSH_ENDPOINT_RE in server/worker/templates/server/push.mjs and the
 * push_subscriptions_endpoint_push_service CHECK in supabase-app/migrations/0006_push_hardening.sql.
 */
export const PUSH_ENDPOINT_RE =
  // eslint-disable-next-line security/detect-unsafe-regex -- linear: every repeated label ends with a literal "." its class excludes, so there is no ambiguous split; inputs are capped at 1024 chars; kept verbatim to match the SQL.
  /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)+push\.services\.mozilla\.com|([a-z0-9-]+\.)+push\.apple\.com|([a-z0-9-]+\.)+notify\.windows\.com)(:443)?\//;

export function isAllowedPushEndpoint(endpoint: unknown): endpoint is string {
  return typeof endpoint === "string" && endpoint.length <= 1024 && PUSH_ENDPOINT_RE.test(endpoint);
}

/** A published announcement as the inbox and the popup show it. */
export interface PublishedAnnouncement {
  id: string;
  title: string;
  body: string | null;
  /** An https link or a path of the app ("/schedule"); null when none (or not a safe one). */
  url: string | null;
  /** ISO publish time (the inbox's order and its unread marker). */
  publishAt: string;
  /** Schema 10; `info` for rows from before it and on a schema-9 project. */
  kind: AnnouncementKind;
  /** Schema 25, a house announcement (kind `team`): the house's name, and its colour when it is a safe one. */
  team?: string;
  teamColor?: string;
}


/** How many published announcements the inbox lists (newest first). */
export const INBOX_LIMIT = 50;

/**
 * The columns the app reads. A festival project still at schema 9 has no `kind`, and
 * PostgREST refuses a select naming an unknown column (400, Postgres 42703), so the
 * read is retried once without it and that project is remembered (per page load) as
 * one without types: an app published after schema 10 never stops showing
 * announcements because its project was not upgraded yet.
 */
const ANNOUNCEMENT_COLUMNS = "id,title,body,url,publish_at,kind,team,team_color";
/** Before schema 25 (no house columns): read without them, remembered per page load like schema 9. */
const ANNOUNCEMENT_COLUMNS_SCHEMA_10 = "id,title,body,url,publish_at,kind";
const ANNOUNCEMENT_COLUMNS_SCHEMA_9 = "id,title,body,url,publish_at";
const projectsWithoutKind = new Set<string>();
const projectsWithoutTeam = new Set<string>();

/**
 * Test seam: forget which projects answered 42703 (as a fresh page load does).
 * @internal test seam (tests reset the schema-9 memory).
 */
export function resetProjectsWithoutKind(): void {
  projectsWithoutKind.clear();
  projectsWithoutTeam.clear();
}

/** Characters a link may never contain (the schema-6 CHECK refuses them too). */
// eslint-disable-next-line no-control-regex -- control characters are exactly what is refused
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f]/;

/** A link the app may open: an https URL or a path of the app (never `//host`, `/\host` or control characters). */
function safeAnnouncementUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 2048 || CONTROL_CHARS_RE.test(raw)) return null;
  if (/^https:\/\//i.test(raw)) return raw;
  return raw.startsWith("/") && !/^\/[/\\]/.test(raw) ? raw : null;
}

/** One announcement row as the app shows it, or null when it is not one. */
function toPublishedAnnouncement(raw: unknown): PublishedAnnouncement | null {
  const row = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  if (typeof row.id !== "string" || typeof row.title !== "string" || typeof row.publish_at !== "string") return null;
  if (Number.isNaN(Date.parse(row.publish_at))) return null;
  const kind = announcementKind(row.kind);
  const team = kind === "team" && typeof row.team === "string" ? row.team.trim().slice(0, ANNOUNCEMENT_TEAM_MAX) : "";
  const teamColor = team ? announcementTeamColor(row.team_color) : undefined;
  return {
    id: row.id,
    title: row.title,
    body: typeof row.body === "string" ? row.body : null,
    url: safeAnnouncementUrl(row.url),
    publishAt: row.publish_at,
    // A house announcement without its house reads as info.
    kind: kind === "team" && !team ? "info" : kind,
    ...(team ? { team } : {}),
    ...(teamColor ? { teamColor } : {}),
  };
}

/**
 * The access token of this phone's attendee ACCOUNT, while it is fresh: a house's members
 * read the announcements for their house only with it (schema 25's
 * `announcements_published_read`). Null for an anonymous session (it reads what anon
 * reads), no session, or an expired token (the read then goes without; the account
 * client renews it on its next call).
 */
function accountAccessToken(backend: AppBackendPublic): string | null {
  const session = sharedAttendeeApi(backend).session;
  if (anonymousClaim(session) !== false || !session || !isTokenFresh(session.expiresAt, Date.now)) return null;
  return session.accessToken;
}

/**
 * GET published announcements with the public anon key: row-level security serves only
 * announcements whose publish time has come (schema 1's `announcements_published_read`,
 * judged by the project's clock, not the phone's), so this works without push permission
 * or an attendee account. A phone signed in to an attendee account reads with its token
 * (`accountAccessToken`), which adds the announcements for its house only (schema 25); a
 * token the project refuses (401) is dropped and the read goes without. Falls back to the
 * columns an older project has (see ANNOUNCEMENT_COLUMNS). Throws on any failure.
 */
async function readAnnouncements(backend: AppBackendPublic, query: string, doFetch: typeof fetch, accessToken: string | null): Promise<unknown[]> {
  // The shared transport: 15 s covering the body read, the anon key.
  const call = createBackendCall(backend, { fetch: doFetch }, () => new AttendeeApiError(0, "No connection."));
  let token = accessToken;
  const get = async (columns: string) => {
    const path = `/rest/v1/announcements?select=${columns}&${query}`;
    if (token) {
      const authed = await call(path, { headers: { Authorization: "Bearer " + token } });
      if (authed.status !== 401) return authed;
      token = null;
    }
    return call(path);
  };
  const missingColumn = (a: { status: number; body: unknown }) => a.status === 400 && (a.body as { code?: unknown } | null)?.code === "42703";
  const columns = projectsWithoutKind.has(backend.url)
    ? ANNOUNCEMENT_COLUMNS_SCHEMA_9
    : projectsWithoutTeam.has(backend.url) ? ANNOUNCEMENT_COLUMNS_SCHEMA_10 : ANNOUNCEMENT_COLUMNS;
  let answer = await get(columns);
  if (columns === ANNOUNCEMENT_COLUMNS && missingColumn(answer)) {
    projectsWithoutTeam.add(backend.url);
    answer = await get(ANNOUNCEMENT_COLUMNS_SCHEMA_10);
  }
  if (columns !== ANNOUNCEMENT_COLUMNS_SCHEMA_9 && missingColumn(answer)) {
    projectsWithoutKind.add(backend.url);
    answer = await get(ANNOUNCEMENT_COLUMNS_SCHEMA_9);
  }
  if (answer.status !== 200 || !Array.isArray(answer.body)) throw new AttendeeApiError(answer.status, "Could not load announcements.");
  return answer.body as unknown[];
}

/**
 * The inbox: the newest {@link INBOX_LIMIT} PUBLISHED announcements, newest first
 * (`publish_at` desc, then id). Throws on failure (the inbox backs off and retries later).
 */
export async function listPublishedAnnouncements(
  backend: AppBackendPublic,
  deps: Pick<Deps, "fetch"> = {},
): Promise<PublishedAnnouncement[]> {
  const rows = await readAnnouncements(backend, `order=publish_at.desc,id.desc&limit=${String(INBOX_LIMIT)}`, deps.fetch ?? defaultFetch, accountAccessToken(backend));
  return rows.flatMap((row) => {
    const announcement = toPublishedAnnouncement(row);
    return announcement ? [announcement] : [];
  });
}

/**
 * One PUBLISHED announcement by id (the popup a tapped notification opens), read like
 * the inbox. Null for a malformed id, an unknown or scheduled announcement, or any failure.
 */
export async function fetchPublishedAnnouncement(
  backend: AppBackendPublic,
  id: string,
  deps: Pick<Deps, "fetch"> = {},
): Promise<PublishedAnnouncement | null> {
  if (!isUuid(id)) return null;
  try {
    const rows = await readAnnouncements(backend, `id=eq.${encodeURIComponent(id)}&limit=1`, deps.fetch ?? defaultFetch, accountAccessToken(backend));
    const found = toPublishedAnnouncement(rows[0]);
    return found && found.id.toLowerCase() === id.toLowerCase() ? found : null;
  } catch {
    return null;
  }
}

/**
 * Whether a session is an anonymous attendee (the `is_anonymous` claim GoTrue signs into the access
 * token); false for an attendee account, and for a token that cannot be read.
 */
export function isAnonymousSession(session: Pick<AttendeeSession, "accessToken"> | null | undefined): boolean {
  return anonymousClaim(session) === true;
}

/** The access token's `is_anonymous` claim; undefined when there is no session or the token cannot be read. */
function anonymousClaim(session: Pick<AttendeeSession, "accessToken"> | null | undefined): unknown {
  if (!session) return undefined;
  try {
    const bytes = base64UrlToBytes(session.accessToken.split(".")[1] ?? "");
    if (!bytes) return undefined;
    return (JSON.parse(new TextDecoder().decode(bytes)) as { is_anonymous?: unknown }).is_anonymous;
  } catch {
    return undefined;
  }
}

function sessionFrom(body: unknown, now: () => number): AttendeeSession | null {
  const answer = parseTokenAnswer(body, now);
  if (!answer || typeof answer.user.id !== "string") return null;
  return { accessToken: answer.accessToken, refreshToken: answer.refreshToken, expiresAt: answer.expiresAt, userId: answer.user.id };
}

/**
 * Attendee client for one app backend. `ensureSession` signs the browser in
 * anonymously the first time (Authentication → "Allow anonymous sign-ins" in the
 * festival project) and refreshes the token when it is about to expire.
 *
 * Every tab of the app (and the installed app beside a browser tab) shares ONE stored
 * session, and a refresh token is single-use, so the tabs must agree on it:
 *  - before every use and inside every renewal the stored session is read again, and a
 *    session another tab stored (a sign-in, a sign-out, a renewal) is adopted instead of
 *    being overwritten;
 *  - `storage` events for the session key adopt another tab's change at once (identity
 *    listeners fire as for a local change);
 *  - sign-in and refresh run under a cross-tab Web Lock where the browser has one, so two
 *    tabs never spend the same refresh token (GoTrue's reuse detection would revoke it).
 * `pin()` hands out calls bound to the CURRENT identity: they throw `SessionChangedError`
 * instead of signing in anonymously once the device moved on to another identity (sync code).
 */
export function createAttendeeApi(backend: AppBackendPublic, deps: Deps = {}) {
  const now = deps.now ?? (() => Date.now());
  const storage = deps.storage ?? browserStorage();
  const key = attendeeSessionKey(backend);
  const locks = deps.locks !== undefined ? deps.locks : defaultLocks();

  const load = (): AttendeeSession | null => loadStoredSession(key, "userId", storage);
  // The stored value as this client last wrote or read it: a different value now was written by another tab.
  let lastRaw = readStorageString(key, storage);
  let session: AttendeeSession | null = load();
  // Bumped on every change of identity: a pinned call made for an older one throws.
  let epoch = 0;
  const listeners = new Set<(next: AttendeeSession | null, previous: AttendeeSession | null) => void>();
  // Hear this tab's token refreshes of the same identity (`onSessionRenewed`).
  const renewalListeners = new Set<(renewed: AttendeeSession) => void>();
  // Read through a function: TypeScript narrows `session` across an await, but replaceSession may change it.
  const currentSession = (): AttendeeSession | null => session;
  const apply = (next: AttendeeSession | null, persist: boolean) => {
    const previous = session;
    session = next;
    if (persist) saveStoredSession(key, next, storage);
    // What is really stored now (a failed write leaves the old value, which must not read as "another tab").
    lastRaw = readStorageString(key, storage);
    if (previous?.userId !== next?.userId) {
      epoch += 1;
      for (const listener of listeners) listener(next, previous);
    }
  };
  /** Store the session; listeners hear about a change of identity (another user id, or none). */
  const setSession = (next: AttendeeSession | null) => {
    apply(next, true);
  };
  /** Adopt the session another tab stored since this client last looked; true when it did. */
  const adoptStored = (): boolean => {
    const raw = readStorageString(key, storage);
    if (raw === lastRaw) return false;
    const stored = load();
    if (raw !== null && !stored) {
      // An unreadable (corrupt) value: keep this tab's session rather than dropping it.
      lastRaw = raw;
      return false;
    }
    if (stored && session && stored.refreshToken === session.refreshToken && stored.userId === session.userId) {
      lastRaw = raw;
      return false;
    }
    apply(stored, false);
    return true;
  };
  const events = deps.storageEvents !== undefined ? deps.storageEvents : typeof window === "undefined" ? null : window;
  events?.addEventListener("storage", (event: StorageEvent) => {
    if (event.key === null || event.key === key) adoptStored();
  });

  const call = createBackendCall(backend, deps, () => new AttendeeApiError(0, "No connection."));
  const lockName = projectKey("sdc-attendee-auth", backend);

  /** `task` under the cross-tab lock; without one (or after waiting too long for it) it simply runs. */
  const underLock = async <T>(task: () => Promise<T>): Promise<T> => {
    if (!locks) return task();
    const wait = timeoutSignal(SESSION_LOCK_WAIT_MS);
    // An object: TypeScript does not see the callback's write to a plain `let`.
    const lock = { held: false };
    try {
      return await locks.request(lockName, { signal: wait.signal }, () => {
        lock.held = true;
        wait.clear();
        return task();
      });
    } catch (error) {
      // The task itself failed: that error stands. Waiting failed (aborted, no lock API): run without it.
      if (lock.held) throw error;
      return await task();
    } finally {
      wait.clear();
    }
  };

  const signInAnonymously = async (): Promise<AttendeeSession> => {
    const before = session;
    const { status, body } = await call("/auth/v1/signup", { method: "POST", body: JSON.stringify({ data: {} }) });
    // An account signed in while this ran (replaceSession, or another tab): keep it, never overwrite it.
    adoptStored();
    const latest = currentSession();
    if (latest && latest !== before) return latest;
    const next = status >= 200 && status < 300 ? sessionFrom(body, now) : null;
    if (!next) throw new AttendeeApiError(status, "Anonymous sign-in is not available.");
    setSession(next);
    return next;
  };

  /**
   * Sign in, or renew the stored session (the body of `obtainSession`). Inside the lock the stored
   * session is read again first: when another tab has just signed in or renewed, its fresh session
   * is used as it is. Only a refresh GoTrue refuses as revoked (classifyRefreshAnswer), or a 200
   * without a usable session, starts over with a new anonymous user; 429, 5xx and network errors keep
   * the session (and the bookmarks and subscription under its user id) and throw a retryable error.
   * `pinned` = a user id: a renewal for a pinned call (see `pin()`), which never signs in anonymously
   * — once the device is no longer that user it ends with null.
   */
  const renew = async (pinned: string | null): Promise<AttendeeSession | null> => {
    const moved = () => pinned !== null && session?.userId !== pinned;
    const startOver = (): Promise<AttendeeSession | null> => (pinned === null ? signInAnonymously() : Promise.resolve(null));
    if (adoptStored() && session && isTokenFresh(session.expiresAt, now)) return moved() ? null : session;
    if (moved()) return null;
    if (!session) return startOver();
    const startedWith = session.refreshToken;
    const refresh = refreshTokenRequest(startedWith);
    const { status, body } = await call(refresh.path, refresh.init);
    const verdict = classifyRefreshAnswer(status, body);
    if (verdict === "unavailable") throw new AttendeeApiError(status, "The session could not be renewed. Try again.");
    const next = verdict === "ok" ? sessionFrom(body, now) : null;
    // A sign-in or sign-out while the refresh ran (replaceSession, another tab) wins over its answer.
    adoptStored();
    const latest = currentSession();
    if (latest?.refreshToken !== startedWith) return latest ? (moved() ? null : latest) : startOver();
    if (next) {
      setSession(next);
      if (next.userId === latest.userId) {
        for (const listener of renewalListeners) listener(next);
      }
      return next;
    }
    // The refresh token is gone (storage restored from a backup, project reset, an account signed
    // out everywhere): start over as a new anonymous attendee.
    setSession(null);
    return startOver();
  };

  // The renewal in flight in this tab, shared by every caller (one refresh per tab even without Web Locks).
  let flight: Promise<AttendeeSession | null> | null = null;
  const renewOnce = (pinned: string | null): Promise<AttendeeSession | null> => {
    flight ??= underLock(() => renew(pinned)).finally(() => {
      flight = null;
    });
    return flight;
  };

  /**
   * Sign in, or renew the stored session, once for every concurrent caller (one flight) and once
   * across tabs (the lock): parallel calls must neither create two anonymous users nor spend one
   * refresh token twice (see `renew`).
   */
  const obtainSession = async (): Promise<AttendeeSession> => {
    // A pinned flight that found the identity gone ends without a session: then this caller runs its own.
    const shared = await renewOnce(null);
    if (shared) return shared;
    const own = await renewOnce(null);
    if (!own) throw new AttendeeApiError(0, "The session could not be renewed. Try again.");
    return own;
  };

  const ensureSession = async (): Promise<AttendeeSession> => {
    adoptStored();
    if (session && isTokenFresh(session.expiresAt, now)) return session;
    return obtainSession();
  };

  const bearer = (init: BackendCallInit, current: AttendeeSession): BackendCallInit => ({
    ...init,
    headers: { Authorization: "Bearer " + current.accessToken, ...init.headers },
  });

  /** An authenticated call as the current attendee; `as` is the user id it was made as. */
  const authed = async (path: string, init: BackendCallInit = {}) => {
    const current = await ensureSession();
    const first = await call(path, bearer(init, current));
    if (first.status !== 401) return { ...first, as: current.userId };
    // The access token was rejected (typically "JWT expired" from a stale clock or a long-idle tab).
    // The refresh token usually still works, so renew once (single-flight) and retry. Only a
    // definite revocation answer from GoTrue (obtainSession) starts over as a new anonymous user;
    // a refresh hiccup throws a retryable error and keeps the session and its bookmarks.
    // (If a concurrent call already renewed the session, just retry with its token.)
    const fresh = session && session.accessToken !== current.accessToken ? session : await obtainSession();
    return { ...(await call(path, bearer(init, fresh))), as: fresh.userId };
  };

  return {
    get session() {
      return session;
    },
    ensureSession,

    /**
     * Use `next` for every call from now on (an attendee account just signed in), or forget the
     * session (`null`: signed out; the next call signs in anonymously again).
     */
    replaceSession(next: AttendeeSession | null): void {
      setSession(next);
    },

    /** Hear about every change of identity (sign-in, sign-out, a new anonymous attendee, another tab's). */
    onSessionChange(listener: (next: AttendeeSession | null, previous: AttendeeSession | null) => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    /**
     * Hear every token refresh THIS tab made for the same identity (the new session). The account
     * client re-checks there that an account is still not an organizer; another tab's
     * refresh is heard by that tab.
     */
    onSessionRenewed(listener: (renewed: AttendeeSession) => void): () => void {
      renewalListeners.add(listener);
      return () => {
        renewalListeners.delete(listener);
      };
    },

    /** An authenticated call as the current attendee (renewed once on a 401); `as` = the user id used. */
    request(path: string, init: BackendCallInit = {}) {
      return authed(path, init);
    },

    /**
     * Calls bound to the identity signed in NOW (null when there is none yet). They renew its token
     * when needed, but throw `SessionChangedError` — never sign in anonymously, never act for the
     * next identity — once this device moved on (sign-out, sign-in, a refused refresh, another tab);
     * `session` reads null from then on. Every check re-reads the stored session first (before and
     * after each call, and in the `session` getter), so another tab's sign-out counts even before its
     * `storage` event reached this tab (round 5). The bookmark sync runs on these.
     */
    pin() {
      adoptStored();
      const start = session;
      if (!start) return null;
      const pinnedEpoch = epoch;
      const userId = start.userId;
      const alive = () => epoch === pinnedEpoch && session?.userId === userId;
      /**
       * The pinned session, re-read from storage first: another tab's sign-out counts at once, even
       * before its `storage` event reached this tab. Throws once it moved on.
       */
      const still = (): AttendeeSession => {
        adoptStored();
        const current = currentSession();
        if (!alive() || !current) throw new SessionChangedError();
        return current;
      };
      // Renewed for this identity only: never an anonymous sign-in for a device that moved on.
      const renewed = async (): Promise<AttendeeSession> => {
        const next = await renewOnce(userId);
        const current = still();
        if (next?.userId !== userId) throw new SessionChangedError();
        return current;
      };
      const request: AuthedCall = async (path, init = {}) => {
        let current = still();
        if (!isTokenFresh(current.expiresAt, now)) current = await renewed();
        const first = await call(path, bearer(init, current));
        // Checked again after the answer: the caller must not act on it for an identity that is gone.
        const latest = still();
        if (first.status !== 401) return first;
        const fresh = latest.accessToken !== current.accessToken ? latest : await renewed();
        const second = await call(path, bearer(init, fresh));
        still();
        return second;
      };
      return {
        userId,
        // Not an account: only a token that says `is_anonymous: false` is one (an unreadable token mirrors as before).
        anonymous: anonymousClaim(start) !== false,
        /** The pinned session while it is still this device's; null once it moved on. */
        get session(): AttendeeSession | null {
          // Re-read first: a sign-out in another tab stops a running merge at its next check.
          adoptStored();
          return alive() ? session : null;
        },
        ...bookmarkCalls(request),
      };
    },

    /**
     * Store (or re-claim) this browser's push subscription for the signed-in attendee. Resolves with
     * the user id it was registered AS (an account may sign in while it runs: the caller compares).
     */
    async registerPushSubscription(subscription: PushSubscriptionInput, userAgent?: string): Promise<string> {
      if (!isAllowedPushEndpoint(subscription.endpoint)) throw new AttendeeApiError(400, "This browser's push service is not supported.");
      if (subscription.keys.p256dh.length > PUSH_P256DH_MAX || subscription.keys.auth.length > PUSH_AUTH_MAX) {
        throw new AttendeeApiError(400, "This browser's push keys are not supported.");
      }
      const { status, body, as } = await authed("/rest/v1/rpc/register_push_subscription", {
        method: "POST",
        body: JSON.stringify({
          p_endpoint: subscription.endpoint,
          p_p256dh: subscription.keys.p256dh,
          p_auth: subscription.keys.auth,
          p_user_agent: userAgent ? userAgent.slice(0, 512) : null,
          ...(subscription.pushPublicKey && PUSH_PUBLIC_KEY_RE.test(subscription.pushPublicKey.trim())
            ? { p_push_public_key: subscription.pushPublicKey.trim() }
            : {}),
        }),
      });
      if (status < 200 || status >= 300) {
        const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
        throw new AttendeeApiError(status, typeof b.message === "string" ? b.message : "Could not save the subscription.");
      }
      return as;
    },

    /** Forget this browser's subscription (the attendee switched notifications off). */
    async removePushSubscription(endpoint: string): Promise<void> {
      const { status } = await authed("/rest/v1/push_subscriptions?endpoint=eq." + encodeURIComponent(endpoint), {
        method: "DELETE",
        headers: { Prefer: "return=minimal" },
      });
      if (status < 200 || status >= 300) throw new AttendeeApiError(status, "Could not remove the subscription.");
    },

    /**
     * Answer a points-pool quiz (schemas 35–36). Account-only AND pass-linked server-side
     * (`answer_poll`); the FIRST answer locks the question. A CORRECT pick awards its TRUSTED,
     * team-weighted points (read from the backend, never sent by the client); a WRONG pick
     * earns nothing. Returns `{ status: "correct" | "wrong" | "already", optionId, correct,
     * points, total }`. A missing pass raises `no_pass`; an option the pool doesn't offer
     * raises `invalid_option`.
     */
    async answerPoll(pollId: string, optionId: string): Promise<PollAnswerResult> {
      const { status, body } = await authed("/rest/v1/rpc/answer_poll", {
        method: "POST",
        body: JSON.stringify({ p_poll_id: pollId, p_option_id: optionId }),
      });
      const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
      if (status < 200 || status >= 300) {
        const code = typeof b.message === "string" ? b.message : "";
        throw new AttendeeApiError(status, code || "Could not save your answer.");
      }
      const s = b.status === "correct" || b.status === "already" || b.status === "voted" ? b.status : "wrong";
      return {
        status: s,
        optionId: typeof b.option_id === "string" ? b.option_id : optionId,
        correct: typeof b.correct === "boolean" ? b.correct : s === "correct",
        points: typeof b.points === "number" ? b.points : Number(b.points) || 0,
        total: typeof b.total === "number" ? b.total : Number(b.total) || 0,
        explanation: explanationOf(b.explanation),
      };
    },

    /**
     * Send a free-text answer to a points-pool question (schema 37). Account-only AND
     * pass-linked server-side (`answer_poll_text`); the text is stored WITHOUT the author
     * (the organizer reads the answers anonymously) and the first answer locks the question,
     * earning its points. Returns `{ status: "answered" | "already", points, total, explanation }`.
     */
    async answerPollText(pollId: string, answer: string): Promise<PollTextAnswerResult> {
      const { status, body } = await authed("/rest/v1/rpc/answer_poll_text", {
        method: "POST",
        body: JSON.stringify({ p_poll_id: pollId, p_answer: answer }),
      });
      const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
      if (status < 200 || status >= 300) {
        const code = typeof b.message === "string" ? b.message : "";
        throw new AttendeeApiError(status, code || "Could not send your answer.");
      }
      return {
        status: b.status === "already" ? "already" : "answered",
        points: typeof b.points === "number" ? b.points : Number(b.points) || 0,
        total: typeof b.total === "number" ? b.total : Number(b.total) || 0,
        explanation: explanationOf(b.explanation),
      };
    },

    /**
     * The signed-in attendee's own locked answers, poll_id → { optionId, correct, explanation }
     * (schema 37: `my_pool_answers`, which also returns each answered question's explanation).
     * A project before schema 37 has no function: the answers are read from `poll_votes` under
     * row-level security instead, without explanations. An answer with no recorded result
     * (stored before schema 36, when only correct answers were kept) reads as correct.
     */
    async listPollAnswers(): Promise<Record<string, PollOwnAnswer>> {
      let { status, body } = await authed("/rest/v1/rpc/my_pool_answers", { method: "POST", body: "{}" });
      if (status === 404 || (status >= 400 && typeof body === "object" && body !== null && (body as { code?: unknown }).code === "PGRST202")) {
        ({ status, body } = await authed("/rest/v1/poll_votes?select=poll_id,option_id,correct"));
      }
      if (status !== 200 || !Array.isArray(body)) throw new AttendeeApiError(status, "Could not load your answers.");
      const out: Record<string, PollOwnAnswer> = {};
      for (const row of body) {
        if (typeof row === "object" && row !== null) {
          const r = row as Record<string, unknown>;
          if (typeof r.poll_id === "string" && typeof r.option_id === "string") {
            out[r.poll_id] = { optionId: r.option_id, correct: r.correct !== false, explanation: explanationOf(r.explanation) };
          }
        }
      }
      return out;
    },

    /**
     * Submit a survey (schema 40). Any attendee session — anonymous or a signed-in account —
     * once per session (`submit_survey`). The answers are stored WITHOUT the author; only a
     * signed-in account with a linked pass earns its team the survey's points, the first time.
     */
    async submitSurvey(surveyId: string, answers: Record<string, unknown>): Promise<SurveySubmitResult> {
      const { status, body } = await authed("/rest/v1/rpc/submit_survey", {
        method: "POST",
        body: JSON.stringify({ p_survey_id: surveyId, p_answers: answers }),
      });
      const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
      if (status < 200 || status >= 300) {
        const code = typeof b.message === "string" ? b.message : "";
        throw new AttendeeApiError(status, code || "Could not send the survey.");
      }
      const tp = surveySubmissionOf(b);
      return { status: b.status === "already" ? "already" : "submitted", ...tp, counted: typeof b.counted === "boolean" ? b.counted : tp.points > 0 };
    },

    /**
     * Where this session stands with one survey (schema 40), checked before the attendee
     * starts: `open`, `submitted` (with what it earned), `closed` or `full` (schema 42).
     */
    async surveyStatus(surveyId: string): Promise<SurveyStatus> {
      const { status, body } = await authed("/rest/v1/rpc/survey_status", {
        method: "POST",
        body: JSON.stringify({ p_survey_id: surveyId }),
      });
      const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
      if (status !== 200) throw new AttendeeApiError(status, "Could not load the survey.");
      const s = b.status === "submitted" || b.status === "closed" || b.status === "full" ? b.status : "open";
      return { status: s, ...surveySubmissionOf(b) };
    },

    ...bookmarkCalls(authed),
  };
}

/** `navigator.locks` where the browser has it (Safari ≥ 15.4, every current Chromium and Firefox). */
function defaultLocks(): SessionLocks | null {
  if (typeof navigator === "undefined") return null;
  const locks = (navigator as { locks?: SessionLocks }).locks;
  return locks && typeof locks.request === "function" ? locks : null;
}

export type AttendeeApi = ReturnType<typeof createAttendeeApi>;

const shared = new Map<string, AttendeeApi>();

/**
 * The ONE attendee client of this page for `backend`: the notifications, the account screen and the
 * bookmark sync must share it, because each keeps the session in memory and a sign-in must reach all.
 */
export function sharedAttendeeApi(backend: AppBackendPublic): AttendeeApi {
  const key = attendeeSessionKey(backend);
  let api = shared.get(key);
  if (!api) {
    api = createAttendeeApi(backend);
    shared.set(key, api);
  }
  return api;
}

/** The VAPID public key as `PushManager.subscribe` wants it (base64url → bytes). */
export function applicationServerKey(publicKey: string): Uint8Array<ArrayBuffer> {
  const bytes = base64UrlToBytes(publicKey);
  if (!bytes) throw new TypeError("The push key is not base64url.");
  return bytes;
}
