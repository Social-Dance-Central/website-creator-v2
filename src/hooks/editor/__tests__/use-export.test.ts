import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { useExport } from "@/hooks/editor/use-export";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement } from "react";
import type { ReactNode } from "react";

// ── Mocks ──────────────────────────────────────────────────────────────────

const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({
    auth: { getSession: mockGetSession },
  }),
}));

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

// ── Helpers ───────────────────────────────────────────────────────────────

function makeWrapper() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client }, children);
}

function mockSession() {
  mockGetSession.mockResolvedValue({
    data: { session: { access_token: "token-abc" } },
  });
}

function mockFetchPost(response: object, ok = true) {
  mockFetch.mockResolvedValueOnce({
    ok,
    status: ok ? 200 : 500,
    json: vi.fn().mockResolvedValue(response),
  });
}

function mockFetchGet(response: object, ok = true) {
  mockFetch.mockResolvedValue({
    ok,
    status: ok ? 200 : 500,
    json: vi.fn().mockResolvedValue(response),
  });
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe("useExport — initial state", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("starts in idle state with no result or error", () => {
    const { result } = renderHook(() => useExport(), { wrapper: makeWrapper() });
    expect(result.current.status).toBe("idle");
    expect(result.current.result).toBeNull();
    expect(result.current.error).toBeNull();
    expect(result.current.isExporting).toBe(false);
  });
});

describe("useExport — startExport success path", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sets status to queued immediately when startExport is called", async () => {
    mockFetchPost({ jobId: "job-1", hasTargetRepo: false });
    const { result } = renderHook(() => useExport(), { wrapper: makeWrapper() });

    act(() => {
      void result.current.startExport("page-1");
    });

    expect(result.current.status).toBe("queued");
  });

  it("transitions to done when the poll returns done status with a repo", async () => {
    mockFetchPost({ jobId: "job-1", hasTargetRepo: true });
    mockFetchGet({
      id: "job-1",
      status: "done",
      result: { commitUrl: "https://github.com/foo/bar/commit/abc", fileCount: 5 },
      error: null,
      updated_at: new Date().toISOString(),
    });

    const { result } = renderHook(() => useExport(), { wrapper: makeWrapper() });

    await act(async () => {
      await result.current.startExport("page-1", "https://github.com/foo/bar");
    });

    await waitFor(() => { expect(result.current.status).toBe("done"); });
    expect(result.current.result).toMatchObject({ fileCount: 5 });
    expect(result.current.error).toBeNull();
    expect(result.current.isExporting).toBe(false);
  });

  it("transitions to done when the poll returns generated and there is no target repo", async () => {
    mockFetchPost({ jobId: "job-2", hasTargetRepo: false });
    mockFetchGet({
      id: "job-2",
      status: "generated",
      result: { fileCount: 5 },
      error: null,
      updated_at: new Date().toISOString(),
    });

    const { result } = renderHook(() => useExport(), { wrapper: makeWrapper() });

    await act(async () => {
      // No targetRepo → generated is the terminal success state.
      await result.current.startExport("page-1");
    });

    await waitFor(() => { expect(result.current.status).toBe("done"); });
    expect(result.current.result).toMatchObject({ fileCount: 5 });
  });

  it("keeps monitoring at generated when the server selected a protected repository", async () => {
    mockFetchPost({ jobId: "job-protected", hasTargetRepo: true });
    mockFetchGet({
      id: "job-protected",
      status: "generated",
      result: { fileCount: 5 },
      error: null,
      updated_at: new Date().toISOString(),
    });

    const { result } = renderHook(() => useExport(), { wrapper: makeWrapper() });
    await act(async () => {
      // The client omits targetRepo; the server resolves it from protected storage.
      await result.current.startExport("page-1");
    });

    await waitFor(() => { expect(result.current.status).toBe("generated"); });
    expect(result.current.isExporting).toBe(true);
  });

  it("keeps monitoring a legacy-server job when the request included a repository", async () => {
    mockFetchPost({ jobId: "job-legacy" });
    mockFetchGet({
      id: "job-legacy",
      status: "generated",
      result: { fileCount: 5 },
      error: null,
      updated_at: new Date().toISOString(),
    });

    const { result } = renderHook(() => useExport(), { wrapper: makeWrapper() });
    await act(async () => {
      await result.current.startExport("page-1", "owner/repository");
    });

    await waitFor(() => { expect(result.current.status).toBe("generated"); });
    expect(result.current.isExporting).toBe(true);
  });

  it("marks isExporting true while a job is in-progress", async () => {
    mockFetchPost({ jobId: "job-3", hasTargetRepo: false });
    mockFetchGet({
      id: "job-3",
      status: "generating",
      result: null,
      error: null,
      updated_at: new Date().toISOString(),
    });

    const { result } = renderHook(() => useExport(), { wrapper: makeWrapper() });

    await act(async () => {
      await result.current.startExport("page-1");
    });

    await waitFor(() => { expect(result.current.isExporting).toBe(true); });
  });
});

describe("useExport — failure paths", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSession();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sets status to failed and stores error when the POST returns a non-ok status", async () => {
    mockFetchPost({ error: "Internal Server Error" }, false);

    const { result } = renderHook(() => useExport(), { wrapper: makeWrapper() });

    await act(async () => {
      await result.current.startExport("page-1");
    });

    expect(result.current.status).toBe("failed");
    expect(result.current.error).toBeTruthy();
    expect(result.current.isExporting).toBe(false);
  });

  it("sets status to failed when the poll returns a failed job", async () => {
    mockFetchPost({ jobId: "job-fail", hasTargetRepo: false });
    mockFetchGet({
      id: "job-fail",
      status: "failed",
      result: null,
      error: "Export worker crashed",
      updated_at: new Date().toISOString(),
    });

    const { result } = renderHook(() => useExport(), { wrapper: makeWrapper() });

    await act(async () => {
      await result.current.startExport("page-1");
    });

    await waitFor(() => { expect(result.current.status).toBe("failed"); });
    expect(result.current.error).toBe("Export worker crashed");
  });

  it("sets status to failed when authentication throws", async () => {
    mockGetSession.mockRejectedValueOnce(new Error("not authenticated"));

    const { result } = renderHook(() => useExport(), { wrapper: makeWrapper() });

    await act(async () => {
      await result.current.startExport("page-1");
    });

    expect(result.current.status).toBe("failed");
    expect(result.current.error).toMatch(/not authenticated/i);
  });

  it("sets status to failed when authentication never settles", async () => {
    const deadline = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal);
    mockGetSession.mockImplementationOnce(() => new Promise(() => undefined));
    const { result } = renderHook(() => useExport(), { wrapper: makeWrapper() });

    let exporting!: Promise<void>;
    act(() => { exporting = result.current.startExport("page-1"); });
    deadline.abort();
    await act(async () => { await exporting; });

    expect(result.current.status).toBe("failed");
    expect(result.current.error).toMatch(/authentication timed out/i);
    expect(mockFetch).not.toHaveBeenCalled();
    timeout.mockRestore();
  });
});

describe("useExport — bounded monitoring", () => {
  beforeEach(() => { vi.useFakeTimers(); mockFetch.mockReset(); mockSession(); });
  afterEach(() => { vi.useRealTimers(); });
  it("retains the job and checks again after the monitoring deadline", async () => {
    mockFetchPost({ jobId: "long-job", hasTargetRepo: false });
    mockFetchGet({ id: "long-job", status: "generating", result: null, error: null });
    const { result, unmount } = renderHook(() => useExport(), { wrapper: makeWrapper() });
    await act(async () => { await result.current.startExport("page-1"); });
    await act(async () => { await vi.advanceTimersByTimeAsync(600_001); });
    expect(result.current.jobId).toBe("long-job");
    expect(result.current.status).not.toBe("failed");
    expect(result.current.isMonitoringPaused).toBe(true);
    mockFetchGet({ id: "long-job", status: "done", result: { fileCount: 1000 }, error: null });
    await act(async () => { result.current.checkAgain(); await vi.advanceTimersByTimeAsync(100); });
    expect(result.current.status).toBe("done");
    expect(mockFetch.mock.calls.filter(call => call[1]?.method === "POST")).toHaveLength(1);
    unmount();
  });
  it("keeps monitoring through transient polling errors and still observes a later done", async () => {
    mockFetchPost({ jobId: "network-job", hasTargetRepo: false });
    mockFetchGet({ error: "Unavailable" }, false);
    const { result, unmount } = renderHook(() => useExport(), { wrapper: makeWrapper() });
    await act(async () => { await result.current.startExport("page-1"); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
    // A transient poll error must NOT pause monitoring: the job stays in-progress
    // and polling continues (the 10-minute cap remains the sole bound).
    expect(result.current.status).not.toBe("failed");
    expect(result.current.isMonitoringPaused).toBe(false);
    expect(result.current.jobId).toBe("network-job");
    // Endpoint recovers → the hook observes `done` WITHOUT a manual checkAgain,
    // proving polling was never stopped.
    mockFetchGet({ id: "network-job", status: "done", result: { fileCount: 3 }, error: null });
    await act(async () => { await vi.advanceTimersByTimeAsync(30_000); });
    expect(result.current.status).toBe("done");
    unmount();
  });
});
