/**
 * @file app-backend-client.ts
 * @description The transport both published-app clients share (`organizer-api.ts`,
 * `attendee-api.ts`): plain `fetch` against the festival's own Supabase project (GoTrue Auth + PostgREST)
 * with the PUBLIC anon key. It owns what used to be copy-adapted in each client: the injectable
 * fetch/clock seam, the 15 s timeout, response-body reading, the GoTrue token-answer parser, the
 * stored-session codec (localStorage, errors swallowed) and the 60 s-skew "is this token about to
 * expire" check. What differs stays in the facades: the error class they throw, the identity field
 * of their session (`email` / `userId`) and what they do when a refresh is refused (organizer: sign
 * out; attendee: sign in anonymously again). Export-safe: no editor imports, no SDK.
 */

import { readStorageString, removeStorageItem, writeStorageString, type StorageLike } from "../storage";

export interface AppBackendPublic {
  /** `https://<ref>.supabase.co` */
  url: string;
  anonKey: string;
}

/** Every request to the project is aborted after this long. */
export const BACKEND_TIMEOUT_MS = 15000;
/** A token this close to expiring (seconds) is refreshed before it is used. */
export const TOKEN_REFRESH_SKEW_SECONDS = 60;
/** Lifetime assumed when GoTrue sends neither `expires_at` nor `expires_in` (seconds). */
const DEFAULT_TOKEN_LIFETIME_SECONDS = 3600;

/** The seam both clients expose to tests. */
export interface BackendDeps {
  fetch?: typeof fetch;
  now?: () => number;
}

/** The default `fetch`, resolved lazily so a test's later stub is honoured. */
export const defaultFetch: typeof fetch = (input, init) => fetch(input, init);

/** A response body: parsed JSON, the raw text when it is not JSON, null when empty. */
export async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

export interface BackendCallInit {
  method?: string;
  body?: string;
  headers?: Record<string, string>;
}

export interface BackendCallResult {
  status: number;
  body: unknown;
  headers: Headers;
}

/**
 * One timed request to `backend.url + path` with the anon key (never throws on an HTTP status). A
 * request body gets `Content-Type: application/json` unless the caller set one. A failure to reach the
 * project at all throws whatever `networkError()` builds, so each facade keeps its own error class.
 */
export function createBackendCall(
  backend: AppBackendPublic,
  deps: BackendDeps,
  networkError: () => Error,
): (path: string, init?: BackendCallInit) => Promise<BackendCallResult> {
  const doFetch = deps.fetch ?? defaultFetch;
  return async (path, init = {}) => {
    const headers: Record<string, string> = { apikey: backend.anonKey, Accept: "application/json", ...init.headers };
    if (init.body !== undefined && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
    let res: Response;
    try {
      res = await doFetch(backend.url + path, { method: init.method, body: init.body, headers, signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS) });
    } catch {
      throw networkError();
    }
    return { status: res.status, body: await readBody(res), headers: res.headers };
  };
}

/** The GoTrue refresh-token grant. */
export function refreshTokenRequest(refreshToken: string): { path: string; init: BackendCallInit } {
  return { path: "/auth/v1/token?grant_type=refresh_token", init: { method: "POST", body: JSON.stringify({ refresh_token: refreshToken }) } };
}

/** True while the token is more than `TOKEN_REFRESH_SKEW_SECONDS` from expiring. `expiresAt` is epoch seconds. */
export function isTokenFresh(expiresAt: number, now: () => number): boolean {
  return expiresAt - TOKEN_REFRESH_SKEW_SECONDS > Math.floor(now() / 1000);
}

export interface TokenSession {
  accessToken: string;
  refreshToken: string;
  /** Epoch seconds. */
  expiresAt: number;
}

/**
 * The tokens (and raw `user` object) of a GoTrue sign-in/refresh answer, or null when the answer has no
 * usable token pair. `expires_at` wins; else `now + expires_in`; else one hour.
 */
export function parseTokenAnswer(body: unknown, now: () => number): (TokenSession & { user: Record<string, unknown> }) | null {
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  if (typeof b.access_token !== "string" || typeof b.refresh_token !== "string") return null;
  const user = (typeof b.user === "object" && b.user !== null ? b.user : {}) as Record<string, unknown>;
  const expiresAt = typeof b.expires_at === "number"
    ? b.expires_at
    : Math.floor(now() / 1000) + (typeof b.expires_in === "number" ? b.expires_in : DEFAULT_TOKEN_LIFETIME_SECONDS);
  return { accessToken: b.access_token, refreshToken: b.refresh_token, expiresAt, user };
}

/**
 * The session stored under `key`, or null when absent, corrupt or lacking its identity field. A missing or
 * non-numeric expiry reads as 0 (already expired, so the next call refreshes).
 */
export function loadStoredSession<K extends string>(
  key: string,
  identityField: K,
  storage?: StorageLike | null,
): (TokenSession & Record<K, string>) | null {
  try {
    const raw = readStorageString(key, storage);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const identity = parsed[identityField];
    if (typeof parsed.accessToken !== "string" || typeof parsed.refreshToken !== "string" || typeof identity !== "string") return null;
    return { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken, expiresAt: Number(parsed.expiresAt) || 0, [identityField]: identity } as TokenSession & Record<K, string>;
  } catch {
    return null;
  }
}

/** Persist (or, with null, forget) a session. Storage errors are swallowed: the session then lasts the page. */
export function saveStoredSession(key: string, session: TokenSession | null, storage?: StorageLike | null): void {
  if (session) writeStorageString(key, JSON.stringify(session), storage);
  else removeStorageItem(key, storage);
}
