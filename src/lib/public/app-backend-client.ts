/**
 * @file app-backend-client.ts
 * @description The transport both published-app clients share (`organizer-api.ts`,
 * `attendee-api.ts`): plain `fetch` against the festival's own Supabase project (GoTrue Auth + PostgREST)
 * with the PUBLIC anon key. It owns what used to be copy-adapted in each client: the injectable
 * fetch/clock seam, the 15 s timeout, response-body reading, the GoTrue token-answer parser, the
 * stored-session codec (localStorage, errors swallowed) and the 60 s-skew "is this token about to
 * expire" check. What differs stays in the facades: the error class they throw, the identity field
 * of their session (`email` / `userId`) and what they do when a refresh is refused (organizer: sign
 * out; attendee: sign in anonymously again). The transport decides WHEN a refresh counts as refused
 * (`classifyRefreshAnswer`: only a 400/401 invalid-grant answer; 429, 5xx and network errors keep the
 * session) and gives both facades `singleFlight`, so concurrent calls share one refresh. Also the small
 * GoTrue facts the facades used to spell each: the sign-out path, the e-mail check, the error-message
 * picker and the per-project storage key. Export-safe: no editor imports, no SDK.
 */

import type { AppBackendPublic } from "./app-backend-public";
import { readStorageString, removeStorageItem, writeStorageString, type StorageLike } from "../storage";
import { timeoutSignal } from "./timeout-signal";

export type { AppBackendPublic };

/** Every request to the project is aborted after this long. */
export const BACKEND_TIMEOUT_MS = 15000;
/** A token this close to expiring (seconds) is refreshed before it is used. */
export const TOKEN_REFRESH_SKEW_SECONDS = 60;
/** Lifetime assumed when GoTrue sends neither `expires_at` nor `expires_in` (seconds). */
const DEFAULT_TOKEN_LIFETIME_SECONDS = 3600;

/** GoTrue sign-out of ONE session (this device's); the account's other devices stay signed in. */
export const LOGOUT_PATH = "/auth/v1/logout?scope=local";

/** The e-mail shape every sign-in form checks before asking GoTrue (the project's own check is the real one). */
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The first human-readable message of a GoTrue / PostgREST error body: `msg`, `message`, `error_description`,
 * then any `extraKeys` (PostgREST: `error`, `details`); non-empty strings only. Undefined when there is none.
 */
export function gotrueMessage(body: unknown, extraKeys: readonly string[] = []): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const b = body as Record<string, unknown>;
  for (const key of ["msg", "message", "error_description", ...extraKeys]) {
    const value = b[key];
    if (typeof value === "string" && value) return value;
  }
  return undefined;
}

/**
 * A localStorage key scoped to one festival project: `<prefix>:<project host>`, so a browser visiting two
 * apps keeps both apart. A backend URL that does not parse keeps its raw value (it still separates projects).
 */
export function projectKey(prefix: string, backend: Pick<AppBackendPublic, "url">): string {
  let host = backend.url;
  try {
    host = new URL(backend.url).host;
  } catch {
    /* keep the raw value */
  }
  return `${prefix}:${host}`;
}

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
    // The timer covers the body read too, and is cleared once the call is done.
    const timeout = timeoutSignal(BACKEND_TIMEOUT_MS);
    try {
      let res: Response;
      try {
        res = await doFetch(backend.url + path, { method: init.method, body: init.body, headers, signal: timeout.signal });
      } catch {
        throw networkError();
      }
      return { status: res.status, body: await readBody(res), headers: res.headers };
    } finally {
      timeout.clear();
    }
  };
}

/** The GoTrue refresh-token grant. */
export function refreshTokenRequest(refreshToken: string): { path: string; init: BackendCallInit } {
  return { path: "/auth/v1/token?grant_type=refresh_token", init: { method: "POST", body: JSON.stringify({ refresh_token: refreshToken }) } };
}

/**
 * GoTrue's error ids for a refresh token that will never work again: the token (or its session, or its
 * user) is gone, was rotated away, or was revoked by a sign-out. Older GoTrue answers only the OAuth
 * `error: "invalid_grant"`; newer versions also send one of these `error_code`s.
 */
const REVOKED_REFRESH_CODES = new Set([
  "refresh_token_not_found",
  "refresh_token_already_used",
  "session_not_found",
  "session_expired",
  "user_not_found",
  "user_banned",
]);

export type RefreshVerdict = "ok" | "revoked" | "unavailable";

/**
 * What a refresh-token answer means: `"ok"` (200: parse the new tokens), `"revoked"` (400/401 with an
 * invalid-grant style error: the session is over, sign out or start again) or `"unavailable"` (anything
 * else: 429, 5xx, a gateway page, an unexpected 4xx; the stored session stays and the caller gets a
 * retryable error). Only a definite "this token is gone" ends a session: a door phone must not be
 * signed out, and an attendee must not be re-created (orphaning their bookmarks), on a hiccup.
 */
export function classifyRefreshAnswer(status: number, body: unknown): RefreshVerdict {
  if (status === 200) return "ok";
  if (status !== 400 && status !== 401) return "unavailable";
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  if (b.error === "invalid_grant") return "revoked";
  if (typeof b.error_code === "string" && REVOKED_REFRESH_CODES.has(b.error_code)) return "revoked";
  // GoTrue builds that send only a message ("Invalid Refresh Token: Refresh Token Not Found").
  const message = gotrueMessage(b);
  return message !== undefined && /invalid refresh token|refresh token not found/i.test(message) ? "revoked" : "unavailable";
}

/**
 * Wrap `task` so concurrent callers share ONE run: while it is in flight every call gets the same
 * promise; once it settles the next call starts a new run. Used for the token refresh (a refresh token
 * is single-use: a second parallel refresh with it could be refused and end the session) and the
 * attendee's first anonymous sign-in (two parallel sign-ins would create two users).
 */
export function singleFlight<T>(task: () => Promise<T>): () => Promise<T> {
  let inFlight: Promise<T> | null = null;
  return () => {
    inFlight ??= task().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };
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
