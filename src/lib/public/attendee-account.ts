/**
 * @file attendee-account.ts
 * @description Attendee ACCOUNTS (Accounts plugin) on the festival app backend:
 * an attendee may sign in with their email so their notifications and bookmarks
 * follow them to every device. Signing in is optional; without it the attendee
 * stays the anonymous session of attendee-api.ts. Signing up IS signing in: the
 * first emailed code (or link) for an address creates the account, and a new
 * account is then asked for a display name (kept in the user's metadata).
 *
 * The email carries a 6-digit code AND a link (supabase-app/README.md,
 * app-backend-email.ts): on an iPhone, an app on the home screen keeps its storage
 * apart from Safari, so a link from Mail signs Safari in, not the installed app;
 * the code works anywhere. The link lands on `<app>/#sdc-login=<token hash>`
 * (`readLoginLinkToken`) and is verified by this page's script, so a mail scanner
 * that merely opens it does not spend it.
 *
 * A sign-in hands the account's session to the page's ONE attendee client
 * (`replaceSession`), so every existing call — push registration, bookmark sync —
 * now acts as the account: the push subscription is re-registered to it (the
 * endpoint moves from the device's anonymous identity) and the device's bookmarks
 * merge into the account's. Signing out forgets this device's session (GoTrue
 * `scope=local`: the account's other devices stay signed in) AND its bookmarks
 * (shared phones, owner decision); the next call is a new anonymous attendee, so
 * the device keeps receiving announcements. The account is remembered per festival
 * project (`sdc-attendee-account:<host>`) and only counts while the attendee
 * client's session is still that user: a refresh GoTrue refuses (account deleted,
 * signed out everywhere) turns it back into an anonymous device.
 * Plain fetch with the PUBLIC anon key; no SDK. Export-safe.
 */
import {
  attendeeSessionKey,
  isAnonymousSession,
  sharedAttendeeApi,
  type AttendeeApi,
  type AttendeeSession,
} from "./attendee-api";
import { createBackendCall, parseTokenAnswer, type AppBackendPublic, type BackendDeps } from "./app-backend-client";
import { clearDeviceBookmarks } from "./bookmark-sync";
import { browserStorage, readStorageString, removeStorageItem, writeStorageString } from "../storage";

/** The signed-in attendee account. */
export interface AttendeeAccount {
  userId: string;
  email: string;
  /** "" until the attendee chose one (a new account is asked right after signing in). */
  displayName: string;
}

/** Longest display name (characters). */
export const DISPLAY_NAME_MAX = 60;

/** The fragment a sign-in link lands on: `#sdc-login=<token hash>`. */
export const LOGIN_LINK_PARAM = "sdc-login";

/** GoTrue sign-out of this device's session only (the account's other devices stay signed in). */
const LOGOUT_PATH = "/auth/v1/logout?scope=local";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_HASH_RE = /^[A-Za-z0-9_-]{16,200}$/;

/** Why an account call failed, as a stable id the UI translates. */
export type AccountErrorReason = "bad_email" | "code_wrong" | "link_expired" | "rate_limited" | "network" | "bad_name" | "failed";

export class AccountApiError extends Error {
  readonly reason: AccountErrorReason;
  readonly status: number;
  constructor(reason: AccountErrorReason, status: number, message: string) {
    super(message);
    this.name = "AccountApiError";
    this.reason = reason;
    this.status = status;
  }
}

/** Where this festival project's account is remembered on the device. */
export function attendeeAccountKey(backend: AppBackendPublic): string {
  return attendeeSessionKey(backend).replace("sdc-attendee-session:", "sdc-attendee-account:");
}

/** A display name as stored: control characters dropped, spaces collapsed, at most DISPLAY_NAME_MAX. */
export function normalizeDisplayName(value: string): string {
  // eslint-disable-next-line no-control-regex -- strips control characters on purpose
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, DISPLAY_NAME_MAX);
}

/** The token hash of a sign-in link this page was opened with (`#sdc-login=…`), or null. */
export function readLoginLinkToken(hash: string): string | null {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const token = params.get(LOGIN_LINK_PARAM);
  return token && TOKEN_HASH_RE.test(token) ? token : null;
}

function loadAccount(key: string): AttendeeAccount | null {
  try {
    const raw = readStorageString(key);
    const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
    if (!parsed || typeof parsed.userId !== "string" || typeof parsed.email !== "string") return null;
    return { userId: parsed.userId, email: parsed.email, displayName: typeof parsed.displayName === "string" ? parsed.displayName : "" };
  } catch {
    return null;
  }
}

function errorFrom(status: number, body: unknown, fallback: AccountErrorReason): AccountApiError {
  const b = (typeof body === "object" && body !== null ? body : {}) as Record<string, unknown>;
  const code = typeof b.error_code === "string" ? b.error_code : "";
  if (status === 429 || code === "over_email_send_rate_limit" || code === "over_request_rate_limit") {
    return new AccountApiError("rate_limited", status, "Too many attempts. Wait a minute and try again.");
  }
  // A code or link is refused (wrong, expired, already used) with a 4xx; any other answer to it is a failure.
  const verifying = fallback === "code_wrong" || fallback === "link_expired";
  const reason = verifying && !(status >= 400 && status < 500) ? "failed" : fallback;
  const message = [b.msg, b.message, b.error_description].find((v): v is string => typeof v === "string");
  return new AccountApiError(reason, status, message ?? "Something went wrong. Try again.");
}

interface Deps extends BackendDeps {
  /** The page the sign-in link returns to (default: this app's home). */
  redirectTo?: string;
}

/**
 * Account client for one app backend, on top of the page's attendee client. Listeners
 * (`onChange`) hear every sign-in, sign-out and name change.
 */
export function createAccountApi(backend: AppBackendPublic, attendee: AttendeeApi, deps: Deps = {}) {
  const now = deps.now ?? (() => Date.now());
  const key = attendeeAccountKey(backend);
  const call = createBackendCall(backend, deps, () => new AccountApiError("network", 0, "No connection."));
  const listeners = new Set<() => void>();
  let account = loadAccount(key);

  const emit = () => {
    for (const listener of listeners) listener();
  };
  const setAccount = (next: AttendeeAccount | null) => {
    account = next;
    if (next) writeStorageString(key, JSON.stringify(next));
    else removeStorageItem(key);
    emit();
  };

  // The attendee client moved on to another identity (a refused refresh started a new anonymous
  // attendee, or another tab signed out): this device is no longer signed in.
  attendee.onSessionChange((next) => {
    if (account && next?.userId !== account.userId) setAccount(null);
  });

  /** The account, while the attendee client still acts as it. */
  const current = (): AttendeeAccount | null => {
    const session = attendee.session;
    if (!account || !session || session.userId !== account.userId || isAnonymousSession(session)) return null;
    return account;
  };

  const adopt = (body: unknown, fallbackEmail: string): AttendeeAccount => {
    const answer = parseTokenAnswer(body, now);
    const id = answer?.user.id;
    if (!answer || typeof id !== "string") throw new AccountApiError("failed", 200, "The sign-in answer was incomplete.");
    const meta = (typeof answer.user.user_metadata === "object" && answer.user.user_metadata !== null ? answer.user.user_metadata : {}) as Record<string, unknown>;
    const next: AttendeeAccount = {
      userId: id,
      email: typeof answer.user.email === "string" ? answer.user.email : fallbackEmail,
      displayName: typeof meta.display_name === "string" ? normalizeDisplayName(meta.display_name) : "",
    };
    const session: AttendeeSession = { accessToken: answer.accessToken, refreshToken: answer.refreshToken, expiresAt: answer.expiresAt, userId: id };
    // The account first, so the session-change listener above sees a matching account.
    account = next;
    writeStorageString(key, JSON.stringify(next));
    attendee.replaceSession(session);
    emit();
    return next;
  };

  const verify = async (payload: Record<string, string>, fallbackEmail: string, reason: "code_wrong" | "link_expired") => {
    const { status, body } = await call("/auth/v1/verify", { method: "POST", body: JSON.stringify({ type: "email", ...payload }) });
    if (status < 200 || status >= 300) throw errorFrom(status, body, reason);
    return adopt(body, fallbackEmail);
  };

  return {
    /** The signed-in account on this device, or null. */
    get account(): AttendeeAccount | null {
      return current();
    },

    onChange(listener: () => void): () => void {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    /** Step 1: email a code and a link to `email` (creates the account the first time). */
    async requestCode(email: string): Promise<void> {
      const address = email.trim().toLowerCase();
      if (!EMAIL_RE.test(address)) throw new AccountApiError("bad_email", 400, "Enter a valid email address.");
      const redirectTo = deps.redirectTo ?? (typeof window === "undefined" ? "" : window.location.origin + "/");
      const query = redirectTo ? "?redirect_to=" + encodeURIComponent(redirectTo) : "";
      const { status, body } = await call("/auth/v1/otp" + query, { method: "POST", body: JSON.stringify({ email: address, create_user: true }) });
      if (status < 200 || status >= 300) throw errorFrom(status, body, "failed");
    },

    /** Step 2a: the code from the email. */
    async verifyCode(email: string, code: string): Promise<AttendeeAccount> {
      const address = email.trim().toLowerCase();
      const token = code.replace(/\s+/g, "");
      if (!/^\d{6,10}$/.test(token)) throw new AccountApiError("code_wrong", 400, "Enter the code from the email.");
      return verify({ email: address, token }, address, "code_wrong");
    },

    /** Step 2b: the link from the email (`readLoginLinkToken`). */
    async verifyLink(tokenHash: string): Promise<AttendeeAccount> {
      if (!TOKEN_HASH_RE.test(tokenHash)) throw new AccountApiError("link_expired", 400, "This sign-in link is not valid.");
      return verify({ token_hash: tokenHash }, "", "link_expired");
    },

    /** Save the account's display name (asked right after a new account signs in). */
    async setDisplayName(name: string): Promise<AttendeeAccount> {
      const signedIn = current();
      const value = normalizeDisplayName(name);
      if (!signedIn) throw new AccountApiError("failed", 401, "Sign in first.");
      if (!value) throw new AccountApiError("bad_name", 400, "Enter your name.");
      const { status, body } = await attendee.request("/auth/v1/user", { method: "PUT", body: JSON.stringify({ data: { display_name: value } }) });
      if (status < 200 || status >= 300) throw errorFrom(status, body, "failed");
      const next = { ...signedIn, displayName: value };
      setAccount(next);
      return next;
    },

    /** How many devices of the account receive notifications (null when it cannot be told). */
    async countDevices(): Promise<number | null> {
      if (!current()) return null;
      try {
        const { status, headers } = await attendee.request("/rest/v1/push_subscriptions?select=id", {
          headers: { Prefer: "count=exact", "Range-Unit": "items", Range: "0-0" },
        });
        if (status !== 200 && status !== 206) return null;
        const total = /\/(\d+)$/.exec(headers.get("content-range") ?? "")?.[1];
        return total === undefined ? null : Number(total);
      } catch {
        return null;
      }
    },

    /**
     * Sign THIS device out: its bookmarks are removed (a shared phone must not keep the schedule),
     * and the next call is a new anonymous attendee, so the device still gets announcements.
     */
    async signOut(): Promise<void> {
      const session = attendee.session;
      clearDeviceBookmarks(browserStorage());
      setAccount(null);
      attendee.replaceSession(null);
      if (session && !isAnonymousSession(session)) {
        await call(LOGOUT_PATH, { method: "POST", headers: { Authorization: "Bearer " + session.accessToken } }).catch(() => undefined);
      }
    },
  };
}

export type AccountApi = ReturnType<typeof createAccountApi>;

const shared = new Map<string, AccountApi>();

/** The ONE account client of this page for `backend`, on the page's shared attendee client. */
export function sharedAccountApi(backend: AppBackendPublic): AccountApi {
  const key = attendeeAccountKey(backend);
  let api = shared.get(key);
  if (!api) {
    api = createAccountApi(backend, sharedAttendeeApi(backend));
    shared.set(key, api);
  }
  return api;
}
