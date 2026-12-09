import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { makeReport } from "@/lib/editor/seo/__tests__/fixtures";
import { RUN_MAX_MS } from "@shared/visibility-steps";
import type { StoredCheck } from "@/lib/editor/seo/visibility-connector";

const { fetchVisibilityCheck, requestVisibilityCheck } = vi.hoisted(() => ({
  fetchVisibilityCheck: vi.fn<(pageId: string) => Promise<StoredCheck | null>>(),
  requestVisibilityCheck: vi.fn<(pageId: string, site: string, prompt: string, requestId: string) => Promise<void>>(),
}));
vi.mock("@/lib/editor/seo/visibility-connector", () => ({ fetchVisibilityCheck, requestVisibilityCheck }));

import { ANSWER_POLL_MS, ASK_HINT_MS, IDLE_POLL_MS, useVisibilityConnector } from "../use-visibility-connector";

const waiting: StoredCheck = { requestedAt: "2026-12-07T09:00:00Z", answeredAt: null, report: null, waiting: true, pickedUpAt: null };
const answered: StoredCheck = { requestedAt: "2026-12-07T09:00:00Z", answeredAt: "2026-12-07T09:04:00Z", report: makeReport(), waiting: false, pickedUpAt: null };

/** Let pending promise callbacks run. */
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const tick = () => act(async () => { await vi.advanceTimersByTimeAsync(ANSWER_POLL_MS); });

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  vi.clearAllMocks();
  fetchVisibilityCheck.mockResolvedValue(null);
  requestVisibilityCheck.mockResolvedValue(undefined);
});

afterEach(() => { vi.useRealTimers(); });

describe("useVisibilityConnector", () => {
  it("says when Claude has picked the check up, and offers help when nobody asked Claude for a while", async () => {
    vi.setSystemTime(new Date("2026-12-07T09:00:00Z"));
    const { result } = renderHook(() => useVisibilityConnector("page-1", vi.fn()));
    await settle();
    fetchVisibilityCheck.mockResolvedValue(waiting);
    await act(async () => { await result.current.send("https://x.example", "…", "check-1"); });
    expect(result.current).toMatchObject({ state: "waiting", pickedUpAt: null, notAskedYet: false });

    // React applies the polls' updates when each act() ends, so the clock moves in two steps.
    await act(async () => { await vi.advanceTimersByTimeAsync(ASK_HINT_MS); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(result.current.notAskedYet).toBe(true);

    // Claude asks for the check: the hint goes and the panel can say Claude is running it.
    fetchVisibilityCheck.mockResolvedValue({ ...waiting, pickedUpAt: "2026-12-07T09:02:30Z" });
    await tick();
    expect(result.current).toMatchObject({ pickedUpAt: "2026-12-07T09:02:30Z", notAskedYet: false });
  });

  it("gives no hint before its time, and none once it stops waiting", async () => {
    vi.setSystemTime(new Date("2026-12-07T09:00:00Z"));
    fetchVisibilityCheck.mockResolvedValue(waiting);
    const { result } = renderHook(() => useVisibilityConnector("page-1", vi.fn()));
    await settle();
    expect(result.current.state).toBe("waiting");
    await act(async () => { await vi.advanceTimersByTimeAsync(ASK_HINT_MS - 10_000); });
    expect(result.current.notAskedYet).toBe(false);
    act(() => { result.current.stop(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(20_000); });
    expect(result.current).toMatchObject({ state: "idle", notAskedYet: false, pickedUpAt: null });
  });

  it("sends the check, waits, and hands over the answer once", async () => {
    const adopt = vi.fn();
    const { result } = renderHook(() => useVisibilityConnector("page-1", adopt));
    await settle();
    expect(result.current.state).toBe("idle");

    fetchVisibilityCheck.mockResolvedValue(waiting);
    await act(async () => { await result.current.send("https://estudioritmo.example", "Run these searches…", "check-1"); });
    expect(requestVisibilityCheck).toHaveBeenCalledWith("page-1", "https://estudioritmo.example", "Run these searches…", "check-1");
    expect(result.current.state).toBe("waiting");

    await tick();
    expect(result.current.state).toBe("waiting");
    expect(adopt).not.toHaveBeenCalled();

    fetchVisibilityCheck.mockResolvedValue(answered);
    await tick();
    expect(adopt).toHaveBeenCalledTimes(1);
    expect(adopt).toHaveBeenCalledWith(makeReport());
    expect(result.current.state).toBe("idle");

    // No longer waiting: it stops asking the server.
    const calls = fetchVisibilityCheck.mock.calls.length;
    await tick();
    expect(fetchVisibilityCheck.mock.calls.length).toBe(calls);
  });

  it("takes over an answer that arrived while the editor was closed, and only once per browser", async () => {
    fetchVisibilityCheck.mockResolvedValue(answered);
    const adopt = vi.fn();
    const first = renderHook(() => useVisibilityConnector("page-1", adopt));
    await settle();
    expect(adopt).toHaveBeenCalledTimes(1);
    expect(first.result.current.state).toBe("idle");
    first.unmount();

    renderHook(() => useVisibilityConnector("page-1", adopt));
    await settle();
    expect(adopt).toHaveBeenCalledTimes(1);
  });

  it("resumes waiting when a check is still open on the server", async () => {
    fetchVisibilityCheck.mockResolvedValue(waiting);
    const { result } = renderHook(() => useVisibilityConnector("page-1", vi.fn()));
    await settle();
    expect(result.current.state).toBe("waiting");
  });

  it("does not take over the previous answer while a new check is waiting", async () => {
    fetchVisibilityCheck.mockResolvedValue({ ...answered, requestedAt: "2026-12-07T10:00:00Z", waiting: true, pickedUpAt: null });
    const adopt = vi.fn();
    const { result } = renderHook(() => useVisibilityConnector("page-1", adopt));
    await settle();
    await tick();
    expect(adopt).not.toHaveBeenCalled();
    expect(result.current.state).toBe("waiting");
  });

  it("says so when the check could not be stored, and clears that on the next try", async () => {
    requestVisibilityCheck.mockRejectedValueOnce(new Error("offline"));
    const { result } = renderHook(() => useVisibilityConnector("page-1", vi.fn()));
    await settle();
    await act(async () => { await result.current.send("https://x.example", "…", "check-1"); });
    expect(result.current).toMatchObject({ state: "idle", failed: true });

    await act(async () => { await result.current.send("https://x.example", "…", "check-1"); });
    expect(result.current).toMatchObject({ state: "waiting", failed: false });
  });

  it("keeps waiting through a failed look-up", async () => {
    const { result } = renderHook(() => useVisibilityConnector("page-1", vi.fn()));
    await settle();
    await act(async () => { await result.current.send("https://x.example", "…", "check-1"); });
    fetchVisibilityCheck.mockRejectedValue(new Error("offline"));
    await tick();
    expect(result.current.state).toBe("waiting");
  });

  it("stops looking when asked, and when the panel closes", async () => {
    fetchVisibilityCheck.mockResolvedValue(waiting);
    const { result, unmount } = renderHook(() => useVisibilityConnector("page-1", vi.fn()));
    await settle();
    act(() => { result.current.stop(); });
    expect(result.current.state).toBe("idle");
    const afterStop = fetchVisibilityCheck.mock.calls.length;
    await tick();
    expect(fetchVisibilityCheck.mock.calls.length).toBe(afterStop);

    await act(async () => { await result.current.send("https://x.example", "…", "check-1"); });
    unmount();
    const afterUnmount = fetchVisibilityCheck.mock.calls.length;
    await vi.advanceTimersByTimeAsync(ANSWER_POLL_MS * 3);
    expect(fetchVisibilityCheck.mock.calls.length).toBe(afterUnmount);
  });

  it("ignores an answer that lands after the panel closed", async () => {
    let release: (check: StoredCheck) => void = () => undefined;
    fetchVisibilityCheck.mockReturnValue(new Promise((resolve) => { release = resolve; }));
    const adopt = vi.fn();
    const { unmount } = renderHook(() => useVisibilityConnector("page-1", adopt));
    unmount();
    release(answered);
    await vi.advanceTimersByTimeAsync(0);
    expect(adopt).not.toHaveBeenCalled();
    expect(localStorage.getItem("editor:visibility:page-1:adopted")).toBeNull();
  });

  it("finds a run that was started in Claude, when the person comes back or a little later", async () => {
    vi.setSystemTime(new Date("2026-12-07T09:02:00Z"));
    const running = { ...waiting, pickedUpAt: "2026-12-07T09:00:01Z" };
    const { result } = renderHook(() => useVisibilityConnector("page-1", vi.fn()));
    await settle();
    expect(result.current.state).toBe("idle");
    fetchVisibilityCheck.mockResolvedValue(running);
    await act(async () => { window.dispatchEvent(new Event("focus")); await Promise.resolve(); });
    await settle();
    expect(result.current).toMatchObject({ state: "waiting", pickedUpAt: "2026-12-07T09:00:01Z", stalled: false });

    // Stopped by hand: looking around must not bring the same run back, but a new one counts.
    act(() => { result.current.stop(); });
    await act(async () => { await vi.advanceTimersByTimeAsync(IDLE_POLL_MS); });
    expect(result.current.state).toBe("idle");
    fetchVisibilityCheck.mockResolvedValue({ ...running, requestedAt: "2026-12-07T09:05:00Z", pickedUpAt: "2026-12-07T09:05:01Z" });
    await act(async () => { await vi.advanceTimersByTimeAsync(IDLE_POLL_MS); });
    expect(result.current.state).toBe("waiting");
  });

  it("says a run has stalled when Claude had it for too long without an answer", async () => {
    vi.setSystemTime(new Date("2026-12-07T09:00:00Z"));
    fetchVisibilityCheck.mockResolvedValue({ ...waiting, pickedUpAt: "2026-12-07T09:00:00Z" });
    const { result } = renderHook(() => useVisibilityConnector("page-1", vi.fn()));
    await settle();
    expect(result.current.stalled).toBe(false);
    await act(async () => { await vi.advanceTimersByTimeAsync(RUN_MAX_MS + ANSWER_POLL_MS); });
    expect(result.current.stalled).toBe(true);
  });
});
