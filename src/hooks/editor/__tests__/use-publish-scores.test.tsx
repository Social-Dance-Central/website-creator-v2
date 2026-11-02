/**
 * usePublishScores / teamPoints: what is sent to /api/v1/live-scores, and how success, an HTTP
 * error (with and without a JSON body) and a network failure surface in state and toasts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const { toast, getAuthHeader } = vi.hoisted(() => ({
  toast: { success: vi.fn(), error: vi.fn() },
  getAuthHeader: vi.fn(),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/hooks/editor/use-export", () => ({ getAuthHeader }));

import { teamPoints, usePublishScores } from "../use-publish-scores";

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
    const { result } = renderHook(() => usePublishScores("page-1"));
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
    expect(toast.success).toHaveBeenCalledWith("Scores published to the app");
  });

  it("surfaces the server's error message", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 403, json: () => Promise.resolve({ error: "Not your page" }) });
    const { result } = renderHook(() => usePublishScores("page-1"));
    await act(async () => { await result.current.publish([]); });
    expect(result.current.state).toEqual({ status: "failed", error: "Not your page" });
    expect(toast.error).toHaveBeenCalledWith("Could not publish scores: Not your page");
  });

  it("falls back to the HTTP status when the error body is not JSON", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 502, json: () => Promise.reject(new Error("bad json")) });
    const { result } = renderHook(() => usePublishScores("page-1"));
    await act(async () => { await result.current.publish([]); });
    expect(result.current.state).toEqual({ status: "failed", error: "HTTP 502" });
  });

  it("reports a network failure, including a non-Error rejection", async () => {
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => usePublishScores("page-1"));
    await act(async () => { await result.current.publish([]); });
    expect(result.current.state).toEqual({ status: "failed", error: "offline" });

    fetchMock.mockRejectedValueOnce("weird");
    await act(async () => { await result.current.publish([]); });
    expect(result.current.state).toEqual({ status: "failed", error: "weird" });
  });

  it("fails without calling the API when the auth header cannot be resolved", async () => {
    getAuthHeader.mockRejectedValue(new Error("Not signed in"));
    const { result } = renderHook(() => usePublishScores("page-1"));
    await act(async () => { await result.current.publish([]); });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.state).toEqual({ status: "failed", error: "Not signed in" });
  });

  it("is in the sending state while the request is in flight", async () => {
    let finish: (v: { ok: boolean }) => void = () => undefined;
    fetchMock.mockReturnValue(new Promise((r) => { finish = r; }));
    const { result } = renderHook(() => usePublishScores("page-1"));
    let pending: Promise<void> = Promise.resolve();
    act(() => { pending = result.current.publish([]); });
    expect(result.current.state.status).toBe("sending");
    await act(async () => { finish({ ok: true }); await pending; });
    expect(result.current.state.status).toBe("sent");
  });
});
