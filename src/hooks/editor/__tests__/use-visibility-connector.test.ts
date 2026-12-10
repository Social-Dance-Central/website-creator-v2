import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { makeReport } from "@/lib/editor/seo/__tests__/fixtures";
import { RUN_MAX_MS } from "@shared/visibility-steps";
import type { StoredCheck } from "@/lib/editor/seo/visibility-connector";

const { fetchVisibilityCheck } = vi.hoisted(() => ({
  fetchVisibilityCheck: vi.fn<(pageId: string) => Promise<StoredCheck | null>>(),
}));
vi.mock("@/lib/editor/seo/visibility-connector", () => ({ fetchVisibilityCheck }));

import { ANSWER_POLL_MS, IDLE_POLL_MS, useVisibilityConnector } from "../use-visibility-connector";

const STARTED = "2026-12-07T09:00:01Z";
const running: StoredCheck = { requestedAt: "2026-12-07T09:00:00Z", answeredAt: null, report: null, waiting: true, pickedUpAt: STARTED };
const answered: StoredCheck = { requestedAt: "2026-12-07T09:00:00Z", answeredAt: "2026-12-07T09:04:00Z", report: makeReport(), waiting: false, pickedUpAt: STARTED };

/** Let pending promise callbacks run. */
const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-07T09:02:00Z"));
  localStorage.clear();
  vi.clearAllMocks();
  fetchVisibilityCheck.mockResolvedValue(null);
});

afterEach(() => { vi.useRealTimers(); });

describe("useVisibilityConnector", () => {
  it("finds a run that was started in Claude, follows it, and hands over its result once", async () => {
    const adopt = vi.fn();
    const { result } = renderHook(() => useVisibilityConnector("page-1", adopt));
    await settle();
    expect(result.current.startedAt).toBeNull();

    fetchVisibilityCheck.mockResolvedValue(running);
    await pass(IDLE_POLL_MS);
    expect(result.current).toMatchObject({ startedAt: STARTED, stalled: false });
    expect(adopt).not.toHaveBeenCalled();

    fetchVisibilityCheck.mockResolvedValue(answered);
    await pass(ANSWER_POLL_MS);
    expect(result.current.startedAt).toBeNull();
    await pass(IDLE_POLL_MS);
    expect(adopt).toHaveBeenCalledTimes(1);
    expect(adopt).toHaveBeenCalledWith(makeReport());
  });

  it("looks at once when the person comes back from Claude", async () => {
    const { result } = renderHook(() => useVisibilityConnector("page-1", vi.fn()));
    await settle();
    fetchVisibilityCheck.mockResolvedValue(running);
    act(() => { window.dispatchEvent(new Event("focus")); });
    await settle();
    expect(result.current.startedAt).toBe(STARTED);
  });

  it("takes over a result that arrived while the editor was closed, and only once per browser", async () => {
    fetchVisibilityCheck.mockResolvedValue(answered);
    const adopt = vi.fn();
    const first = renderHook(() => useVisibilityConnector("page-1", adopt));
    await settle();
    expect(adopt).toHaveBeenCalledTimes(1);
    first.unmount();

    renderHook(() => useVisibilityConnector("page-1", adopt));
    await settle();
    expect(adopt).toHaveBeenCalledTimes(1);
  });

  it("does not show an older result again while a new run is going", async () => {
    fetchVisibilityCheck.mockResolvedValue({ ...answered, requestedAt: "2026-12-07T10:00:00Z", waiting: true });
    const adopt = vi.fn();
    const { result } = renderHook(() => useVisibilityConnector("page-1", adopt));
    await settle();
    expect(adopt).not.toHaveBeenCalled();
    expect(result.current.startedAt).toBe(STARTED);
  });

  it("does not wait for a check that Claude was never handed (left by the old “Send to Claude”)", async () => {
    fetchVisibilityCheck.mockResolvedValue({ ...running, pickedUpAt: null });
    const { result } = renderHook(() => useVisibilityConnector("page-1", vi.fn()));
    await settle();
    expect(result.current.startedAt).toBeNull();
  });

  it("keeps waiting through a failed look-up", async () => {
    fetchVisibilityCheck.mockResolvedValue(running);
    const { result } = renderHook(() => useVisibilityConnector("page-1", vi.fn()));
    await settle();
    fetchVisibilityCheck.mockRejectedValue(new Error("offline"));
    await pass(ANSWER_POLL_MS);
    expect(result.current.startedAt).toBe(STARTED);
  });

  it("does not bring back a run the person stopped waiting for, but shows a new one", async () => {
    fetchVisibilityCheck.mockResolvedValue(running);
    const { result } = renderHook(() => useVisibilityConnector("page-1", vi.fn()));
    await settle();
    act(() => { result.current.stop(); });
    await pass(IDLE_POLL_MS);
    expect(result.current.startedAt).toBeNull();

    fetchVisibilityCheck.mockResolvedValue({ ...running, requestedAt: "2026-12-07T09:05:00Z", pickedUpAt: "2026-12-07T09:05:01Z" });
    await pass(IDLE_POLL_MS);
    expect(result.current.startedAt).toBe("2026-12-07T09:05:01Z");
  });

  it("says a run has stalled when Claude had it for too long without a result", async () => {
    fetchVisibilityCheck.mockResolvedValue({ ...running, pickedUpAt: "2026-12-07T09:02:00Z" });
    const { result } = renderHook(() => useVisibilityConnector("page-1", vi.fn()));
    await settle();
    expect(result.current.stalled).toBe(false);
    await pass(RUN_MAX_MS + ANSWER_POLL_MS);
    expect(result.current.stalled).toBe(true);
  });

  it("stops looking when the panel closes, and ignores an answer that lands after that", async () => {
    let release: (check: StoredCheck) => void = () => undefined;
    fetchVisibilityCheck.mockReturnValue(new Promise((resolve) => { release = resolve; }));
    const adopt = vi.fn();
    const { unmount } = renderHook(() => useVisibilityConnector("page-1", adopt));
    unmount();
    const calls = fetchVisibilityCheck.mock.calls.length;
    release(answered);
    await vi.advanceTimersByTimeAsync(IDLE_POLL_MS * 3);
    expect(adopt).not.toHaveBeenCalled();
    expect(localStorage.getItem("editor:visibility:page-1:adopted")).toBeNull();
    expect(fetchVisibilityCheck.mock.calls.length).toBe(calls);
  });
});
