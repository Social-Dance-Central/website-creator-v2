/**
 * @file attendee-account.ts
 * @description Attendee ACCOUNTS (Accounts plugin) on the festival app backend:
 * an attendee may sign in with their email so their notifications and bookmarks
 * follow them to every device. Signing in is optional; without it the attendee
 * stays the anonymous session of attendee-api.ts. Signing up IS signing in: the
 * first emailed code (or link) for an address creates the account, and a new
 * account is then asked for a display name (kept in the user's metadata).
 *
 * The email carries a code (6 to 10 digits, the project's Email OTP Length) AND a
 * link (supabase-app/README.md, app-backend-email.ts): on an iPhone, an app on the
 * home screen keeps its storage apart from Safari, so a link from Mail signs Safari
 * in, not the installed app; the code works anywhere. The link lands on
 * `<Site URL>/#sdc-login=<token hash>` (the project's admin-set Site URL, i.e. the
 * published app; SEC-APP-8), which the exported page's head script takes out of the
 * address bar before any analytics runs (SEC-APP-3, `takeLoginLinkToken`,
 * `readLoginLinkToken`), and is NEVER verified on page
 * load (SEC-APP-1): a link someone else sent would otherwise sign this phone into their account (login
 * CSRF), and a mail scanner that runs the page would spend the one-time token (and
 * the code with it). The account sheet asks first, and `verifyLink` only runs on
 * that tap. `requestCode` leaves a pending-request marker (`{email, at}`, valid
 * {@link PENDING_SIGN_IN_MAX_AGE_MS}) so the sheet can say "Sign in as <email>?"
 * for a sign-in THIS app asked for, warn when it did not (another device, the
 * organizer screens of the same project), and `verifyLink` refuses — and revokes —
 * a link that signs in another address than the one asked for. A device signed in
 * to one account never switches silently: the sheet asks, the link is verified first,
 * and only a sign-in that is adopted signs the old account out (clearing the device);
 * a refused link leaves it signed in (SEC-APP-5).
 *
 * A sign-in hands the account's session to the page's ONE attendee client
 * (`replaceSession`), so every existing call — push registration, bookmark sync —
 * now acts as the account: the push subscription is re-registered to it (the
 * endpoint moves from the device's anonymous identity) and the device's bookmarks
 * merge into the account's. Signing out forgets this device's session (GoTrue
 * `scope=local`: the account's other devices stay signed in), its bookmarks and the
 * reminders it already showed (shared phones, owner decision), and moves the
 * device's push subscription off the account AT ONCE: it is registered to the new
 * anonymous attendee, or — when that is not possible (no anonymous sign-in on the
 * venue wifi) — deleted with the account's token, never left on the account
 * (SEC-APP-6). The device keeps its browser subscription, so it keeps receiving
 * announcements once registered again. The account is remembered per festival
 * project (`sdc-attendee-account:<host>`) and only counts while the attendee
 * client's session is still that user: a refresh GoTrue refuses (account deleted,
 * signed out everywhere) turns it back into an anonymous device; another tab's
 * sign-in or sign-out is followed through the attendee client's cross-tab session.
 *
 * An ORGANIZER's address is never signed in here (SEC-APP-1): an emailed-code session
 * of a listed organizer is a full organizer session (`is_app_organizer()`), and this
 * client keeps its session in localStorage on the app origin, where any editor's
 * Script or Shortcode block could read it — `/manage` keeps organizer tokens in
 * memory for that reason. So every verify asks the project `rpc/is_app_organizer`
 * with the NEW token before adopting it; an organizer session (or an answer that
 * cannot tell, e.g. offline: fail closed) is ended (GoTrue logout, scope local) and
 * refused with `organizer_email` (or `check_failed`: the code is spent, ask for a new
 * one), and the device stays on its previous identity. An address can also become an
 * organizer's later, so a stored account is asked again on every page load and after
 * every token refresh this tab makes (`recheckOrganizer`): an organizer is signed out
 * like `signOut` and the sheet says why (`organizer_signed_out`); a check that cannot
 * be made keeps the session and is retried later.
 * Plain fetch with the PUBLIC anon key; no SDK. Export-safe.
 */
import { bytesToBase64Url } from "@shared/base64url";
import {
  isAnonymousSession,
  sharedAttendeeApi,
  type AttendeeApi,
  type AttendeeSession,
  type PushSubscriptionInput,
} from "./attendee-api";
import {
  EMAIL_RE,
  LOGOUT_PATH,
  createBackendCall,
  gotrueMessage,
  isTokenFresh,
  parseTokenAnswer,
  projectKey,
  refreshTokenRequest,
  type AppBackendPublic,
  type BackendDeps,
} from "./app-backend-client";
import { clearDeviceBookmarks } from "./bookmark-sync";
import { remindersShownKey } from "./in-app-reminders";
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

/**
 * The window variable the exported app's head script hands a sign-in link's fragment over in, after
 * taking it out of the address bar before any analytics runs (SEC-APP-3, scaffold.ts
 * `LOGIN_LINK_STRIP_JS`). Read once, by `takeLoginLinkToken`.
 */
export const LOGIN_LINK_HANDOFF = "__sdcLoginHash";

/** How long a code request of this app counts as "this device asked" (GoTrue's default code lifetime). */
export const PENDING_SIGN_IN_MAX_AGE_MS = 60 * 60 * 1000;

const TOKEN_HASH_RE = /^[A-Za-z0-9_-]{16,200}$/;

/** The first wait before a stored account's organizer check that could not be made is asked again (SEC-APP-1). */
export const ORGANIZER_RECHECK_RETRY_MS = 60_000;
/** The longest wait between those retries (the wait doubles from {@link ORGANIZER_RECHECK_RETRY_MS}). */
export const ORGANIZER_RECHECK_RETRY_MAX_MS = 30 * 60_000;

/** Why an account call failed, as a stable id the UI translates. */
export type AccountErrorReason =
  | "bad_email"
  | "code_wrong"
  | "link_expired"
  | "link_other_account"
  | "organizer_email"
  /** The account signed in here became an organizer's address: this device was signed out (SEC-APP-1). */
  | "organizer_signed_out"
  /** The code or link was accepted (and so used up) but the organizer check could not be made (SEC-APP-2). */
  | "check_failed"
  | "rate_limited"
  | "network"
  | "bad_name"
  | "failed";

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
  return projectKey("sdc-attendee-account", backend);
}

/** Where this app remembers the sign-in it asked a code for (`requestCode`). */
export function pendingSignInKey(backend: AppBackendPublic): string {
  return projectKey("sdc-attendee-sign-in", backend);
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

/**
 * The sign-in link token this page was opened with, ONCE (the next call returns null). The exported
 * head script already moved the fragment out of the address bar into `window[LOGIN_LINK_HANDOFF]`;
 * without it (the dev harness, a page built before SEC-APP-3) the fragment is read here and removed
 * from the address bar and history at once. The token is a one-time secret: never verified here.
 */
export function takeLoginLinkToken(win: Pick<Window, "location" | "history">): string | null {
  const slot = win as unknown as Record<string, unknown>;
  const handed = slot[LOGIN_LINK_HANDOFF];
  if (typeof handed === "string") {
    slot[LOGIN_LINK_HANDOFF] = undefined;
    return readLoginLinkToken(handed);
  }
  const token = readLoginLinkToken(win.location.hash);
  if (token) win.history.replaceState(win.history.state, "", win.location.pathname + win.location.search);
  return token;
}

type AccountStorage = Pick<Storage, "length" | "key" | "getItem" | "setItem" | "removeItem">;

function loadAccount(key: string, storage: AccountStorage | null): AttendeeAccount | null {
  try {
    const raw = readStorageString(key, storage);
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
  return new AccountApiError(reason, status, gotrueMessage(b) ?? "Something went wrong. Try again.");
}

/** This browser's push subscription, as the attendee client registers it (null when there is none). */
async function browserPushSubscription(): Promise<PushSubscriptionInput | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (!subscription) return null;
  const json = subscription.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return null;
  const key = subscription.options.applicationServerKey;
  return { endpoint: json.endpoint, keys: { p256dh: json.keys.p256dh, auth: json.keys.auth }, pushPublicKey: key ? bytesToBase64Url(new Uint8Array(key)) : undefined };
}

interface Deps extends BackendDeps {
  /**
   * Sent as `redirect_to` with the code request (default: this app's home). The template's link no longer
   * uses it (it is built from the project's Site URL, SEC-APP-8); kept so a project still on the old
   * `{{ .RedirectTo }}` template keeps linking to this app until the admin re-pastes it.
   */
  redirectTo?: string;
  /** Device storage (default localStorage). */
  storage?: AccountStorage | null;
  /** This browser's push subscription (default: the service worker's); moved off the account on sign-out. */
  pushSubscription?: () => Promise<PushSubscriptionInput | null>;
  /** Where other tabs' `storage` events arrive (default `window`; null = none). */
  storageEvents?: Pick<Window, "addEventListener"> | null;
}

/** The sign-in this app asked a code for, while recent (see PENDING_SIGN_IN_MAX_AGE_MS). */
export interface PendingSignIn {
  email: string;
  /** Epoch ms of the request. */
  at: number;
}

/**
 * Account client for one app backend, on top of the page's attendee client. Listeners
 * (`onChange`) hear every sign-in, sign-out and name change, this tab's or another's.
 */
export function createAccountApi(backend: AppBackendPublic, attendee: AttendeeApi, deps: Deps = {}) {
  const now = deps.now ?? (() => Date.now());
  const storage = deps.storage !== undefined ? deps.storage : browserStorage();
  const key = attendeeAccountKey(backend);
  const pendingKey = pendingSignInKey(backend);
  const pushSubscription = deps.pushSubscription ?? browserPushSubscription;
  const call = createBackendCall(backend, deps, () => new AccountApiError("network", 0, "No connection."));
  const listeners = new Set<() => void>();
  let account = loadAccount(key, storage);

  const emit = () => {
    for (const listener of listeners) listener();
  };
  const setAccount = (next: AttendeeAccount | null) => {
    account = next;
    if (next) writeStorageString(key, JSON.stringify(next), storage);
    else removeStorageItem(key, storage);
    emit();
  };

  // The attendee client moved on to another identity: a refused refresh started a new anonymous
  // attendee, or ANOTHER TAB signed in or out (its session was adopted). Follow it.
  attendee.onSessionChange((next) => {
    if (account && next?.userId === account.userId) return;
    const stored = loadAccount(key, storage);
    if (next && stored?.userId === next.userId && !isAnonymousSession(next)) {
      account = stored;
      emit();
      return;
    }
    if (account) setAccount(null);
  });
  // Another tab changed the account's name.
  const events = deps.storageEvents !== undefined ? deps.storageEvents : typeof window === "undefined" ? null : window;
  events?.addEventListener("storage", (event: StorageEvent) => {
    if (event.key !== key) return;
    const stored = loadAccount(key, storage);
    if (stored && stored.userId === attendee.session?.userId) {
      account = stored;
      emit();
    }
  });

  /** The account, while the attendee client still acts as it. */
  const current = (): AttendeeAccount | null => {
    const session = attendee.session;
    if (!account || !session || session.userId !== account.userId || isAnonymousSession(session)) return null;
    return account;
  };

  const pending = (): PendingSignIn | null => {
    try {
      const raw = readStorageString(pendingKey, storage);
      const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
      if (!parsed || typeof parsed.email !== "string" || typeof parsed.at !== "number") return null;
      const age = now() - parsed.at;
      return age >= 0 && age <= PENDING_SIGN_IN_MAX_AGE_MS ? { email: parsed.email, at: parsed.at } : null;
    } catch {
      return null;
    }
  };

  /** The session of a verify answer, and the account it signs in (not adopted yet). */
  const parseSignIn = (body: unknown, fallbackEmail: string): { next: AttendeeAccount; session: AttendeeSession } => {
    const answer = parseTokenAnswer(body, now);
    const id = answer?.user.id;
    if (!answer || typeof id !== "string") throw new AccountApiError("failed", 200, "The sign-in answer was incomplete.");
    const meta = (typeof answer.user.user_metadata === "object" && answer.user.user_metadata !== null ? answer.user.user_metadata : {}) as Record<string, unknown>;
    return {
      next: {
        userId: id,
        email: typeof answer.user.email === "string" ? answer.user.email : fallbackEmail,
        displayName: typeof meta.display_name === "string" ? normalizeDisplayName(meta.display_name) : "",
      },
      session: { accessToken: answer.accessToken, refreshToken: answer.refreshToken, expiresAt: answer.expiresAt, userId: id },
    };
  };

  const adopt = ({ next, session }: { next: AttendeeAccount; session: AttendeeSession }): AttendeeAccount => {
    // The account first, so the session-change listener above sees a matching account.
    account = next;
    writeStorageString(key, JSON.stringify(next), storage);
    removeStorageItem(pendingKey, storage);
    attendee.replaceSession(session);
    emit();
    return next;
  };

  /** End a session on the project (GoTrue logout of that session only); failures are ignored. */
  const revoke = (accessToken: string) =>
    call(LOGOUT_PATH, { method: "POST", headers: { Authorization: "Bearer " + accessToken } }).then(() => undefined, () => undefined);

  /**
   * Whether `accessToken` is an ORGANIZER session of the project (SEC-APP-1): true, false, or the
   * reason the project could not tell (no connection, an error answer) — the caller fails closed.
   */
  const organizerSession = async (accessToken: string): Promise<boolean | "network" | "failed"> => {
    try {
      const { status, body } = await call("/rest/v1/rpc/is_app_organizer", {
        method: "POST",
        headers: { Authorization: "Bearer " + accessToken },
        body: "{}",
      });
      return status === 200 && typeof body === "boolean" ? body : "failed";
    } catch {
      return "network";
    }
  };

  const verify = async (
    payload: Record<string, string>,
    fallbackEmail: string,
    reason: "code_wrong" | "link_expired",
    expectedEmail: string | null,
    switchAccount = false,
  ) => {
    // Never a silent switch from one account to another: only an explicit switch (the sheet asked) goes on.
    const signedIn = current();
    if (signedIn && !switchAccount) throw new AccountApiError("failed", 409, "Sign out first.");
    const { status, body } = await call("/auth/v1/verify", { method: "POST", body: JSON.stringify({ type: "email", ...payload }) });
    if (status < 200 || status >= 300) throw errorFrom(status, body, reason);
    const signIn = parseSignIn(body, fallbackEmail);
    if (expectedEmail !== null && signIn.next.email.trim().toLowerCase() !== expectedEmail) {
      // A link for another address than the one this app asked for: someone else's link. Not adopted, and ended.
      await revoke(signIn.session.accessToken);
      throw new AccountApiError("link_other_account", 200, "This link signs in another email address.");
    }
    // Never keep an organizer session in page storage (SEC-APP-1). Not adopted: the device keeps its
    // previous identity. When the check itself fails the sign-in is refused too (fail closed), and the
    // code or link is spent by now, so the attendee is told to ask for a new one (SEC-APP-2).
    const organizer = await organizerSession(signIn.session.accessToken);
    if (organizer !== false) {
      await revoke(signIn.session.accessToken);
      if (organizer === true) throw new AccountApiError("organizer_email", 200, "This address is an organizer address: use another email for the app.");
      throw new AccountApiError("check_failed", 0, "The sign-in could not be finished. Send yourself a new code.");
    }
    // A switch (SEC-APP-5): only now, with a sign-in that will be adopted, is the current account signed
    // out (its bookmarks and shown reminders go, as with every sign-out). A refused link left it alone.
    const before = current();
    if (before && before.userId === signIn.next.userId) {
      // The same account again: just the new session; the old one ends.
      const old = attendee.session;
      const adopted = adopt(signIn);
      if (old) await revoke(old.accessToken);
      return adopted;
    }
    if (before) await signOut();
    return adopt(signIn);
  };

  /** A token the account can still use for a last call (renewed once when it is about to expire). */
  const lastToken = async (session: AttendeeSession): Promise<string> => {
    if (isTokenFresh(session.expiresAt, now)) return session.accessToken;
    try {
      const refresh = refreshTokenRequest(session.refreshToken);
      const { status, body } = await call(refresh.path, refresh.init);
      return (status === 200 ? parseTokenAnswer(body, now)?.accessToken : null) ?? session.accessToken;
    } catch {
      return session.accessToken;
    }
  };

  /**
   * Move this device's push subscription off the signed-out account (SEC-APP-6): register it to the
   * new anonymous attendee, or delete it with the account's token. Returns the token for the logout.
   */
  const releasePush = async (accountSession: AttendeeSession): Promise<string> => {
    const subscription = await pushSubscription().catch(() => null);
    if (!subscription) return accountSession.accessToken;
    try {
      const as = await attendee.registerPushSubscription(subscription, typeof navigator === "undefined" ? undefined : navigator.userAgent);
      if (as !== accountSession.userId) return accountSession.accessToken;
    } catch {
      /* no anonymous attendee now (sign-ups refused, offline): remove it from the account instead */
    }
    const token = await lastToken(accountSession);
    await call("/rest/v1/push_subscriptions?endpoint=eq." + encodeURIComponent(subscription.endpoint), {
      method: "DELETE",
      headers: { Authorization: "Bearer " + token, Prefer: "return=minimal" },
    }).catch(() => undefined);
    return token;
  };

  /**
   * Sign THIS device out (see the public `signOut`): bookmarks and shown reminders removed first,
   * then the push subscription leaves the account and the session ends on the project.
   */
  const signOut = async (): Promise<void> => {
    const session = attendee.session;
    const accountSession = session && !isAnonymousSession(session) ? session : null;
    clearDeviceBookmarks(storage);
    removeStorageItem(remindersShownKey(backend), storage);
    setAccount(null);
    attendee.replaceSession(null);
    if (!accountSession) return;
    const token = await releasePush(accountSession);
    await revoke(token);
  };

  // SEC-APP-1: an address may become an organizer's AFTER it signed in here (an admin adds it to
  // `app_organizers`). Its session then is an organizer session in page storage, so the stored account
  // is asked again on every page load and after every token refresh this tab makes. An organizer
  // answer signs the device out as `signOut` does (it goes on as a new anonymous attendee) and leaves
  // a notice for the sheet (`takeOrganizerNotice`); an answer that cannot tell (offline, an error)
  // keeps the session and asks again later, never a sign-out on a blip.
  let checkingToken: string | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryDelay = ORGANIZER_RECHECK_RETRY_MS;
  let organizerNotice = false;
  // Fire and forget: every failure inside is already handled (a retry, or a sign-out that swallows its own).
  const recheckSoon = () => {
    recheckOrganizer().catch(() => undefined);
  };
  const scheduleRecheck = () => {
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      recheckSoon();
    }, retryDelay);
    retryDelay = Math.min(retryDelay * 2, ORGANIZER_RECHECK_RETRY_MAX_MS);
  };
  const recheckOrganizer = async (): Promise<void> => {
    const signedIn = current();
    let session = attendee.session;
    if (!signedIn || !session) return;
    if (!isTokenFresh(session.expiresAt, now)) {
      // The stored token has expired: renewing it reaches the renewal listener below, which checks.
      try {
        session = await attendee.ensureSession();
      } catch {
        scheduleRecheck();
        return;
      }
      if (current()?.userId !== signedIn.userId) return;
    }
    if (checkingToken === session.accessToken) return;
    checkingToken = session.accessToken;
    let organizer: Awaited<ReturnType<typeof organizerSession>>;
    try {
      organizer = await organizerSession(session.accessToken);
    } finally {
      checkingToken = null;
    }
    // Signed out, or another account, while it ran: nothing left to do for this one.
    if (current()?.userId !== signedIn.userId) return;
    if (organizer === false) {
      retryDelay = ORGANIZER_RECHECK_RETRY_MS;
      return;
    }
    if (organizer !== true) {
      scheduleRecheck();
      return;
    }
    if (retryTimer !== null) clearTimeout(retryTimer);
    retryTimer = null;
    organizerNotice = true;
    await signOut();
  };
  attendee.onSessionRenewed((renewed) => {
    if (account?.userId === renewed.userId && !isAnonymousSession(renewed)) recheckSoon();
  });
  // Once per page load, after the constructor returned (listeners can subscribe first).
  if (current()) queueMicrotask(recheckSoon);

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

    /** The sign-in this app asked a code for in the last hour, or null (a link it did not ask for). */
    pendingSignIn(): PendingSignIn | null {
      return pending();
    },

    /** Step 1: email a code and a link to `email` (creates the account the first time). */
    async requestCode(email: string): Promise<void> {
      const address = email.trim().toLowerCase();
      if (!EMAIL_RE.test(address)) throw new AccountApiError("bad_email", 400, "Enter a valid email address.");
      const redirectTo = deps.redirectTo ?? (typeof window === "undefined" ? "" : window.location.origin + "/");
      const query = redirectTo ? "?redirect_to=" + encodeURIComponent(redirectTo) : "";
      const { status, body } = await call("/auth/v1/otp" + query, { method: "POST", body: JSON.stringify({ email: address, create_user: true }) });
      if (status < 200 || status >= 300) throw errorFrom(status, body, "failed");
      // This device asked: the link may be accepted for this address (SEC-APP-1).
      writeStorageString(pendingKey, JSON.stringify({ email: address, at: now() } satisfies PendingSignIn), storage);
    },

    /** Step 2a: the code from the email. */
    async verifyCode(email: string, code: string): Promise<AttendeeAccount> {
      const address = email.trim().toLowerCase();
      const token = code.replace(/\s+/g, "");
      if (!/^\d{6,10}$/.test(token)) throw new AccountApiError("code_wrong", 400, "Enter the code from the email.");
      return verify({ email: address, token }, address, "code_wrong", null);
    },

    /**
     * Step 2b: the link from the email (`readLoginLinkToken`), ONLY after the attendee confirmed it
     * (never on page load). With `expectedEmail` (the pending request's address) a link that signs in
     * another address is refused and its session ended. Refused while an account is signed in, unless
     * `switchAccount` (the attendee confirmed the switch): then the link is verified FIRST, and only a
     * sign-in that is adopted signs the current account out (SEC-APP-5); an expired, other-address,
     * organizer or unchecked link leaves the device signed in, with its bookmarks.
     */
    async verifyLink(tokenHash: string, options: { expectedEmail?: string | null; switchAccount?: boolean } = {}): Promise<AttendeeAccount> {
      if (!TOKEN_HASH_RE.test(tokenHash)) throw new AccountApiError("link_expired", 400, "This sign-in link is not valid.");
      return verify({ token_hash: tokenHash }, "", "link_expired", options.expectedEmail?.trim().toLowerCase() ?? null, options.switchAccount === true);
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
     * Sign THIS device out: its bookmarks and the reminders it showed are removed (a shared phone must
     * not keep the schedule), at once and before anything else, so a sync still in flight finds the
     * identity gone (it is pinned to it) and writes nothing back. The push subscription then leaves the
     * account (see `releasePush`) and the session ends on the project. The next call is a new anonymous
     * attendee, so the device still gets announcements.
     */
    signOut(): Promise<void> {
      return signOut();
    },

    /**
     * Whether this device was signed out because its account's address became an organizer's
     * (SEC-APP-1), once: the next call answers false. The sheet shows `organizer_signed_out`.
     */
    takeOrganizerNotice(): boolean {
      const shown = organizerNotice;
      organizerNotice = false;
      return shown;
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
