/**
 * @file organizer-api.ts
 * @description The published app's client for the festival app backend (the
 * festival's own Supabase project, see supabase-app/), used by the management
 * screen (`/manage`): organizers sign in with an emailed one-time code and manage
 * attendees — the people behind tickets and wristbands. Plain `fetch` against the
 * project's Auth and REST APIs with the PUBLIC anon key the page was published
 * with; row-level security in the project (`is_app_organizer()`) is the gate, so
 * nothing here is privileged. No Supabase SDK: the app bundle stays small and the
 * calls are explicit. The session lives in localStorage so staff stay signed in
 * on their phone through the festival. Export-safe: no editor imports.
 */

import { resolveAppBackendConfig } from "@shared/app-backend";
import { WRISTBAND_ID_PATTERN, generateWristbandId } from "./wristband-id";

export interface AppBackendPublic {
  /** `https://<ref>.supabase.co` */
  url: string;
  anonKey: string;
}

/**
 * The backend the page was published with, or null for sites without a VALID one: the
 * same check as the export and the editor (`resolveAppBackendConfig`,
 * @shared/app-backend) — a hosted Supabase project URL and a publishable anon key. The
 * local Supabase CLI gateway only in a Vite dev build (never in a published app).
 */
export function appBackendFromPage(page: { app_backend_url?: unknown; app_backend_anon_key?: unknown }): AppBackendPublic | null {
  const config = resolveAppBackendConfig(page, { allowLocalDev: import.meta.env.DEV });
  return config ? { url: config.url, anonKey: config.anonKey } : null;
}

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

export function loadOrganizerSession(key: string = ORGANIZER_SESSION_KEY): OrganizerSession | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OrganizerSession>;
    if (typeof parsed.accessToken !== "string" || typeof parsed.refreshToken !== "string" || typeof parsed.email !== "string") return null;
    return { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken, expiresAt: Number(parsed.expiresAt) || 0, email: parsed.email };
  } catch {
    return null;
  }
}

export function saveOrganizerSession(session: OrganizerSession | null, key: string = ORGANIZER_SESSION_KEY): void {
  try {
    if (session) localStorage.setItem(key, JSON.stringify(session));
    else localStorage.removeItem(key);
  } catch {
    /* private mode: the session lasts the page */
  }
}

export type OrganizerErrorKind = "network" | "auth" | "forbidden" | "conflict" | "invalid" | "server";

export class OrganizerApiError extends Error {
  readonly kind: OrganizerErrorKind;
  readonly status: number;
  /** PostgREST / Postgres error code when known (e.g. "23505"). */
  readonly code: string;
  constructor(kind: OrganizerErrorKind, status: number, message: string, code = "") {
    super(message);
    this.name = "OrganizerApiError";
    this.kind = kind;
    this.status = status;
    this.code = code;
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
}

/** A generated wristband code (schema 4 registry). */
export interface WristbandCode {
  id: string;
  batch: string;
  /** `https://<app host>` printed in the code's QR. */
  base_url: string;
  created_at: string;
}

/** Largest batch generated in one go (printers take a CSV of this size easily). */
export const MAX_CODES_PER_BATCH = 5000;
const CODE_COLUMNS = "id,batch,base_url,created_at";
const INSERT_CHUNK = 500;

/** An announcement row with its delivery log (Notifications plugin). */
export interface Announcement {
  id: string;
  title: string;
  body: string | null;
  url: string | null;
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
}

/** organizer_push_stats(): subscribed phones and the ones that keep failing. */
export interface PushStats {
  subscribers: number;
  stale: number;
}

const ANNOUNCEMENT_COLUMNS = "id,title,body,url,publish_at,created_at,sent_at,announcement_deliveries(sent,failed,finished_at)";

/**
 * The columns organizers write. Never `profile_public`: a profile is private unless
 * the attendee makes it public (schema 6 revokes the organizers' grant on it).
 */
export type AttendeeInput = Partial<Pick<Attendee, "name" | "email" | "ticket_id" | "wristband_id" | "photo_url" | "bio" | "instagram" | "website" | "notes">>;

const ATTENDEE_COLUMNS = "id,name,email,ticket_id,wristband_id,profile_public,photo_url,bio,instagram,website,notes,wristband_attached_at,updated_at";
/** Supabase's PostgREST caps a response at 1000 rows: page through with Range. */
const PAGE_SIZE = 1000;
const TIMEOUT_MS = 15000;

interface Deps {
  fetch?: typeof fetch;
  now?: () => number;
  /** Test seam for code generation. */
  newCode?: () => string;
}

type Json = Record<string, unknown>;

interface CallInit {
  method?: string;
  body?: string;
  headers?: Record<string, string>;
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function errorFrom(status: number, body: unknown, fallback: string): OrganizerApiError {
  const b = (typeof body === "object" && body !== null ? body : {}) as Json;
  const message = [b.msg, b.message, b.error_description, b.error, b.details].find((v) => typeof v === "string" && v) as string | undefined;
  const code = typeof b.code === "string" ? b.code : "";
  if (status === 401) return new OrganizerApiError("auth", status, message ?? "Your session has ended. Sign in again.", code);
  if (status === 403 || code === "42501") return new OrganizerApiError("forbidden", status, "This email is not an organizer of this app.", code);
  if (status === 409 || code === "23505") return new OrganizerApiError("conflict", status, message ?? "Already in use.", code);
  if (status === 400 || status === 422 || code === "23514" || code === "22P02") return new OrganizerApiError("invalid", status, message ?? "Invalid value.", code);
  if (status === 429) return new OrganizerApiError("server", status, "Too many attempts. Wait a moment and try again.", code);
  return new OrganizerApiError("server", status, message ?? fallback, code);
}

/**
 * Organizer client for one app backend. `getSession` / `setSession` let the UI own
 * the session state; an expired access token is refreshed once before a call,
 * and a 401 from the project clears the session (the UI then shows sign-in).
 */
export function createOrganizerApi(backend: AppBackendPublic, deps: Deps = {}) {
  const doFetch = deps.fetch ?? ((input, init) => fetch(input, init));
  const newCode = deps.newCode ?? (() => generateWristbandId());
  const now = deps.now ?? (() => Date.now());
  const sessionKey = organizerSessionKey(backend.url);
  let session: OrganizerSession | null = loadOrganizerSession(sessionKey);
  const listeners = new Set<(session: OrganizerSession | null) => void>();

  const setSession = (next: OrganizerSession | null) => {
    session = next;
    saveOrganizerSession(next, sessionKey);
    for (const listener of listeners) listener(next);
  };

  const call = async (path: string, init: CallInit = {}): Promise<{ status: number; body: unknown; headers: Headers }> => {
    const headers: Record<string, string> = { apikey: backend.anonKey, Accept: "application/json", ...init.headers };
    if (init.body !== undefined && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
    let res: Response;
    try {
      res = await doFetch(backend.url + path, { method: init.method, body: init.body, headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw new OrganizerApiError("network", 0, "No connection. Check the wifi or mobile data and try again.");
    }
    return { status: res.status, body: await readBody(res), headers: res.headers };
  };

  const sessionFrom = (body: unknown, email: string): OrganizerSession => {
    const b = (typeof body === "object" && body !== null ? body : {}) as Json;
    if (typeof b.access_token !== "string" || typeof b.refresh_token !== "string") throw new OrganizerApiError("server", 200, "The sign-in answer was incomplete.");
    const user = (typeof b.user === "object" && b.user !== null ? b.user : {}) as Json;
    const expiresAt = typeof b.expires_at === "number" ? b.expires_at : Math.floor(now() / 1000) + (typeof b.expires_in === "number" ? b.expires_in : 3600);
    return { accessToken: b.access_token, refreshToken: b.refresh_token, expiresAt, email: typeof user.email === "string" ? user.email : email };
  };

  /** Refresh when the token is within a minute of expiring. Clears the session when the project refuses. */
  const ensureFresh = async (): Promise<OrganizerSession> => {
    if (!session) throw new OrganizerApiError("auth", 401, "Sign in to continue.");
    if (session.expiresAt - 60 > Math.floor(now() / 1000)) return session;
    const { status, body } = await call("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: JSON.stringify({ refresh_token: session.refreshToken }) });
    if (status !== 200) {
      setSession(null);
      throw new OrganizerApiError("auth", 401, "Your session has ended. Sign in again.");
    }
    const next = sessionFrom(body, session.email);
    setSession(next);
    return next;
  };

  /** An authenticated REST call; a 401 signs the organizer out. */
  const rest = async (path: string, init: CallInit = {}): Promise<{ data: unknown; headers: Headers }> => {
    const current = await ensureFresh();
    const { status, body, headers } = await call("/rest/v1" + path, { ...init, headers: { Authorization: "Bearer " + current.accessToken, ...init.headers } });
    if (status === 401) {
      setSession(null);
      throw errorFrom(status, body, "Signed out.");
    }
    if (status < 200 || status >= 300) throw errorFrom(status, body, "The app backend answered with an error.");
    return { data: body, headers };
  };

  /** Rows from a REST answer (anything else is treated as none). */
  const rows = (data: unknown): Attendee[] => (Array.isArray(data) ? (data as Attendee[]) : []);
  const codeRows = (data: unknown): WristbandCode[] => (Array.isArray(data) ? (data as WristbandCode[]) : []);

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
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) throw new OrganizerApiError("invalid", 400, "Enter a valid email address.");
      const { status, body } = await call("/auth/v1/otp", { method: "POST", body: JSON.stringify({ email: address, create_user: true }) });
      if (status < 200 || status >= 300) throw errorFrom(status, body, "The code could not be sent.");
    },

    /** Step 2: exchange the emailed code for a session. */
    async verifyCode(email: string, code: string): Promise<OrganizerSession> {
      const address = email.trim().toLowerCase();
      const token = code.replace(/\s+/g, "");
      if (!token) throw new OrganizerApiError("invalid", 400, "Enter the code from the email.");
      const { status, body } = await call("/auth/v1/verify", { method: "POST", body: JSON.stringify({ type: "email", email: address, token }) });
      if (status < 200 || status >= 300) {
        const err = errorFrom(status, body, "The code was not accepted.");
        throw err.kind === "auth" || err.kind === "forbidden" ? new OrganizerApiError("invalid", status, "That code is wrong or has expired. Request a new one.", err.code) : err;
      }
      const next = sessionFrom(body, address);
      setSession(next);
      return next;
    },

    async signOut(): Promise<void> {
      const current = session;
      setSession(null);
      if (current) {
        await call("/auth/v1/logout", { method: "POST", headers: { Authorization: "Bearer " + current.accessToken } }).catch(() => undefined);
      }
    },

    /**
     * Every attendee, by name. Also the organizer check: a signed-in address that is
     * not listed in app_organizers sees an empty list, which the UI reports as such.
     */
    /** A fresh access token for the app's own server (announcement dispatch, prune). */
    async accessToken(): Promise<string> {
      return (await ensureFresh()).accessToken;
    },

    /** Newest 50 announcements (scheduled ones included) with their delivery logs. */
    async listAnnouncements(): Promise<Announcement[]> {
      const { data } = await rest(`/announcements?select=${ANNOUNCEMENT_COLUMNS}&order=publish_at.desc&limit=50`);
      return Array.isArray(data) ? (data as Announcement[]) : [];
    },

    async createAnnouncement(input: AnnouncementInput): Promise<Announcement> {
      const title = input.title.trim();
      if (!title) throw new OrganizerApiError("invalid", 400, "Enter a title.");
      const body: Record<string, unknown> = { title, body: input.body?.trim() || null, url: input.url?.trim() || null };
      if (input.publish_at) body.publish_at = input.publish_at;
      const { data } = await rest(`/announcements?select=${ANNOUNCEMENT_COLUMNS}`, {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(body),
      });
      const row = Array.isArray(data) ? (data[0] as Announcement | undefined) : undefined;
      if (!row) throw new OrganizerApiError("server", 200, "The announcement was not returned.");
      return row;
    },

    async deleteAnnouncement(id: string): Promise<void> {
      await rest(`/announcements?id=eq.${encodeURIComponent(id)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
    },

    async pushStats(): Promise<PushStats> {
      const { data } = await rest("/rpc/organizer_push_stats", { method: "POST", body: "{}" });
      const row = Array.isArray(data) ? (data[0] as Partial<PushStats> | undefined) : undefined;
      const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" ? Number(v) || 0 : 0);
      return { subscribers: count(row?.subscribers), stale: count(row?.stale) };
    },

    async listAttendees(): Promise<Attendee[]> {
      const all: Attendee[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data } = await rest(`/attendees?select=${ATTENDEE_COLUMNS}&order=name.asc,id.asc`, {
          headers: { Range: `${String(from)}-${String(from + PAGE_SIZE - 1)}`, "Range-Unit": "items" },
        });
        const page = rows(data);
        all.push(...page);
        if (page.length < PAGE_SIZE) break;
      }
      return all;
    },

    async createAttendee(input: AttendeeInput): Promise<Attendee> {
      const { data } = await rest(`/attendees?select=${ATTENDEE_COLUMNS}`, {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(cleanInput(input)),
      });
      const row = rows(data)[0];
      if (!row) throw new OrganizerApiError("server", 200, "The attendee was not returned after saving.");
      return row;
    },

    async updateAttendee(id: string, input: AttendeeInput): Promise<Attendee> {
      const { data } = await rest(`/attendees?id=eq.${encodeURIComponent(id)}&select=${ATTENDEE_COLUMNS}`, {
        method: "PATCH",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify(cleanInput(input)),
      });
      const row = rows(data)[0];
      if (!row) throw new OrganizerApiError("forbidden", 404, "This attendee no longer exists, or you may not edit them.");
      return row;
    },

    async deleteAttendee(id: string): Promise<void> {
      await rest(`/attendees?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
    },

    /** The attendee wearing a wristband, straight from the project (null when unattached). */
    async findByWristband(wristbandId: string): Promise<Attendee | null> {
      if (!WRISTBAND_ID_PATTERN.test(wristbandId)) throw new OrganizerApiError("invalid", 400, "Not a wristband id.");
      const { data } = await rest(`/attendees?wristband_id=eq.${wristbandId}&select=${ATTENDEE_COLUMNS}&limit=1`);
      return rows(data)[0] ?? null;
    },

    /**
     * Attach a wristband to an attendee. A wristband already on someone else is a
     * `conflict` error that names them, so staff can sort it out at the desk.
     */
    async attachWristband(attendeeId: string, wristbandId: string): Promise<Attendee> {
      if (!WRISTBAND_ID_PATTERN.test(wristbandId)) throw new OrganizerApiError("invalid", 400, "Not a wristband id.");
      try {
        return await this.updateAttendee(attendeeId, { wristband_id: wristbandId });
      } catch (error) {
        if (error instanceof OrganizerApiError && error.kind === "conflict") {
          const owner = await this.findByWristband(wristbandId).catch(() => null);
          throw new OrganizerApiError("conflict", error.status, owner ? `This wristband is already attached to ${owner.name}.` : "This wristband is already attached to another attendee.", error.code);
        }
        throw error;
      }
    },

    async detachWristband(attendeeId: string): Promise<Attendee> {
      return this.updateAttendee(attendeeId, { wristband_id: null });
    },

    /** Every generated code, oldest first (1000-row pages). */
    async listCodes(): Promise<WristbandCode[]> {
      const all: WristbandCode[] = [];
      for (let from = 0; ; from += PAGE_SIZE) {
        const { data } = await rest(`/wristband_codes?select=${CODE_COLUMNS}&order=created_at.asc,id.asc`, {
          headers: { Range: `${String(from)}-${String(from + PAGE_SIZE - 1)}`, "Range-Unit": "items" },
        });
        const page = codeRows(data);
        all.push(...page);
        if (page.length < PAGE_SIZE) break;
      }
      return all;
    },

    /**
     * Generate `count` new codes for `batch`, printed with `baseUrl`. Codes are
     * random; the project's primary key guarantees uniqueness across every batch:
     * inserts skip codes that already exist (ignore-duplicates) and the shortfall
     * is regenerated until the batch is complete.
     */
    async createCodes(batch: string, baseUrl: string, count: number): Promise<WristbandCode[]> {
      const label = batch.trim();
      if (!label || label.length > 80) throw new OrganizerApiError("invalid", 400, "Give the batch a name (up to 80 characters).");
      if (!Number.isInteger(count) || count < 1 || count > MAX_CODES_PER_BATCH) {
        throw new OrganizerApiError("invalid", 400, `Choose between 1 and ${String(MAX_CODES_PER_BATCH)} codes.`);
      }
      if (!isHttpsOrigin(baseUrl)) throw new OrganizerApiError("invalid", 400, "The address must be an https address without a path.");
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
        const { data } = await rest(`/wristband_codes?on_conflict=id&select=${CODE_COLUMNS}`, {
          method: "POST",
          headers: { Prefer: "return=representation,resolution=ignore-duplicates" },
          body: JSON.stringify(ids.map((id) => ({ id, batch: label, base_url: baseUrl }))),
        });
        created.push(...codeRows(data));
      }
      return created;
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
  if (input.notes !== undefined) out.notes = text(input.notes) ?? null;
  return out;
}
