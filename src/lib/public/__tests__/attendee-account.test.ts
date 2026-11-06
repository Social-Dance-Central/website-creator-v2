import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attendeeSessionKey, createAttendeeApi, isAnonymousSession, sharedAttendeeApi } from "../attendee-api";
import {
  AccountApiError,
  attendeeAccountKey,
  createAccountApi,
  ORGANIZER_RECHECK_RETRY_MS,
  normalizeDisplayName,
  PENDING_SIGN_IN_MAX_AGE_MS,
  pendingSignInKey,
  readLoginLinkToken,
  sharedAccountApi,
  takeLoginLinkToken,
} from "../attendee-account";
import { BOOKMARKS_REPLACED_EVENT } from "../bookmark-sync";
import { LOGIN_LINK_HANDOFF } from "../login-link-handoff";
import { remindersShownKey } from "../in-app-reminders";

const backend = { url: "https://abcdefghijklmnopqrst.supabase.co", anonKey: "sb_publishable_anon" };
const href = (input: string | URL | Request): string => (typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url);

/** A GoTrue-shaped access token: only the payload matters here. */
function jwt(payload: Record<string, unknown>): string {
  const part = btoa(JSON.stringify(payload)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `h.${part}.s`;
}
const ANON = jwt({ sub: "anon-1", is_anonymous: true });
const ACCOUNT = jwt({ sub: "acc-1", is_anonymous: false });

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}

function memoryStorage() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); }, removeItem: (k: string) => { map.delete(k); }, map };
}

interface Call { url: string; init?: RequestInit }

/** A festival project: anonymous sign-up, code/link verify, user update, logout, subscription count. */
function project(overrides: Partial<Record<"otp" | "verify" | "user" | "signup" | "register" | "organizer" | "token", () => Response>> = {}) {
  const calls: Call[] = [];
  const fetchFn = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = href(input);
    calls.push({ url, init });
    if (url.endsWith("/auth/v1/signup")) return overrides.signup?.() ?? json({ access_token: ANON, refresh_token: "ar", expires_in: 3600, user: { id: "anon-1" } });
    if (url.includes("/rest/v1/rpc/register_push_subscription")) return overrides.register?.() ?? new Response(null, { status: 204 });
    if (url.includes("/auth/v1/otp")) return overrides.otp?.() ?? json({});
    if (url.endsWith("/auth/v1/verify")) {
      return overrides.verify?.() ?? json({ access_token: ACCOUNT, refresh_token: "cr", expires_in: 3600, user: { id: "acc-1", email: "dancer@fest.test", user_metadata: {} } });
    }
    if (url.endsWith("/auth/v1/user")) return overrides.user?.() ?? json({ id: "acc-1" });
    if (url.endsWith("/rest/v1/rpc/is_app_organizer")) return overrides.organizer?.() ?? json(false);
    if (url.includes("/auth/v1/logout")) return new Response(null, { status: 204 });
    if (url.includes("/auth/v1/token") && overrides.token) return overrides.token();
    if (url.includes("/rest/v1/push_subscriptions")) return json([{ id: "x" }], 206, { "content-range": "0-0/3" });
    return json({ message: "nope" }, 404);
  }) as unknown as typeof fetch;
  return { calls, fetchFn };
}

function setup(overrides?: Parameters<typeof project>[0], accountDeps: Partial<Parameters<typeof createAccountApi>[2]> = {}) {
  const { calls, fetchFn } = project(overrides);
  const storage = memoryStorage();
  const attendee = createAttendeeApi(backend, { fetch: fetchFn, storage, now: () => 1_000_000 });
  const account = createAccountApi(backend, attendee, { fetch: fetchFn, now: () => 1_000_000, redirectTo: "https://app.fest.test/", ...accountDeps });
  const path = (c: Call) => c.url.replace(backend.url, "");
  return { calls, fetchFn, storage, attendee, account, path };
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  localStorage.clear();
});

describe("attendee accounts", () => {
  it("emails a code and a link back to the app (the first sign-in creates the account)", async () => {
    const { calls, account, path } = setup();
    await account.requestCode("  Dancer@Fest.TEST ");
    expect(path(calls[0]!)).toBe("/auth/v1/otp?redirect_to=" + encodeURIComponent("https://app.fest.test/"));
    expect(JSON.parse(calls[0]!.init?.body as string)).toEqual({ email: "dancer@fest.test", create_user: true });
  });

  it("refuses a malformed email before calling, and reports the email rate limit", async () => {
    const { fetchFn, account } = setup({ otp: () => json({ error_code: "over_email_send_rate_limit" }, 429) });
    await expect(account.requestCode("not-an-email")).rejects.toMatchObject({ reason: "bad_email" });
    expect(fetchFn).not.toHaveBeenCalled();
    await expect(account.requestCode("dancer@fest.test")).rejects.toMatchObject({ reason: "rate_limited" });
  });

  it("signs in with the code: the attendee client now acts as the account and listeners hear it", async () => {
    const { calls, attendee, account, path } = setup();
    const changes = vi.fn();
    account.onChange(changes);
    const identities = vi.fn();
    attendee.onSessionChange(identities);
    const result = await account.verifyCode("dancer@fest.test", "123 456");
    expect(path(calls[0]!)).toBe("/auth/v1/verify");
    expect(JSON.parse(calls[0]!.init?.body as string)).toEqual({ type: "email", email: "dancer@fest.test", token: "123456" });
    expect(result).toEqual({ userId: "acc-1", email: "dancer@fest.test", displayName: "" });
    expect(account.account).toEqual(result);
    expect(attendee.session).toMatchObject({ userId: "acc-1", accessToken: ACCOUNT });
    expect(identities).toHaveBeenCalledWith(expect.objectContaining({ userId: "acc-1" }), null);
    expect(changes).toHaveBeenCalled();
    expect(localStorage.getItem(attendeeAccountKey(backend))).toContain('"userId":"acc-1"');
  });

  it("refuses a wrong code and a malformed one", async () => {
    const { fetchFn, account } = setup({ verify: () => json({ error_code: "otp_expired", msg: "Token has expired or is invalid" }, 403) });
    await expect(account.verifyCode("dancer@fest.test", "12")).rejects.toMatchObject({ reason: "code_wrong" });
    expect(fetchFn).not.toHaveBeenCalled();
    await expect(account.verifyCode("dancer@fest.test", "123456")).rejects.toBeInstanceOf(AccountApiError);
    await expect(account.verifyCode("dancer@fest.test", "123456")).rejects.toMatchObject({ reason: "code_wrong" });
    expect(account.account).toBeNull();
  });

  it("signs in with the link's token hash, and an expired link says so", async () => {
    const ok = setup();
    await ok.account.verifyLink("a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6");
    expect(JSON.parse(ok.calls[0]!.init?.body as string)).toEqual({ type: "email", token_hash: "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6" });
    expect(ok.account.account?.userId).toBe("acc-1");
    const expired = setup({ verify: () => json({ error_code: "otp_expired" }, 403) });
    await expect(expired.account.verifyLink("a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6")).rejects.toMatchObject({ reason: "link_expired" });
    await expect(expired.account.verifyLink("bad")).rejects.toMatchObject({ reason: "link_expired" });
  });

  it("keeps an existing display name and saves a new one in the user's metadata", async () => {
    const named = setup({ verify: () => json({ access_token: ACCOUNT, refresh_token: "cr", expires_in: 3600, user: { id: "acc-1", email: "d@f.test", user_metadata: { display_name: "  Ana   Lopez " } } }) });
    expect((await named.account.verifyCode("d@f.test", "123456")).displayName).toBe("Ana Lopez");

    const { calls, account, path } = setup();
    await expect(account.setDisplayName("Ana")).rejects.toMatchObject({ status: 401 });
    await account.verifyCode("dancer@fest.test", "123456");
    await expect(account.setDisplayName("   ")).rejects.toMatchObject({ reason: "bad_name" });
    const saved = await account.setDisplayName(" Ana\u0007 ");
    expect(saved.displayName).toBe("Ana");
    const put = calls.find((c) => path(c) === "/auth/v1/user");
    expect(put?.init?.method).toBe("PUT");
    expect((put?.init?.headers as Record<string, string>).Authorization).toBe("Bearer " + ACCOUNT);
    expect(JSON.parse(put?.init?.body as string)).toEqual({ data: { display_name: "Ana" } });
    expect(account.account?.displayName).toBe("Ana");
  });

  it("counts the account's devices from the subscription count (null when signed out)", async () => {
    const { calls, account } = setup();
    await expect(account.countDevices()).resolves.toBeNull();
    await account.verifyCode("dancer@fest.test", "123456");
    await expect(account.countDevices()).resolves.toBe(3);
    const count = calls.at(-1);
    expect((count?.init?.headers as Record<string, string>).Prefer).toBe("count=exact");
  });

  it("signs this device out only: forgets the session and the device's bookmarks, keeps the device an anonymous attendee", async () => {
    const { calls, attendee, account, path } = setup();
    await account.verifyCode("dancer@fest.test", "123456");
    localStorage.setItem("schedule-bookmarks:sec", JSON.stringify(["s1"]));
    localStorage.setItem("sdc-bookmarks-synced:acc-1", JSON.stringify(["sec/s1"]));
    localStorage.setItem("unrelated", "kept");
    const replaced = vi.fn();
    window.addEventListener(BOOKMARKS_REPLACED_EVENT, replaced);
    await account.signOut();
    window.removeEventListener(BOOKMARKS_REPLACED_EVENT, replaced);
    expect(account.account).toBeNull();
    expect(attendee.session).toBeNull();
    expect(localStorage.getItem("schedule-bookmarks:sec")).toBeNull();
    expect(localStorage.getItem("sdc-bookmarks-synced:acc-1")).toBeNull();
    expect(localStorage.getItem("unrelated")).toBe("kept");
    expect(localStorage.getItem(attendeeAccountKey(backend))).toBeNull();
    expect(replaced).toHaveBeenCalled();
    const logout = calls.find((c) => path(c).startsWith("/auth/v1/logout"));
    expect(path(logout!)).toBe("/auth/v1/logout?scope=local");
    expect((logout?.init?.headers as Record<string, string>).Authorization).toBe("Bearer " + ACCOUNT);
    // The next call is a new anonymous attendee.
    await attendee.ensureSession();
    expect(attendee.session?.userId).toBe("anon-1");
  });

  it("forgets the account when the attendee client moves to another identity (refresh refused)", async () => {
    const { attendee, account } = setup();
    await account.verifyCode("dancer@fest.test", "123456");
    attendee.replaceSession({ accessToken: ANON, refreshToken: "x", expiresAt: 9_999_999_999, userId: "anon-2" });
    expect(account.account).toBeNull();
    expect(localStorage.getItem(attendeeAccountKey(backend))).toBeNull();
  });

  it("restores the account on the next page load while its session is stored", async () => {
    const first = setup();
    await first.account.verifyCode("dancer@fest.test", "123456");
    const again = createAccountApi(backend, createAttendeeApi(backend, { fetch: first.fetchFn, storage: first.storage }), { fetch: first.fetchFn });
    expect(again.account?.email).toBe("dancer@fest.test");
    // An anonymous session under the same id is never an account.
    first.storage.setItem(attendeeSessionKey(backend), JSON.stringify({ accessToken: ANON, refreshToken: "r", expiresAt: 1, userId: "acc-1" }));
    const anon = createAccountApi(backend, createAttendeeApi(backend, { fetch: first.fetchFn, storage: first.storage }), { fetch: first.fetchFn });
    expect(anon.account).toBeNull();
  });

  describe("sign-in links (SEC-APP-1)", () => {
    const TOKEN = "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6";

    it("remembers the sign-in this app asked for, for an hour", async () => {
      let clock = 1_000_000;
      const { fetchFn } = project();
      const attendee = createAttendeeApi(backend, { fetch: fetchFn, storage: memoryStorage(), now: () => clock });
      const account = createAccountApi(backend, attendee, { fetch: fetchFn, now: () => clock, redirectTo: "https://app.fest.test/" });
      expect(account.pendingSignIn()).toBeNull();
      await account.requestCode(" Dancer@Fest.test ");
      expect(account.pendingSignIn()).toEqual({ email: "dancer@fest.test", at: 1_000_000 });
      expect(localStorage.getItem(pendingSignInKey(backend))).toContain("dancer@fest.test");
      clock += PENDING_SIGN_IN_MAX_AGE_MS + 1;
      expect(account.pendingSignIn()).toBeNull();
    });

    it("does not remember a request the project refused", async () => {
      const { account } = setup({ otp: () => json({ error_code: "over_email_send_rate_limit" }, 429) });
      await expect(account.requestCode("dancer@fest.test")).rejects.toMatchObject({ reason: "rate_limited" });
      expect(account.pendingSignIn()).toBeNull();
    });

    it("signs in with the link this app asked for, and forgets the request", async () => {
      const { account } = setup();
      await account.requestCode("dancer@fest.test");
      await account.verifyLink(TOKEN, { expectedEmail: "Dancer@fest.test" });
      expect(account.account?.email).toBe("dancer@fest.test");
      expect(account.pendingSignIn()).toBeNull();
    });

    it("refuses — and ends — a link that signs in another address than the one asked for (someone else's link)", async () => {
      const ATTACKER = jwt({ sub: "acc-x", is_anonymous: false });
      const { calls, account, attendee, path } = setup({
        verify: () => json({ access_token: ATTACKER, refresh_token: "xr", expires_in: 3600, user: { id: "acc-x", email: "attacker@evil.test" } }),
      });
      await attendee.ensureSession();
      await account.requestCode("dancer@fest.test");
      await expect(account.verifyLink(TOKEN, { expectedEmail: "dancer@fest.test" })).rejects.toMatchObject({ reason: "link_other_account" });
      expect(account.account).toBeNull();
      // The device stays the anonymous attendee it was: nothing merges into the attacker's account.
      expect(attendee.session?.userId).toBe("anon-1");
      const logout = calls.find((c) => path(c).startsWith("/auth/v1/logout"));
      expect((logout?.init?.headers as Record<string, string>).Authorization).toBe("Bearer " + ATTACKER);
    });

    it("never switches from a signed-in account silently: it refuses before spending the token", async () => {
      const { calls, account, path } = setup();
      await account.verifyCode("dancer@fest.test", "123456");
      const before = calls.length;
      await expect(account.verifyLink(TOKEN)).rejects.toMatchObject({ reason: "failed", status: 409 });
      expect(calls.slice(before).filter((c) => path(c) === "/auth/v1/verify")).toHaveLength(0);
      expect(account.account?.userId).toBe("acc-1");
    });

    // SEC-APP-5: a confirmed switch verifies the link FIRST; only a sign-in that is adopted signs the
    // current account out, so a refused link leaves the device signed in with its schedule.
    describe("a confirmed switch to another account (SEC-APP-5)", () => {
      const OTHER = jwt({ sub: "acc-2", is_anonymous: false });
      const signedInHere = async (verify: () => Response, organizer?: () => Response) => {
        let first = true;
        const ctx = setup({
          verify: () => (first
            ? json({ access_token: ACCOUNT, refresh_token: "cr", expires_in: 3600, user: { id: "acc-1", email: "dancer@fest.test", user_metadata: {} } })
            : verify()),
          ...(organizer ? { organizer: () => (first ? json(false) : organizer()) } : {}),
        });
        await ctx.account.verifyCode("dancer@fest.test", "123456");
        first = false;
        localStorage.setItem("schedule-bookmarks:sec", JSON.stringify(["s1"]));
        return ctx;
      };
      const logouts = (ctx: ReturnType<typeof setup>, from: number) =>
        ctx.calls.slice(from).filter((c) => ctx.path(c).startsWith("/auth/v1/logout")).map((c) => (c.init?.headers as Record<string, string>).Authorization);

      it("verifies first, then signs the current account out and adopts the new one", async () => {
        const ctx = await signedInHere(() => json({ access_token: OTHER, refresh_token: "r2", expires_in: 3600, user: { id: "acc-2", email: "other@fest.test" } }));
        const before = ctx.calls.length;
        const result = await ctx.account.verifyLink(TOKEN, { expectedEmail: null, switchAccount: true });
        expect(result.userId).toBe("acc-2");
        expect(ctx.account.account?.email).toBe("other@fest.test");
        expect(ctx.attendee.session?.accessToken).toBe(OTHER);
        expect(localStorage.getItem("schedule-bookmarks:sec")).toBeNull();
        const order = ctx.calls.slice(before).map((c) => ctx.path(c).split("?")[0]);
        expect(order.indexOf("/auth/v1/verify")).toBeLessThan(order.indexOf("/auth/v1/logout"));
        expect(logouts(ctx, before)).toEqual(["Bearer " + ACCOUNT]);
      });

      it.each([
        ["an expired link", { verify: () => json({ error_code: "otp_expired" }, 403) }, "link_expired"],
        ["an organizer's link", { verify: () => json({ access_token: OTHER, refresh_token: "r2", expires_in: 3600, user: { id: "acc-2", email: "org@fest.test" } }), organizer: () => json(true) }, "organizer_email"],
        ["a link the check could not clear", { verify: () => json({ access_token: OTHER, refresh_token: "r2", expires_in: 3600, user: { id: "acc-2", email: "x@fest.test" } }), organizer: () => json(null) }, "check_failed"],
      ] as const)("%s leaves the device signed in, with its bookmarks", async (_name, over, reason) => {
        const ctx = await signedInHere(over.verify, "organizer" in over ? over.organizer : undefined);
        const before = ctx.calls.length;
        await expect(ctx.account.verifyLink(TOKEN, { switchAccount: true })).rejects.toMatchObject({ reason });
        expect(ctx.account.account?.userId).toBe("acc-1");
        expect(ctx.attendee.session?.accessToken).toBe(ACCOUNT);
        expect(localStorage.getItem("schedule-bookmarks:sec")).toBe(JSON.stringify(["s1"]));
        // Only the refused session (if any) ended, never the signed-in account's.
        expect(logouts(ctx, before)).not.toContain("Bearer " + ACCOUNT);
      });

      it("a link for the same account just takes its new session, keeping the device's bookmarks", async () => {
        const RENEWED = jwt({ sub: "acc-1", is_anonymous: false, n: 2 });
        const ctx = await signedInHere(() => json({ access_token: RENEWED, refresh_token: "cr2", expires_in: 3600, user: { id: "acc-1", email: "dancer@fest.test" } }));
        const before = ctx.calls.length;
        await ctx.account.verifyLink(TOKEN, { switchAccount: true });
        expect(ctx.account.account?.userId).toBe("acc-1");
        expect(ctx.attendee.session?.accessToken).toBe(RENEWED);
        expect(localStorage.getItem("schedule-bookmarks:sec")).toBe(JSON.stringify(["s1"]));
        expect(logouts(ctx, before)).toEqual(["Bearer " + ACCOUNT]);
      });
    });
  });

  // SEC-APP-1 (round 6): an address can become an organizer's after it signed in here; the stored
  // account is asked again on load and after each refresh, and an organizer is signed out.
  describe("an account whose address becomes an organizer's later (SEC-APP-1, round 6)", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    /** An account signed in while not an organizer; `organizer` then drives the project's answer. */
    async function signedIn(tokenAnswer?: () => Response, expiresIn = 3600) {
      const state: { organizer: () => Response } = { organizer: () => json(false) };
      const ctx = setup({
        organizer: () => state.organizer(),
        verify: () => json({ access_token: ACCOUNT, refresh_token: "cr", expires_in: expiresIn, user: { id: "acc-1", email: "dancer@fest.test", user_metadata: {} } }),
        ...(tokenAnswer ? { token: tokenAnswer } : {}),
      });
      await ctx.account.verifyCode("dancer@fest.test", "123456");
      localStorage.setItem("schedule-bookmarks:sec", JSON.stringify(["s1"]));
      /** The next page load: new clients over the same storage. */
      const reload = () => {
        const attendee = createAttendeeApi(backend, { fetch: ctx.fetchFn, storage: ctx.storage, now: () => 1_000_000 });
        const account = createAccountApi(backend, attendee, { fetch: ctx.fetchFn, now: () => 1_000_000 });
        return { attendee, account };
      };
      const checks = () => ctx.calls.filter((c) => ctx.path(c) === "/rest/v1/rpc/is_app_organizer").length;
      return { ...ctx, state, reload, checks };
    }

    it("signs the device out on the next page load once the address is an organizer's", async () => {
      const ctx = await signedIn();
      ctx.state.organizer = () => json(true);
      const before = ctx.calls.length;
      const { attendee, account } = ctx.reload();
      const changes = vi.fn();
      account.onChange(changes);
      expect(account.account?.userId).toBe("acc-1");
      await vi.waitFor(() => { expect(account.account).toBeNull(); });
      await vi.waitFor(() => { expect(ctx.calls.slice(before).some((c) => ctx.path(c).startsWith("/auth/v1/logout"))).toBe(true); });
      const check = ctx.calls.slice(before).find((c) => ctx.path(c) === "/rest/v1/rpc/is_app_organizer");
      expect((check?.init?.headers as Record<string, string>).Authorization).toBe("Bearer " + ACCOUNT);
      const logout = ctx.calls.slice(before).find((c) => ctx.path(c).startsWith("/auth/v1/logout"));
      expect(ctx.path(logout!)).toBe("/auth/v1/logout?scope=local");
      expect((logout?.init?.headers as Record<string, string>).Authorization).toBe("Bearer " + ACCOUNT);
      // Signed out as `signOut` does: no organizer token left in storage, the schedule removed, and
      // the device goes on as a new anonymous attendee.
      expect(ctx.storage.getItem(attendeeSessionKey(backend)) ?? "").not.toContain(ACCOUNT);
      expect(localStorage.getItem(attendeeAccountKey(backend))).toBeNull();
      expect(localStorage.getItem("schedule-bookmarks:sec")).toBeNull();
      expect(changes).toHaveBeenCalled();
      await attendee.ensureSession();
      expect(isAnonymousSession(attendee.session)).toBe(true);
      // The sheet's notice, once.
      expect(account.takeOrganizerNotice()).toBe(true);
      expect(account.takeOrganizerNotice()).toBe(false);
    });

    it("keeps an attendee's account signed in on load (the check answers false), and never asks for an anonymous device", async () => {
      const ctx = await signedIn();
      const { account } = ctx.reload();
      const before = ctx.checks();
      await vi.waitFor(() => { expect(ctx.checks()).toBe(before + 1); });
      await new Promise((r) => setTimeout(r, 10));
      expect(account.account?.userId).toBe("acc-1");
      expect(account.takeOrganizerNotice()).toBe(false);

      const anon = setup();
      await anon.attendee.ensureSession();
      createAccountApi(backend, anon.attendee, { fetch: anon.fetchFn, now: () => 1_000_000 });
      await new Promise((r) => setTimeout(r, 10));
      expect(anon.calls.some((c) => anon.path(c) === "/rest/v1/rpc/is_app_organizer")).toBe(false);
    });

    it("asks again after every token refresh this tab makes, and signs an organizer out", async () => {
      const RENEWED = jwt({ sub: "acc-1", is_anonymous: false, n: 2 });
      // Signed in with a token about to expire: the next call refreshes it first.
      const ctx = await signedIn(() => json({ access_token: RENEWED, refresh_token: "cr2", expires_in: 3600, user: { id: "acc-1" } }), 30);
      ctx.state.organizer = () => json(true);
      const before = ctx.calls.length;
      await ctx.attendee.ensureSession();
      await vi.waitFor(() => { expect(ctx.account.account).toBeNull(); });
      const after = ctx.calls.slice(before).map((c) => ctx.path(c).split("?")[0]);
      expect(after.indexOf("/auth/v1/token")).toBeLessThan(after.indexOf("/rest/v1/rpc/is_app_organizer"));
      const check = ctx.calls.slice(before).find((c) => ctx.path(c) === "/rest/v1/rpc/is_app_organizer");
      expect((check?.init?.headers as Record<string, string>).Authorization).toBe("Bearer " + RENEWED);
      expect(ctx.account.takeOrganizerNotice()).toBe(true);
    });

    it("keeps the session when the check cannot be made (offline, an error), and asks again later", async () => {
      const ctx = await signedIn();
      vi.useFakeTimers();
      let answers = 0;
      ctx.state.organizer = () => {
        answers += 1;
        if (answers === 1) throw new TypeError("Failed to fetch");
        if (answers === 2) return json({ message: "boom" }, 500);
        return json(true);
      };
      const { account } = ctx.reload();
      await vi.advanceTimersByTimeAsync(0);
      expect(answers).toBe(1);
      expect(account.account?.userId).toBe("acc-1");
      await vi.advanceTimersByTimeAsync(ORGANIZER_RECHECK_RETRY_MS);
      expect(answers).toBe(2);
      expect(account.account?.userId).toBe("acc-1");
      // The wait doubles after each failure.
      await vi.advanceTimersByTimeAsync(ORGANIZER_RECHECK_RETRY_MS);
      expect(answers).toBe(2);
      await vi.advanceTimersByTimeAsync(ORGANIZER_RECHECK_RETRY_MS);
      expect(answers).toBe(3);
      await vi.advanceTimersByTimeAsync(0);
      expect(account.account).toBeNull();
    });
  });

  describe("an organizer's address is never signed in on the app origin (SEC-APP-1, round 5)", () => {
    const TOKEN = "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6";
    const ORGANIZER = jwt({ sub: "org-1", is_anonymous: false });
    const organizerVerify = () => json({ access_token: ORGANIZER, refresh_token: "or", expires_in: 3600, user: { id: "org-1", email: "org@fest.test" } });
    const auth = (c: Call | undefined) => (c?.init?.headers as Record<string, string> | undefined)?.Authorization;

    /** The device's anonymous identity before the attempt, and what must still hold after it. */
    async function expectRefused(over: Parameters<typeof project>[0], attempt: (account: ReturnType<typeof setup>["account"]) => Promise<unknown>, reason: string) {
      const { calls, account, attendee, storage, path } = setup({ verify: organizerVerify, ...over });
      await attendee.ensureSession();
      const changes = vi.fn();
      account.onChange(changes);
      await expect(attempt(account)).rejects.toMatchObject({ reason });
      // Asked with the NEW session's token, then that session ended (logout, this session only).
      const check = calls.find((c) => path(c) === "/rest/v1/rpc/is_app_organizer");
      expect(check?.init?.method).toBe("POST");
      expect(auth(check)).toBe("Bearer " + ORGANIZER);
      const logout = calls.find((c) => path(c).startsWith("/auth/v1/logout"));
      expect(path(logout!)).toBe("/auth/v1/logout?scope=local");
      expect(auth(logout)).toBe("Bearer " + ORGANIZER);
      // Never adopted: the device keeps its anonymous identity and stores no organizer token anywhere.
      expect(account.account).toBeNull();
      expect(attendee.session?.userId).toBe("anon-1");
      expect(storage.getItem(attendeeSessionKey(backend))).not.toContain(ORGANIZER);
      expect(storage.getItem(attendeeSessionKey(backend))).not.toContain('"or"');
      expect(localStorage.getItem(attendeeAccountKey(backend))).toBeNull();
      expect(Object.keys(localStorage).map((k) => localStorage.getItem(k)).join("\n")).not.toContain(ORGANIZER);
      expect(changes).not.toHaveBeenCalled();
    }

    it("refuses an organizer's code sign-in with a clear reason, and ends the session", async () => {
      await expectRefused({ organizer: () => json(true) }, (account) => account.verifyCode("org@fest.test", "123456"), "organizer_email");
    });

    it("refuses an organizer's sign-in link too (the organizer's own code email carries it)", async () => {
      await expectRefused({ organizer: () => json(true) }, async (account) => {
        await account.requestCode("org@fest.test");
        return account.verifyLink(TOKEN, { expectedEmail: "org@fest.test" });
      }, "organizer_email");
    });

    it("fails closed when the check cannot answer: offline, an error answer, or not a boolean", async () => {
      // The code (or link) was accepted, so it is spent: the reason asks for a new one (SEC-APP-2).
      await expectRefused({ organizer: () => { throw new TypeError("Failed to fetch"); } }, (account) => account.verifyCode("org@fest.test", "123456"), "check_failed");
      await expectRefused({ organizer: () => json({ message: "boom" }, 500) }, (account) => account.verifyCode("org@fest.test", "123456"), "check_failed");
      await expectRefused({ organizer: () => json(null) }, (account) => account.verifyCode("org@fest.test", "123456"), "check_failed");
      await expectRefused({ organizer: () => json(null) }, (account) => account.verifyLink(TOKEN), "check_failed");
    });

    it("an attendee's address (the check answers false) signs in as before", async () => {
      const { calls, account, path } = setup();
      await account.verifyCode("dancer@fest.test", "123456");
      expect(account.account?.userId).toBe("acc-1");
      expect(auth(calls.find((c) => path(c) === "/rest/v1/rpc/is_app_organizer"))).toBe("Bearer " + ACCOUNT);
      expect(calls.some((c) => path(c).startsWith("/auth/v1/logout"))).toBe(false);
    });
  });

  describe("sign-out moves the push subscription off the account at once (SEC-APP-6)", () => {
    const SUB = { endpoint: "https://fcm.googleapis.com/fcm/send/dev", keys: { p256dh: "p", auth: "a" }, pushPublicKey: "B" + "A".repeat(86) };

    it("re-registers it to the new anonymous attendee, and clears the reminders this phone showed", async () => {
      const { calls, account, attendee, path } = setup(undefined, { pushSubscription: async () => SUB });
      await account.verifyCode("dancer@fest.test", "123456");
      localStorage.setItem(remindersShownKey(backend), JSON.stringify({ "sec/s1": 1 }));
      const before = calls.length;
      await account.signOut();
      const after = calls.slice(before).map((c) => `${c.init?.method ?? "GET"} ${path(c).split("?")[0] ?? ""} ${(c.init?.headers as Record<string, string> | undefined)?.Authorization ?? "-"}`);
      expect(after).toEqual([
        "POST /auth/v1/signup -",
        `POST /rest/v1/rpc/register_push_subscription Bearer ${ANON}`,
        `POST /auth/v1/logout Bearer ${ACCOUNT}`,
      ]);
      expect(JSON.parse(calls[before + 1]?.init?.body as string)).toMatchObject({ p_endpoint: SUB.endpoint, p_push_public_key: SUB.pushPublicKey });
      expect(attendee.session?.userId).toBe("anon-1");
      expect(localStorage.getItem(remindersShownKey(backend))).toBeNull();
    });

    it("deletes it with the account's token when no anonymous attendee can be made (venue wifi limit)", async () => {
      const { calls, account, path } = setup({ signup: () => json({ error_code: "over_request_rate_limit" }, 429) }, { pushSubscription: async () => SUB });
      await account.verifyCode("dancer@fest.test", "123456");
      const before = calls.length;
      await account.signOut();
      const after = calls.slice(before).map((c) => `${c.init?.method ?? "GET"} ${path(c)} ${(c.init?.headers as Record<string, string> | undefined)?.Authorization ?? "-"}`);
      expect(after).toEqual([
        "POST /auth/v1/signup -",
        `DELETE /rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(SUB.endpoint)} Bearer ${ACCOUNT}`,
        `POST /auth/v1/logout?scope=local Bearer ${ACCOUNT}`,
      ]);
      expect(account.account).toBeNull();
    });

    it("does nothing with push when the device has no subscription", async () => {
      const { calls, account, path } = setup(undefined, { pushSubscription: async () => null });
      await account.verifyCode("dancer@fest.test", "123456");
      const before = calls.length;
      await account.signOut();
      expect(calls.slice(before).map((c) => path(c))).toEqual(["/auth/v1/logout?scope=local"]);
    });

    it("by default reads the service worker's subscription, its VAPID key as unpadded base64url (TEST-REGR-3)", async () => {
      // A 65-byte P-256 key whose base64 has '+', '/' and padding: base64url must turn them into '-', '_' and drop the '='.
      const key = new Uint8Array(65).fill(0xfb);
      key[0] = 0x04;
      const expected = Buffer.from(key).toString("base64url");
      expect(expected).toMatch(/^[A-Za-z0-9_-]{87}$/);
      expect(Buffer.from(key).toString("base64")).toMatch(/[+/=]/);
      const worker = (subscription: unknown) => ({ getRegistration: async () => ({ pushManager: { getSubscription: async () => subscription } }) });
      const browserSub = {
        toJSON: () => ({ endpoint: SUB.endpoint, keys: { p256dh: "p", auth: "a" } }),
        options: { applicationServerKey: key.buffer },
      };
      const descriptor = Object.getOwnPropertyDescriptor(navigator, "serviceWorker");
      try {
        Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: worker(browserSub) });
        const { calls, account, path } = setup();
        await account.verifyCode("dancer@fest.test", "123456");
        await account.signOut();
        const register = calls.find((c) => path(c) === "/rest/v1/rpc/register_push_subscription");
        expect(JSON.parse(register?.init?.body as string)).toMatchObject({ p_endpoint: SUB.endpoint, p_p256dh: "p", p_auth: "a", p_push_public_key: expected });

        // No subscription, or one without its keys: nothing to move.
        for (const sub of [null, { toJSON: () => ({ endpoint: SUB.endpoint, keys: {} }), options: {} }]) {
          Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: worker(sub) });
          const other = setup();
          await other.account.verifyCode("dancer@fest.test", "123456");
          await other.account.signOut();
          expect(other.calls.some((c) => other.path(c) === "/rest/v1/rpc/register_push_subscription")).toBe(false);
        }
      } finally {
        if (descriptor) Object.defineProperty(navigator, "serviceWorker", descriptor);
        else Reflect.deleteProperty(navigator, "serviceWorker");
      }
    });

    it("renews an about-to-expire account token for the last calls, and falls back to it when renewal fails (TEST-REGR-3)", async () => {
      const RENEWED = jwt({ sub: "acc-1", is_anonymous: false, n: 2 });
      const expiring = () => json({ access_token: ACCOUNT, refresh_token: "cr", expires_in: 30, user: { id: "acc-1", email: "dancer@fest.test" } });
      const noAnonymous = () => json({ error_code: "over_request_rate_limit" }, 429);
      const renewed = setup(
        { verify: expiring, signup: noAnonymous, token: () => json({ access_token: RENEWED, refresh_token: "cr2", expires_in: 3600, user: { id: "acc-1" } }) },
        { pushSubscription: async () => SUB },
      );
      await renewed.account.verifyCode("dancer@fest.test", "123456");
      const before = renewed.calls.length;
      await renewed.account.signOut();
      const lastCalls = renewed.calls.slice(before).map((c) => `${c.init?.method ?? "GET"} ${renewed.path(c).split("?")[0] ?? ""} ${(c.init?.headers as Record<string, string> | undefined)?.Authorization ?? "-"}`);
      expect(lastCalls).toEqual([
        "POST /auth/v1/signup -",
        "POST /auth/v1/token -",
        `DELETE /rest/v1/push_subscriptions Bearer ${RENEWED}`,
        `POST /auth/v1/logout Bearer ${RENEWED}`,
      ]);
      expect(JSON.parse(renewed.calls[before + 1]?.init?.body as string)).toEqual({ refresh_token: "cr" });

      const refused = setup({ verify: expiring, signup: noAnonymous, token: () => json({ error: "invalid_grant" }, 400) }, { pushSubscription: async () => SUB });
      await refused.account.verifyCode("dancer@fest.test", "123456");
      await refused.account.signOut();
      const logout = refused.calls.find((c) => refused.path(c).startsWith("/auth/v1/logout"));
      expect((logout?.init?.headers as Record<string, string>).Authorization).toBe("Bearer " + ACCOUNT);
    });
  });

  it("adopts the display name another tab saved for the same account, and ignores another user's (TEST-REGR-3)", async () => {
    const events = new EventTarget();
    const { account } = setup(undefined, { storageEvents: events as unknown as Pick<Window, "addEventListener"> });
    await account.verifyCode("dancer@fest.test", "123456");
    const changes = vi.fn();
    account.onChange(changes);
    const key = attendeeAccountKey(backend);
    const fire = (eventKey: string) => events.dispatchEvent(new StorageEvent("storage", { key: eventKey }));

    localStorage.setItem(key, JSON.stringify({ userId: "acc-1", email: "dancer@fest.test", displayName: "Ana" }));
    fire("unrelated");
    expect(account.account?.displayName).toBe("");
    fire(key);
    expect(account.account?.displayName).toBe("Ana");
    expect(changes).toHaveBeenCalledTimes(1);

    // Another account's value (that tab signed someone else in): not this session's, not adopted here.
    localStorage.setItem(key, JSON.stringify({ userId: "acc-2", email: "other@fest.test", displayName: "Eve" }));
    fire(key);
    expect(account.account).toMatchObject({ userId: "acc-1", displayName: "Ana" });
    expect(changes).toHaveBeenCalledTimes(1);
  });

  it("follows another tab's sign-in (the stored account of the session the attendee client adopted)", () => {
    const { attendee, account } = setup();
    const changes = vi.fn();
    account.onChange(changes);
    localStorage.setItem(attendeeAccountKey(backend), JSON.stringify({ userId: "acc-1", email: "dancer@fest.test", displayName: "Ana" }));
    attendee.replaceSession({ accessToken: ACCOUNT, refreshToken: "cr", expiresAt: 9_999_999_999, userId: "acc-1" });
    expect(account.account).toEqual({ userId: "acc-1", email: "dancer@fest.test", displayName: "Ana" });
    expect(changes).toHaveBeenCalled();
  });

  it("shares one client per project on the page", () => {
    expect(sharedAccountApi(backend)).toBe(sharedAccountApi(backend));
    expect(sharedAttendeeApi(backend)).toBe(sharedAttendeeApi({ ...backend }));
  });
});

describe("helpers", () => {
  it("reads the sign-in link's token from the fragment", () => {
    expect(readLoginLinkToken("#sdc-login=a1b2c3d4e5f6a7b8c9d0e1f2")).toBe("a1b2c3d4e5f6a7b8c9d0e1f2");
    expect(readLoginLinkToken("#other=1&sdc-login=pkce_a1b2c3d4e5f6a7b8c9d0")).toBe("pkce_a1b2c3d4e5f6a7b8c9d0");
    expect(readLoginLinkToken("")).toBeNull();
    expect(readLoginLinkToken("#sdc-login=short")).toBeNull();
    expect(readLoginLinkToken("#sdc-login=" + encodeURIComponent("<script>alert(1)</script>xxxxxxxx"))).toBeNull();
  });

  it("takes the sign-in link token ONCE: from the head script's handoff, else from the fragment (SEC-APP-3)", () => {
    const fake = (hash: string, handed?: string) => {
      const replaceState = vi.fn();
      const win = { location: { hash, pathname: "/p", search: "?lang=es" }, history: { state: null, replaceState }, ...(handed === undefined ? {} : { __sdcLoginHash: handed }) };
      return { win: win as unknown as Pick<Window, "location" | "history">, replaceState, slot: win as Record<string, unknown> };
    };
    const handed = fake("", "#sdc-login=a1b2c3d4e5f6a7b8c9d0e1f2");
    expect(takeLoginLinkToken(handed.win)).toBe("a1b2c3d4e5f6a7b8c9d0e1f2");
    expect(handed.slot[LOGIN_LINK_HANDOFF]).toBeUndefined();
    expect(takeLoginLinkToken(handed.win)).toBeNull();
    expect(handed.replaceState).not.toHaveBeenCalled();
    // A handed-over value is validated like the fragment.
    expect(takeLoginLinkToken(fake("", "#sdc-login=short").win)).toBeNull();
    // No head script (dev harness, an older build): read and removed from the address bar here.
    const direct = fake("#sdc-login=a1b2c3d4e5f6a7b8c9d0e1f2");
    expect(takeLoginLinkToken(direct.win)).toBe("a1b2c3d4e5f6a7b8c9d0e1f2");
    expect(direct.replaceState).toHaveBeenCalledWith(null, "", "/p?lang=es");
    const none = fake("#section-2");
    expect(takeLoginLinkToken(none.win)).toBeNull();
    expect(none.replaceState).not.toHaveBeenCalled();
  });

  it("normalizes display names", () => {
    expect(normalizeDisplayName("  Ana \n  María ")).toBe("Ana María");
    expect(normalizeDisplayName("x".repeat(80))).toHaveLength(60);
  });

  it("tells an anonymous session from an account by the token's is_anonymous claim", () => {
    expect(isAnonymousSession({ accessToken: ANON })).toBe(true);
    expect(isAnonymousSession({ accessToken: ACCOUNT })).toBe(false);
    expect(isAnonymousSession({ accessToken: "not-a-jwt" })).toBe(false);
    expect(isAnonymousSession(null)).toBe(false);
  });
});
