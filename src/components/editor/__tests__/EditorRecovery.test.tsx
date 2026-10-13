import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { EditorErrorBoundary } from "../EditorErrorBoundary";
import { EditorLayout } from "../EditorLayout";
import { createEditorStore } from "@/store/editor-store";
import { getLatestBackup, saveBackup } from "@/lib/backup";
import { useUIStore } from "@/store/ui-store";
import type { Page } from "@/types";

// This suite exercises the FLAG-OFF (Immer) crash/backup-recovery flow that C4c
// retires in collab mode. Pin the flag off so `createEditorStore` is the Immer
// store even under the flag-on test run. (C4c)
vi.mock("@/lib/editor/yjs/flag", () => ({ YJS_EDITOR_ENABLED: false }));

// Keep the real backup/recovery and before-unload hooks. Only unrelated shell
// children and network hooks are stubbed, with a controlled toolbar render crash.
let crashToolbar = false;
let crashFullScreenPreview = false;
vi.mock("@/components/editor/EditorToolbar", () => ({
  EditorToolbar: ({ pageTitle }: { pageTitle: string }) => {
    if (crashToolbar) throw new Error("toolbar crash");
    return <div data-testid="toolbar">{pageTitle}</div>;
  },
}));
vi.mock("@/components/editor/EditorSidebar", () => ({ EditorSidebar: () => null }));
vi.mock("@/components/editor/EditorStatusBar", () => ({ EditorStatusBar: () => null }));
vi.mock("@/components/editor/LivePreview", () => ({
  LivePreview: ({ isFullScreen }: { isFullScreen?: boolean }) => {
    if (isFullScreen && crashFullScreenPreview) throw new Error("preview crash");
    return null;
  },
}));
vi.mock("@/components/editor/AddSectionDialog", () => ({ AddSectionDialog: () => null }));
vi.mock("@/hooks/editor/use-page-crud", () => ({
  usePageCrud: () => ({ savePage: vi.fn() }),
}));
vi.mock("@/hooks/editor/use-export", () => ({
  useExport: () => ({ startExport: vi.fn(), status: "idle" }),
}));
vi.mock("@/hooks/editor/use-keyboard-shortcuts", () => ({ useKeyboardShortcuts: vi.fn() }));

function renderEditor(dirtyOnLoad = false) {
  const store = createEditorStore();
  store.getState().setPage({
    id: "recovery-page",
    title: "Saved title",
    sections: dirtyOnLoad ? [{
      id: "legacy", type: "text", label: "Legacy page", show: true,
      sort_order: 0, layout: "card", content: {}, navigation_mode: "page", page_slug: "legacy",
    }] : [],
    updated_at: "2020-01-01T00:00:00.000Z",
  } as unknown as Page);
  // Exercise the real migration rather than simulating it with a user edit.
  expect(store.getState().saveStatus).toBe(dirtyOnLoad ? "dirty" : "clean");
  render(
    <EditorErrorBoundary storeApi={store}>
      {(skipBackupRecovery, onBackupRecoveryResolved) => (
        <EditorLayout storeApi={store} pages={[]} onSelectPage={vi.fn()} onCreatePage={vi.fn()} skipBackupRecovery={skipBackupRecovery} onBackupRecoveryResolved={onBackupRecoveryResolved} />
      )}
    </EditorErrorBoundary>,
  );
  return store;
}

function editAndCrash(store: ReturnType<typeof createEditorStore>) {
  act(() => { store.getState().updatePage({ title: "Earlier unsaved title" }); });
  act(() => { vi.advanceTimersByTime(2100); });
  expect(getLatestBackup("recovery-page")?.page.title).toBe("Earlier unsaved title");
  crashToolbar = true;
  act(() => { store.getState().updatePage({ title: "Latest unsaved title" }); });
  expect(screen.getByRole("alert")).toBeInTheDocument();
  // The shell unmount has canceled the pending backup and removed its warning.
  act(() => { vi.advanceTimersByTime(10000); });
  expect(getLatestBackup("recovery-page")?.page.title).toBe("Earlier unsaved title");
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  expect(event.defaultPrevented).toBe(false);
}

function mockReload() {
  const reload = vi.fn();
  // jsdom's real Location.reload is non-configurable. Override only the global
  // window's location lookup while preserving the actual DOM and event target.
  const realWindow = window;
  vi.stubGlobal("window", new Proxy(realWindow, {
    get(target, key) {
      return key === "location" ? { reload } : Reflect.get(target, key);
    },
  }));
  return reload;
}

describe("editor crash recovery", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    localStorage.clear();
    useUIStore.setState({ isFullScreenPreview: false });
    crashToolbar = false;
    crashFullScreenPreview = false;
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
    localStorage.clear();
  });

  it("backs up the surviving store before reloading after a pending write was canceled", () => {
    const store = renderEditor();
    editAndCrash(store);
    const reload = mockReload();
    reload.mockImplementation(() => {
      expect(getLatestBackup("recovery-page")?.page.title).toBe("Latest unsaved title");
    });
    fireEvent.click(screen.getByRole("button", { name: "Reload page" }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it("still reloads when the backup write fails — a full localStorage must not trap the user", () => {
    const store = renderEditor();
    editAndCrash(store);
    const reload = mockReload();
    // Spy on the prototype of the storage object the code actually uses — NOT the global
    // `Storage`: on Node >= 25 that global is Node's own Web Storage class, not jsdom's, so
    // spying on it would silently not affect window.localStorage and the failure path would not run.
    const storage = vi.spyOn(Object.getPrototypeOf(window.localStorage) as Storage, "setItem").mockImplementation(() => {
      throw new DOMException("Storage full", "QuotaExceededError");
    });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    fireEvent.click(screen.getByRole("button", { name: "Reload page" }));
    // The backup is best-effort; the reload escape hatch must work regardless,
    // otherwise a quota-exhausted tab is stuck on the crash screen with no way out.
    expect(reload).toHaveBeenCalledOnce();
    expect(screen.queryByText(/Couldn't back up your changes/)).not.toBeInTheDocument();
    // The surviving store still holds the latest edit; the recovery dialog offers
    // whatever backup exists on the next load.
    expect(store.getState().page?.title).toBe("Latest unsaved title");
    storage.mockRestore();
  });

  it.each([
    { action: "undo", crash: "shell" },
    { action: "redo", crash: "shell" },
    { action: "undo", crash: "preview" },
    { action: "redo", crash: "preview" },
  ] as const)("backs up $action after saving when the $crash crashes", ({ action, crash }) => {
    const store = renderEditor();
    act(() => { store.getState().updatePage({ title: "Edited title" }); });
    act(() => { vi.advanceTimersByTime(2100); });
    if (action === "redo") {
      act(() => { store.temporal.getState().undo(); });
    }
    act(() => { store.getState().markSaved(); });
    act(() => { vi.advanceTimersByTime(2100); });
    const previousBackup = getLatestBackup("recovery-page");
    expect(previousBackup?.page.title).toBe(action === "undo" ? "Edited title" : "Saved title");

    if (crash === "shell") {
      crashToolbar = true;
    } else {
      crashFullScreenPreview = true;
      act(() => { useUIStore.setState({ isFullScreenPreview: true }); });
    }
    act(() => { store.temporal.getState()[action](); });
    const expectedTitle = action === "undo" ? "Saved title" : "Edited title";
    expect(store.getState().page?.title).toBe(expectedTitle);
    // History mutations now retain the same unsaved protection as direct edits.
    expect(store.getState().saveStatus).toBe("dirty");
    expect(screen.getByRole("alert")).toBeInTheDocument();
    if (crash === "shell") {
      act(() => { vi.advanceTimersByTime(10000); });
    }
    // Shell unmount canceled the write; preview reload races the debounce.
    expect(getLatestBackup("recovery-page")).toEqual(previousBackup);
    const reload = mockReload();
    reload.mockImplementation(() => getLatestBackup("recovery-page")?.page.title);
    fireEvent.click(screen.getByRole("button", { name: "Reload page" }));
    expect(reload).toHaveBeenCalledOnce();
    expect(reload).toHaveReturnedWith(expectedTitle);
  });

  it("retries with current edits without offering an older session backup", () => {
    const store = renderEditor();
    editAndCrash(store);
    crashToolbar = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByTestId("toolbar")).toHaveTextContent("Latest unsaved title");
    expect(screen.queryByText("Unsaved Work Found")).not.toBeInTheDocument();
    expect(store.getState().page?.title).toBe("Latest unsaved title");
    expect(store.getState().saveStatus).toBe("dirty");
    act(() => { vi.advanceTimersByTime(10000); });
    expect(getLatestBackup("recovery-page")?.page.title).toBe("Latest unsaved title");

    // The first edit after remount must schedule a new backup too.
    act(() => { store.getState().updatePage({ title: "First edit after retry" }); });
    act(() => { vi.advanceTimersByTime(2100); });
    expect(getLatestBackup("recovery-page")?.page.title).toBe("First edit after retry");
  });

  it.each([false, true])("offers a previous session backup on initial load (migrated: %s)", (dirtyOnLoad) => {
    saveBackup("recovery-page", {
      id: "recovery-page", title: "Previous session", sections: [],
    } as unknown as Page);
    const store = renderEditor(dirtyOnLoad);
    expect(screen.getByText("Unsaved Work Found")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Restore Backup" }));
    expect(store.getState().page?.title).toBe("Previous session");
  });

  it("includes edits made while a preview fallback is open in the reload backup", () => {
    const store = createEditorStore();
    store.getState().setPage({ id: "recovery-page", title: "Saved title", sections: [] } as unknown as Page);
    function BrokenPreview(): never { throw new Error("preview crash"); }
    render(
      <EditorErrorBoundary storeApi={store} variant="region" label="preview">
        <BrokenPreview />
      </EditorErrorBoundary>,
    );
    store.getState().updatePage({ title: "Edited through the sidebar" });
    const reload = mockReload();
    fireEvent.click(screen.getByRole("button", { name: "Reload page" }));
    expect(reload).toHaveBeenCalledOnce();
    expect(getLatestBackup("recovery-page")?.page.title).toBe("Edited through the sidebar");
  });

  it("does not replace an existing recovery backup when a clean page crashes", () => {
    saveBackup("recovery-page", {
      id: "recovery-page", title: "Previous session", sections: [],
    } as unknown as Page);
    crashToolbar = true;
    renderEditor();
    const reload = mockReload();
    fireEvent.click(screen.getByRole("button", { name: "Reload page" }));
    expect(reload).toHaveBeenCalledOnce();
    expect(getLatestBackup("recovery-page")?.page.title).toBe("Previous session");
  });

  it.each([false, true])("offers unresolved recovery after an initial crash and retry (migrated: %s)", (dirtyOnLoad) => {
    saveBackup("recovery-page", {
      id: "recovery-page", title: "Previous session", sections: [],
    } as unknown as Page);
    crashToolbar = true;
    const store = renderEditor(dirtyOnLoad);
    crashToolbar = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    act(() => { vi.advanceTimersByTime(10000); });
    expect(getLatestBackup("recovery-page")?.page.title).toBe("Previous session");
    expect(screen.getByText("Unsaved Work Found")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Restore Backup" }));
    expect(store.getState().page?.title).toBe("Previous session");
  });

  it("reopens a recovery dialog interrupted by a shell crash", () => {
    saveBackup("recovery-page", {
      id: "recovery-page", title: "Previous session", sections: [],
    } as unknown as Page);
    const store = renderEditor();
    expect(screen.getByText("Unsaved Work Found")).toBeInTheDocument();
    crashToolbar = true;
    act(() => { store.getState().markDirty(); });
    expect(screen.queryByText("Unsaved Work Found")).not.toBeInTheDocument();
    crashToolbar = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.getByText("Unsaved Work Found")).toBeInTheDocument();
  });

  it.each(["Restore Backup", "Discard Backup"])("keeps recovery resolved after %s and a later retry", (action) => {
    saveBackup("recovery-page", {
      id: "recovery-page", title: "Previous session", sections: [],
    } as unknown as Page);
    const store = renderEditor();
    fireEvent.click(screen.getByRole("button", { name: action }));
    editAndCrash(store);
    crashToolbar = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(screen.queryByText("Unsaved Work Found")).not.toBeInTheDocument();
    expect(store.getState().page?.title).toBe("Latest unsaved title");
  });

  it("preserves the previous-session backup when a migrated page crashes on load", () => {
    const backup = saveBackup("recovery-page", {
      id: "recovery-page", title: "Previous session", sections: [],
    } as unknown as Page);
    crashToolbar = true;
    renderEditor(true);
    const reload = mockReload();
    fireEvent.click(screen.getByRole("button", { name: "Reload page" }));
    expect(reload).toHaveBeenCalledOnce();
    expect(getLatestBackup("recovery-page")).toEqual(backup);
    // The next load must offer the original user edits, not a migration snapshot.
    cleanup();
    crashToolbar = false;
    const store = renderEditor(true);
    fireEvent.click(screen.getByRole("button", { name: "Restore Backup" }));
    expect(store.getState().page?.title).toBe("Previous session");
  });

  it("backs up edits when a newly mounted fullscreen preview crashes", () => {
    const store = renderEditor(true);
    act(() => { store.getState().updatePage({ title: "Earlier unsaved title" }); });
    act(() => { vi.advanceTimersByTime(2100); });
    act(() => { store.getState().updatePage({ title: "Latest unsaved title" }); });
    crashFullScreenPreview = true;
    act(() => { useUIStore.setState({ isFullScreenPreview: true }); });
    const reload = mockReload();
    fireEvent.click(screen.getByRole("button", { name: "Reload page" }));
    expect(reload).toHaveBeenCalledOnce();
    expect(getLatestBackup("recovery-page")?.page.title).toBe("Latest unsaved title");
  });
});
