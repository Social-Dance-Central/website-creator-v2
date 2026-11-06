/**
 * useOrganizerSession on the published app's /manage (SEC-PUB-2): the organizer's
 * festival tokens never reach page-readable storage, a reload signs out, and sessions
 * an older build stored in localStorage are deleted on load.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useOrganizerSession } from "../use-organizer-session";
import { organizerSessionKey, type OrganizerApi } from "@/lib/public/organizer-api";

const URL_ = "https://abcdefghijklmnopqrst.supabase.co";
const page = { app_mode: true, app_backend_url: URL_, app_backend_anon_key: "sb_publishable_x" };
const KEY = organizerSessionKey(URL_);
const STORED = JSON.stringify({ accessToken: "old-at", refreshToken: "old-rt", expiresAt: 9_999_999_999, email: "org@fest.test" });

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubGlobal("fetch", vi.fn((input: string | URL | Request) => {
    const url = input instanceof Request ? input.url : input.toString();
    if (url.endsWith("/auth/v1/otp")) return Promise.resolve(json({}));
    if (url.endsWith("/auth/v1/verify")) return Promise.resolve(json({ access_token: "at", refresh_token: "rt", expires_in: 3600, user: { email: "org@fest.test" } }));
    if (url.includes("/auth/v1/logout")) return Promise.resolve(json({}));
    return Promise.resolve(json({ message: "unexpected" }, 500));
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("useOrganizerSession (/manage)", () => {
  it("deletes organizer sessions an older build left in localStorage, and never uses them", () => {
    localStorage.setItem(KEY, STORED);
    localStorage.setItem("sdc-organizer-session:other.supabase.co", STORED);
    localStorage.setItem("sdc-attendee-session:abcdefghijklmnopqrst.supabase.co", "{}");
    const { result } = renderHook(() => useOrganizerSession(page));
    expect(result.current.session).toBeNull();
    expect(result.current.api?.session).toBeNull();
    expect(localStorage.getItem(KEY)).toBeNull();
    expect(localStorage.getItem("sdc-organizer-session:other.supabase.co")).toBeNull();
    // Only organizer sessions go.
    expect(localStorage.getItem("sdc-attendee-session:abcdefghijklmnopqrst.supabase.co")).toBe("{}");
  });

  it("keeps the signed-in tokens in memory only: nothing in localStorage or sessionStorage; a reload is signed out", async () => {
    const { result, unmount } = renderHook(() => useOrganizerSession(page));
    await act(async () => {
      await result.current.api?.verifyCode("org@fest.test", "123456");
    });
    expect(result.current.session?.email).toBe("org@fest.test");
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);

    unmount();
    const reloaded = renderHook(() => useOrganizerSession(page));
    expect(reloaded.result.current.session).toBeNull();
    expect(reloaded.result.current.api?.session).toBeNull();
  });

  it("leaves storage alone with an injected client (the editor-origin /dev/manage harness)", () => {
    localStorage.setItem(KEY, STORED);
    const api = { session: null, onSession: () => () => undefined } as unknown as OrganizerApi;
    renderHook(() => useOrganizerSession(page, api));
    expect(localStorage.getItem(KEY)).toBe(STORED);
  });
});
