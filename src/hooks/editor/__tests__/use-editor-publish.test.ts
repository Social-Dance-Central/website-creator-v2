import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { toast } from "sonner";
import { useEditorPublish } from "../use-editor-publish";
import { createLocalEditorStore as createEditorStore } from "@/test/local-editor-store";
import type { UseExportResult } from "../use-export";
import type { Page } from "@/types";

// FLAG-OFF (Immer) suite: the default save→export publish path. Pin the flag off
// so `createEditorStore` is the Immer store under either test run; the FLAG-ON
// C4b publish-barrier path is covered by use-editor-publish.collab.test.ts. (C4c)

const { mockExport, mockSave } = vi.hoisted(() => ({ mockExport: vi.fn(), mockSave: vi.fn() }));
vi.mock("../use-export", () => ({ useExport: mockExport }));
vi.mock("@/lib/supabase/queries", () => ({ savePage: mockSave, fetchPage: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

let exportState: UseExportResult;

function makeStore() {
  const store = createEditorStore();
  // setState, not setPage: the Y.Doc keeps only document fields, and this non-collab store double
  // needs the settings field `github_repo_name` on the page the publish hook reads.
  store.setState({ page: { id: "p", owner_id: "owner", title: "Page", sections: [], github_repo_name: "site" } satisfies Page });
  return store;
}

function setRepo(store: ReturnType<typeof makeStore>, github_repo_name: string | undefined) {
  store.setState((state) => ({ page: state.page ? { ...state.page, github_repo_name } : state.page }));
}

describe("useEditorPublish", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    exportState = { startExport: vi.fn().mockResolvedValue(undefined), isExporting: false, status: "idle", result: null, error: null, jobId: null, isMonitoringPaused: false, checkAgain: vi.fn() };
    mockExport.mockImplementation(() => exportState);
    mockSave.mockResolvedValue(true);
  });

  it("saves before requesting export and keeps the busy state during the save", async () => {
    let resolve!: (value: boolean) => void;
    const savePage = vi.fn(() => new Promise<boolean>((r) => { resolve = r; }));
    const store = makeStore();
    const { result } = renderHook(() => useEditorPublish(store, savePage));
    let publishing!: Promise<void>;
    act(() => { publishing = result.current.handlePublish(); });
    expect(result.current.isPublishing).toBe(true);
    expect(exportState.startExport).not.toHaveBeenCalled();
    await act(async () => { resolve(true); await publishing; });
    expect(exportState.startExport).toHaveBeenCalledWith("p", "site");
    expect(result.current.isPublishing).toBe(false);
  });

  it("aborts with the existing message when edits supersede the save", async () => {
    // This exercises useEditorPublish's own "page moved on since save" conflict
    // check, so it drives it with a directly-controlled mock `savePage` (like
    // the sibling tests above/below) rather than usePageCrud's real
    // implementation — usePageCrud.savePage is a collab-only no-op (M1: it now
    // rejects when collab isn't active), which is unrelated to this test's
    // conflict-detection concern.
    let resolve!: (value: boolean) => void;
    const savePage = vi.fn(() => new Promise<boolean>((r) => { resolve = r; }));
    const store = makeStore();
    const { result } = renderHook(() => useEditorPublish(store, savePage));
    let publishing!: Promise<void>;
    act(() => { publishing = result.current.handlePublish(); });
    act(() => { store.getState().updatePage({ title: "Newer content" }); });
    await act(async () => { resolve(true); await publishing; });
    expect(exportState.startExport).not.toHaveBeenCalled();
    expect(store.getState().saveStatus).toBe("dirty");
    expect(toast.error).toHaveBeenCalledWith("Publish failed", {
      description: "Couldn't save your latest changes. Please try again.",
    });
  });

  it.each(["", "  \t ", undefined])("publishes without a target repository when its value is %j", async (github_repo_name) => {
    const store = makeStore();
    setRepo(store, github_repo_name);
    const { result } = renderHook(() => useEditorPublish(store, vi.fn().mockResolvedValue(true)));
    await act(async () => { await result.current.handlePublish(); });
    expect(exportState.startExport).toHaveBeenCalledWith("p", undefined);
  });

  it("trims a nonempty repository name before requesting export", async () => {
    const store = makeStore();
    setRepo(store, "  site  ");
    const { result } = renderHook(() => useEditorPublish(store, vi.fn().mockResolvedValue(true)));
    await act(async () => { await result.current.handlePublish(); });
    expect(exportState.startExport).toHaveBeenCalledWith("p", "site");
  });

  it("prevents overlapping publish requests before React rerenders", async () => {
    let resolve!: (value: boolean) => void;
    const savePage = vi.fn(() => new Promise<boolean>((r) => { resolve = r; }));
    const store = makeStore();
    const { result } = renderHook(() => useEditorPublish(store, savePage));
    let first!: Promise<void>;
    let second!: Promise<void>;
    act(() => { first = result.current.handlePublish(); second = result.current.handlePublish(); });
    expect(savePage).toHaveBeenCalledOnce();
    await act(async () => { resolve(true); await Promise.all([first, second]); });
    expect(exportState.startExport).toHaveBeenCalledOnce();
  });

  it("does not start another publish while an export is running", async () => {
    exportState.isExporting = true;
    const savePage = vi.fn().mockResolvedValue(true);
    const store = makeStore();
    const { result } = renderHook(() => useEditorPublish(store, savePage));
    await act(async () => { await result.current.handlePublish(); });
    expect(result.current.isPublishing).toBe(true);
    expect(savePage).not.toHaveBeenCalled();
  });

  it("reports thrown failures without exposing infrastructure details and resets busy state", async () => {
    const savePage = vi.fn().mockRejectedValue(new Error("private service address"));
    const store = makeStore();
    const { result } = renderHook(() => useEditorPublish(store, savePage));
    await act(async () => { await result.current.handlePublish(); });
    expect(result.current.isPublishing).toBe(false);
    expect(exportState.startExport).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith("Publish failed", {
      description: "Something went wrong while publishing. Please try again.",
    });
  });

  it("shows the success toast with no download action", () => {
    const store = makeStore();
    const savePage = vi.fn().mockResolvedValue(true);
    const { rerender } = renderHook(() => useEditorPublish(store, savePage));
    exportState = { ...exportState, status: "done", result: {} };
    rerender();
    expect(toast.success).toHaveBeenCalledWith("Published successfully", {
      className: "chrome-publish-toast",
      description: "May take up to 2 min to go live.",
    });
    const [, options] = (toast.success as unknown as ReturnType<typeof vi.fn>).mock.calls.at(-1)!;
    expect(options).not.toHaveProperty("action");
  });

  it("reports the worker's safe actionable error for a failed export", () => {
    exportState = {
      ...exportState,
      status: "failed",
      error: "Publishing is blocked because the configured GitHub repository is public. Make it private and try again.",
    };
    const store = makeStore();
    renderHook(() => useEditorPublish(store, vi.fn().mockResolvedValue(true)));
    expect(toast.error).toHaveBeenCalledWith("Publish failed", {
      description: "Publishing is blocked because the configured GitHub repository is public. Make it private and try again.",
    });
  });

  it("keeps the generic failed-export message when the worker has no detail", () => {
    exportState.status = "failed";
    const store = makeStore();
    renderHook(() => useEditorPublish(store, vi.fn().mockResolvedValue(true)));
    expect(toast.error).toHaveBeenCalledWith("Publish failed", {
      description: "Something went wrong while publishing. Please try again.",
    });
  });
});
