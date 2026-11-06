/**
 * usePublishScores / teamPoints: what is sent to /api/v1/live-scores, and how success, an HTTP
 * error (with and without a JSON body) and a network failure surface in state and toasts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const { toast, getAuthHeader } = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
  getAuthHeader: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/hooks/editor/use-export", () => ({ getAuthHeader }));

import { teamPoints, usePublishScores } from "../use-publish-scores";
import type { OrganizerApi } from "@/lib/public/organizer-api";

// No valid app backend: the media-CDN path through the editor server.
const CDN_PAGE = { id: "page-1" };
const fetchMock = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  getAuthHeader.mockResolvedValue("Bearer tok");
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("teamPoints", () => {
  it("maps ids to points, counting unset / non-finite points as 0 and skipping id-less teams", () => {
    expect(teamPoints([
      { id: "a", points: 5 },
      { id: "b" },
      { id: "c", points: Number.NaN },
      { id: "d", points: Number.POSITIVE_INFINITY },
      { points: 9 },
    ])).toEqual({ a: 5, b: 0, c: 0, d: 0 });
  });
});

describe("usePublishScores", () => {
  it("posts the points with the auth header and reports success", async () => {
    fetchMock.mockResolvedValue({ ok: true });
    const { result } = renderHook(() => usePublishScores(CDN_PAGE));
    expect(result.current.state).toEqual({ status: "idle" });

    await act(async () => { await result.current.publish([{ id: "a", points: 3 }]); });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/live-scores");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json", Authorization: "Bearer tok" });
    expect(JSON.parse(init.body as string)).toEqual({ pageId: "page-1", points: { a: 3 } });
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(result.current.state.status).toBe("sent");
    expect(toast.success).toHaveBeenCalledWith("Scores published to the app through the media CDN");
  });

  it("without a backend, a server without media storage (503) is an error: there is nowhere else to publish", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503, json: () => Promise.resolve({ error: "Media storage unavailable" }) });
    const { result } = renderHook(() => usePublishScores(CDN_PAGE));
    await act(async () => { await result.current.publish([]); });
    expect(result.current.state).toEqual({ status: "failed", error: "Media storage unavailable" });
  });

  it("surfaces the server's error message", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 403, json: () => Promise.resolve({ error: "Not your page" }) });
    const { result } = renderHook(() => usePublishScores(CDN_PAGE));
    await act(async () => { await result.current.publish([]); });
    expect(result.current.state).toEqual({ status: "failed", error: "Not your page" });
    expect(toast.error).toHaveBeenCalledWith("Could not publish scores: Not your page");
  });

  it("falls back to the HTTP status when the error body is not JSON", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 502, json: () => Promise.reject(new Error("bad json")) });
    const { result } = renderHook(() => usePublishScores(CDN_PAGE));
    await act(async () => { await result.current.publish([]); });
    expect(result.current.state).toEqual({ status: "failed", error: "HTTP 502" });
  });

  it("reports a network failure, including a non-Error rejection", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => usePublishScores(CDN_PAGE));
    await act(async () => { await result.current.publish([]); });
    expect(result.current.state).toEqual({ status: "failed", error: "offline" });

    fetchMock.mockRejectedValueOnce("weird");
    await act(async () => { await result.current.publish([]); });
    expect(result.current.state).toEqual({ status: "failed", error: "weird" });
  });

  it("fails without calling the API when the auth header cannot be resolved", async () => {
    getAuthHeader.mockRejectedValue(new Error("Not signed in"));
    const { result } = renderHook(() => usePublishScores(CDN_PAGE));
    await act(async () => { await result.current.publish([]); });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({ status: "failed", error: "Not signed in" });
  });

  it("is in the sending state while the request is in flight", async () => {
    let finish: (v: { ok: boolean }) => void = () => undefined;
    fetchMock.mockReturnValue(new Promise((r) => { finish = r; }));
    const { result } = renderHook(() => usePublishScores(CDN_PAGE));
    let pending: Promise<void> = Promise.resolve();
    act(() => { pending = result.current.publish([]); });
    expect(result.current.state.status).toBe("sending");
    await act(async () => { finish({ ok: true }); await pending; });
    expect(result.current.state.status).toBe("sent");
  });
});

describe("usePublishScores with a valid festival app backend", () => {
  const BACKEND_PAGE = {
    id: "page-1",
    app_backend_url: "https://abcdefghijklmnopqrst.supabase.co",
    app_backend_anon_key: "sb_publishable_anon",
  };
  const session = { accessToken: "org", refreshToken: "r", expiresAt: 9e9, email: "org@fest.test" };
  function organizer(signedIn: boolean) {
    return {
      session: signedIn ? session : null,
      onSession: () => () => undefined,
      publishLiveScores: vi.fn(async () => ({ updatedAt: "2026-11-05T20:00:00.000Z" })),
    } as unknown as OrganizerApi & { publishLiveScores: ReturnType<typeof vi.fn> };
  }

  it("writes the points into the festival project with the organizer session AND the media-CDN copy, so an app built before the backend keeps updating (SEC-PUB-3)", async () => {
    fetchMock.mockResolvedValue({ ok: true });
    const api = organizer(true);
    const { result } = renderHook(() => usePublishScores(BACKEND_PAGE, api));
    expect(result.current.destination).toBe("backend");
    expect(result.current.needsSignIn).toBe(false);
    await act(async () => { await result.current.publish([{ id: "a", points: 3 }, { id: "b" }]); });
    expect(api.publishLiveScores).toHaveBeenCalledWith({ a: 3, b: 0 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/v1/live-scores");
    // The editor's own session, never the organizer's festival token.
    expect(init.headers).toEqual({ "Content-Type": "application/json", Authorization: "Bearer tok" });
    expect(JSON.parse(init.body as string)).toEqual({ pageId: "page-1", points: { a: 3, b: 0 } });
    expect(result.current.state.status).toBe("sent");
    expect(toast.success).toHaveBeenCalledWith("Scores published to the festival project and the media CDN");
  });

  it("an editor server without media storage (503) is not an error: the festival project alone was the destination", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503, json: () => Promise.resolve({ error: "Media storage unavailable" }) });
    const api = organizer(true);
    const { result } = renderHook(() => usePublishScores(BACKEND_PAGE, api));
    await act(async () => { await result.current.publish([{ id: "a", points: 3 }]); });
    expect(result.current.state.status).toBe("sent");
    expect(toast.success).toHaveBeenCalledWith("Scores published to the festival project");
    expect(toast.warning).not.toHaveBeenCalled();
  });

  it("a failed CDN copy still publishes to the project, with a warning about apps published before the backend", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 502, json: () => Promise.resolve({ error: "Could not publish scores" }) });
    const api = organizer(true);
    const { result } = renderHook(() => usePublishScores(BACKEND_PAGE, api));
    await act(async () => { await result.current.publish([{ id: "a", points: 3 }]); });
    expect(result.current.state.status).toBe("sent");
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.warning).toHaveBeenCalledWith("Scores published to the festival project, but the media CDN copy failed (Could not publish scores). An app published before the festival project was connected will not show them until it is republished.");
  });

  it("asks for the organizer sign-in first, and never falls back to the editor server", async () => {
    const api = organizer(false);
    const { result } = renderHook(() => usePublishScores(BACKEND_PAGE, api));
    expect(result.current.needsSignIn).toBe(true);
    await act(async () => { await result.current.publish([{ id: "a", points: 3 }]); });
    expect(api.publishLiveScores).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({ status: "failed", error: "Sign in to the festival project first." });
  });

  it("refuses more than 200 teams before writing either destination (SEC-APP-10)", async () => {
    const tooMany = Array.from({ length: 201 }, (_, i) => ({ id: `team-${String(i)}`, points: i }));
    for (const api of [organizer(true), undefined]) {
      vi.clearAllMocks();
      const { result } = renderHook(() => (api ? usePublishScores(BACKEND_PAGE, api) : usePublishScores(CDN_PAGE)));
      await act(async () => { await result.current.publish(tooMany); });
      expect(result.current.state).toEqual({ status: "failed", error: "Too many teams: at most 200 can be published." });
      expect(fetchMock).not.toHaveBeenCalled();
      if (api) expect(api.publishLiveScores).not.toHaveBeenCalled();
    }
  });

  it("reports what the festival project refused (a non-organizer, RLS)", async () => {
    fetchMock.mockResolvedValue({ ok: true });
    const api = organizer(true);
    api.publishLiveScores.mockRejectedValueOnce(new Error("This email is not an organizer of this app."));
    const { result } = renderHook(() => usePublishScores(BACKEND_PAGE, api));
    await act(async () => { await result.current.publish([{ id: "a", points: 3 }]); });
    expect(result.current.state).toEqual({ status: "failed", error: "This email is not an organizer of this app." });
  });

  it("a malformed backend counts as none: the media-CDN path (the one validator)", () => {
    const { result } = renderHook(() => usePublishScores({ ...BACKEND_PAGE, app_backend_url: "https://example.com" }));
    expect(result.current.destination).toBe("cdn");
    expect(result.current.needsSignIn).toBe(false);
  });
});
