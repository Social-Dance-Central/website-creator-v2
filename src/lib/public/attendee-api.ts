/**
 * @file attendee-api.ts
 * @description The published app's attendee client for the festival app backend
 * (the festival's own Supabase project, see supabase-app/): an ANONYMOUS
 * Supabase session per browser — no account, no email — kept in localStorage,
 * and the two calls the Notifications plugin needs: registering this browser's
 * push subscription (`register_push_subscription`, which re-claims the endpoint
 * after a reinstall) and removing it. Plain `fetch` with the PUBLIC anon key the
 * page was published with; row-level security scopes every row to the session.
 * Export-safe: no editor imports, no SDK.
 */

import type { AppBackendPublic } from "./organizer-api";

export interface AttendeeSession {
  accessToken: string;
  refreshToken: string;
  /** Epoch seconds. */
  expiresAt: number;
  userId: string;
}

/** One session per festival project, so a browser visiting two apps keeps both. */
export function attendeeSessionKey(backend: AppBackendPublic): string {
  let host = backend.url;
  try {
    host = new URL(backend.url).host;
  } catch {
    /* keep the raw value */
  }
  return `sdc-attendee-session:${host}`;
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
}

interface Deps {
  fetch?: typeof fetch;
  now?: () => number;
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem">;
}

const TIMEOUT_MS = 15000;

function safeStorage(): Pick<Storage, "getItem" | "setItem" | "removeItem"> | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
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

function sessionFrom(body: unknown, now: () => number): AttendeeSession | null {
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const user = (typeof b.user === "object" && b.user !== null ? b.user : {}) as Record<string, unknown>;
  if (typeof b.access_token !== "string" || typeof b.refresh_token !== "string" || typeof user.id !== "string") return null;
  const expiresAt = typeof b.expires_at === "number"
    ? b.expires_at
    : Math.floor(now() / 1000) + (typeof b.expires_in === "number" ? b.expires_in : 3600);
  return { accessToken: b.access_token, refreshToken: b.refresh_token, expiresAt, userId: user.id };
}

/**
 * Attendee client for one app backend. `ensureSession` signs the browser in
 * anonymously the first time (Authentication → "Allow anonymous sign-ins" in the
 * festival project) and refreshes the token when it is about to expire.
 */
export function createAttendeeApi(backend: AppBackendPublic, deps: Deps = {}) {
  const doFetch = deps.fetch ?? ((input, init) => fetch(input, init));
  const now = deps.now ?? (() => Date.now());
  const storage = deps.storage ?? safeStorage();
  const key = attendeeSessionKey(backend);

  const load = (): AttendeeSession | null => {
    try {
      const raw = storage?.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<AttendeeSession>;
      if (typeof parsed.accessToken !== "string" || typeof parsed.refreshToken !== "string" || typeof parsed.userId !== "string") return null;
      return { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken, expiresAt: Number(parsed.expiresAt) || 0, userId: parsed.userId };
    } catch {
      return null;
    }
  };
  const save = (session: AttendeeSession | null) => {
    try {
      if (session) storage?.setItem(key, JSON.stringify(session));
      else storage?.removeItem(key);
    } catch {
      /* private mode: the session lasts the page */
    }
  };
  let session: AttendeeSession | null = load();

  const call = async (path: string, init: { method?: string; body?: string; headers?: Record<string, string> } = {}) => {
    const headers: Record<string, string> = { apikey: backend.anonKey, Accept: "application/json", ...init.headers };
    if (init.body !== undefined) headers["Content-Type"] = "application/json";
    let res: Response;
    try {
      res = await doFetch(backend.url + path, { method: init.method, body: init.body, headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw new AttendeeApiError(0, "No connection.");
    }
    return { status: res.status, body: await readBody(res) };
  };

  const signInAnonymously = async (): Promise<AttendeeSession> => {
    const { status, body } = await call("/auth/v1/signup", { method: "POST", body: JSON.stringify({ data: {} }) });
    const next = status >= 200 && status < 300 ? sessionFrom(body, now) : null;
    if (!next) throw new AttendeeApiError(status, "Anonymous sign-in is not available.");
    session = next;
    save(next);
    return next;
  };

  const ensureSession = async (): Promise<AttendeeSession> => {
    if (!session) return signInAnonymously();
    if (session.expiresAt - 60 > Math.floor(now() / 1000)) return session;
    const { status, body } = await call("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: JSON.stringify({ refresh_token: session.refreshToken }) });
    const next = status === 200 ? sessionFrom(body, now) : null;
    if (next) {
      session = next;
      save(next);
      return next;
    }
    // The refresh token is gone (storage restored from a backup, project reset): start over.
    session = null;
    save(null);
    return signInAnonymously();
  };

  const authed = async (path: string, init: { method?: string; body?: string; headers?: Record<string, string> } = {}) => {
    const current = await ensureSession();
    const first = await call(path, { ...init, headers: { Authorization: "Bearer " + current.accessToken, ...init.headers } });
    if (first.status !== 401) return first;
    // A revoked session: sign in again once and retry.
    session = null;
    save(null);
    const fresh = await ensureSession();
    return call(path, { ...init, headers: { Authorization: "Bearer " + fresh.accessToken, ...init.headers } });
  };

  return {
    get session() {
      return session;
    },
    ensureSession,

    /** Store (or re-claim) this browser's push subscription for the signed-in attendee. */
    async registerPushSubscription(subscription: PushSubscriptionInput, userAgent?: string): Promise<void> {
      const { status, body } = await authed("/rest/v1/rpc/register_push_subscription", {
        method: "POST",
        body: JSON.stringify({
          p_endpoint: subscription.endpoint,
          p_p256dh: subscription.keys.p256dh,
          p_auth: subscription.keys.auth,
          p_user_agent: userAgent ? userAgent.slice(0, 512) : null,
        }),
      });
      if (status < 200 || status >= 300) {
        const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
        throw new AttendeeApiError(status, typeof b.message === "string" ? b.message : "Could not save the subscription.");
      }
    },

    /** Forget this browser's subscription (the attendee switched notifications off). */
    async removePushSubscription(endpoint: string): Promise<void> {
      const { status } = await authed("/rest/v1/push_subscriptions?endpoint=eq." + encodeURIComponent(endpoint), {
        method: "DELETE",
        headers: { Prefer: "return=minimal" },
      });
      if (status < 200 || status >= 300) throw new AttendeeApiError(status, "Could not remove the subscription.");
    },
  };
}

export type AttendeeApi = ReturnType<typeof createAttendeeApi>;

/** The VAPID public key as `PushManager.subscribe` wants it (base64url → bytes). */
export function applicationServerKey(publicKey: string): Uint8Array<ArrayBuffer> {
  const base64 = publicKey.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
