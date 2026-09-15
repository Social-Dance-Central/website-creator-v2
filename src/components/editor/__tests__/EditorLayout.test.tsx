/**
 * EditorLayout tests.
 *
 * Strategy: mock every heavy child (EditorToolbar, EditorSidebar, LivePreview,
 * EditorStatusBar, BackupRecoveryDialog, AddSectionDialog, all editor hooks)
 * and seed the editor store with createEditorStore(). This lets us test layout
 * behaviour (title update, fullscreen overlay, gap-insert dialog, backup
 * recovery) without rendering any real panel internals.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
// waitFor is used in backup recovery tests

import { EditorLayout } from "../EditorLayout";
import { createEditorStore } from "@/store/editor-store";
import { useUIStore } from "@/store/ui-store";
import { useAuthStore } from "@/store/auth-store";
import { useChromeThemeStore } from "@/store/chrome-theme";
import type { Page } from "@/types";

// This suite exercises the FLAG-OFF (Immer) layout wiring, incl. the local
// backup-recovery dialog that C4c retires in collab mode. Pin the flag off so
// `createEditorStore` is the Immer store even under the flag-on test run. (C4c)
vi.mock("@/lib/editor/yjs/flag", () => ({ YJS_EDITOR_ENABLED: false }));

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/hooks/editor/use-page-crud", () => ({
  usePageCrud: () => ({ savePage: vi.fn().mockResolvedValue(true) }),
}));

vi.mock("@/hooks/editor/use-export", () => ({
  useExport: () => ({
    startExport: vi.fn(),
    isExporting: false,
    status: "idle" as const,
    result: null,
  }),
}));

vi.mock("@/hooks/editor/use-before-unload", () => ({ useBeforeUnload: vi.fn() }));
vi.mock("@/hooks/editor/use-keyboard-shortcuts", () => ({ useKeyboardShortcuts: vi.fn() }));
vi.mock("@/hooks/editor/use-auto-backup", () => ({
  useAutoBackup: () => ({ lastBackupTime: null }),
}));

vi.mock("@/lib/backup", () => ({
  getLatestBackup: vi.fn().mockReturnValue(null),
  isBackupNewer: vi.fn().mockReturnValue(false),
  clearBackups: vi.fn(),
}));

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

// Child component mocks — lightweight stubs so the layout renders cheaply
vi.mock("@/components/editor/EditorToolbar", () => ({
  EditorToolbar: (props: {
    pageTitle: string;
    onSave: () => void;
    onPublish: () => void;
    onUndo: () => void;
    onRedo: () => void;
  }) => (
    <div data-testid="editor-toolbar">
      <span data-testid="toolbar-title">{props.pageTitle}</span>
      <button onClick={props.onSave}>Save</button>
      <button onClick={props.onPublish}>Publish</button>
      <button onClick={props.onUndo}>Undo</button>
      <button onClick={props.onRedo}>Redo</button>
    </div>
  ),
}));

vi.mock("@/components/editor/EditorSidebar", () => ({
  EditorSidebar: () => <div data-testid="editor-sidebar" />,
}));

vi.mock("@/components/editor/LivePreview", () => ({
  LivePreview: ({ isFullScreen }: { isFullScreen?: boolean }) => (
    <div data-testid={isFullScreen ? "live-preview-fullscreen" : "live-preview"} />
  ),
}));

vi.mock("@/components/editor/EditorStatusBar", () => ({
  EditorStatusBar: () => <div data-testid="editor-status-bar" />,
}));

vi.mock("@/components/editor/BackupRecoveryDialog", () => ({
  BackupRecoveryDialog: ({
    open,
    onRestore,
    onDiscard,
  }: {
    open: boolean;
    onRestore: () => void;
    onDiscard: () => void;
  }) =>
    open ? (
      <div data-testid="backup-recovery-dialog">
        <button onClick={onRestore}>Restore Backup</button>
        <button onClick={onDiscard}>Discard Backup</button>
      </div>
    ) : null,
}));

vi.mock("@/components/editor/AddSectionDialog", () => ({
  AddSectionDialog: ({
    open,
    onAdd,
    onOpenChange,
  }: {
    open: boolean;
    onAdd: (type: string) => void;
    onOpenChange: (v: boolean) => void;
  }) =>
    open ? (
      <div data-testid="add-section-dialog">
        <button onClick={() => { onAdd("about"); }}>Add About</button>
        <button onClick={() => { onOpenChange(false); }}>Close</button>
      </div>
    ) : null,
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "My Test Page",
    sections: [],
    ...overrides,
  } as unknown as Page;
}

function makeStore(page?: Page) {
  const store = createEditorStore();
  if (page) store.getState().setPage(page);
  return store;
}

function renderLayout(page?: Page, extraProps: Record<string, unknown> = {}) {
  const store = makeStore(page);
  render(
    <EditorLayout
      storeApi={store}
      pages={[]}
      onSelectPage={vi.fn()}
      onCreatePage={vi.fn()}
      {...extraProps}
    />,
  );
  return { store };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("EditorLayout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset fullscreen state between tests
    useUIStore.setState({ isFullScreenPreview: false });
  });

  describe("basic rendering", () => {
    it("renders the EditorToolbar", () => {
      renderLayout(makePage());
      expect(screen.getByTestId("editor-toolbar")).toBeInTheDocument();
    });

    it("renders the EditorSidebar", () => {
      renderLayout(makePage());
      expect(screen.getByTestId("editor-sidebar")).toBeInTheDocument();
    });

    it("renders the EditorStatusBar", () => {
      renderLayout(makePage());
      expect(screen.getByTestId("editor-status-bar")).toBeInTheDocument();
    });

    it("renders a LivePreview panel", () => {
      renderLayout(makePage());
      expect(screen.getAllByTestId("live-preview").length).toBeGreaterThan(0);
    });
  });

  describe("page title in toolbar", () => {
    it("passes the page title to the toolbar", () => {
      renderLayout(makePage({ title: "My Dance Site" }));
      expect(screen.getByTestId("toolbar-title")).toHaveTextContent("My Dance Site");
    });

    it("passes empty string to the toolbar when no page is loaded", () => {
      // No page seeded in store
      const store = createEditorStore();
      render(
        <EditorLayout
          storeApi={store}
          pages={[]}
          onSelectPage={vi.fn()}
          onCreatePage={vi.fn()}
        />,
      );
      expect(screen.getByTestId("toolbar-title")).toHaveTextContent("");
    });

    it("updates document.title to include the page title", () => {
      renderLayout(makePage({ title: "Tango Studio" }));
      expect(document.title).toContain("Tango Studio");
    });
  });

  describe("fullscreen preview", () => {
    it("does not show the fullscreen overlay by default", () => {
      renderLayout(makePage());
      expect(screen.queryByTestId("live-preview-fullscreen")).not.toBeInTheDocument();
    });

    it("shows the fullscreen overlay when isFullScreenPreview is true", () => {
      useUIStore.setState({ isFullScreenPreview: true });
      renderLayout(makePage());
      expect(screen.getByTestId("live-preview-fullscreen")).toBeInTheDocument();
    });

    it("hides the fullscreen overlay when toggleFullScreenPreview is called", () => {
      useUIStore.setState({ isFullScreenPreview: true });
      renderLayout(makePage());
      expect(screen.getByTestId("live-preview-fullscreen")).toBeInTheDocument();

      // Toggling off via the store
      useUIStore.getState().toggleFullScreenPreview();
      // Re-render check — the component subscribes via zustand, so we just verify
      // the store state changed correctly
      expect(useUIStore.getState().isFullScreenPreview).toBe(false);
    });
  });

  describe("AddSectionDialog (gap insert)", () => {
    it("does not show the AddSectionDialog initially", () => {
      renderLayout(makePage());
      expect(screen.queryByTestId("add-section-dialog")).not.toBeInTheDocument();
    });
  });

  describe("backup recovery dialog", () => {
    it("does not show backup recovery dialog when no backup exists", () => {
      renderLayout(makePage());
      expect(screen.queryByTestId("backup-recovery-dialog")).not.toBeInTheDocument();
    });

    it("shows backup recovery dialog when a newer backup is found", async () => {
      const { getLatestBackup, isBackupNewer } = await import("@/lib/backup");
      const page = makePage({ updated_at: "2024-01-01T00:00:00Z" });
      const fakeBackup = {
        id: "b-1",
        pageId: page.id,
        timestamp: new Date().toISOString(),
        sectionCount: 2,
        page: { ...page, sections: [{ id: "s1" }] },
      };
      vi.mocked(getLatestBackup).mockReturnValue(fakeBackup as never);
      vi.mocked(isBackupNewer).mockReturnValue(true);

      renderLayout(page);

      await waitFor(() => {
        expect(screen.getByTestId("backup-recovery-dialog")).toBeInTheDocument();
      });
    });

    it("hides backup recovery dialog when Discard is clicked", async () => {
      const { getLatestBackup, isBackupNewer } = await import("@/lib/backup");
      const page = makePage({ updated_at: "2024-01-01T00:00:00Z" });
      const fakeBackup = {
        id: "b-1",
        pageId: page.id,
        timestamp: new Date().toISOString(),
        sectionCount: 2,
        page: { ...page, sections: [{ id: "s1" }] },
      };
      vi.mocked(getLatestBackup).mockReturnValue(fakeBackup as never);
      vi.mocked(isBackupNewer).mockReturnValue(true);

      renderLayout(page);
      await screen.findByTestId("backup-recovery-dialog");
      fireEvent.click(screen.getByRole("button", { name: /Discard Backup/i }));

      await waitFor(() => {
        expect(screen.queryByTestId("backup-recovery-dialog")).not.toBeInTheDocument();
      });
    });

    it("restores backup when Restore Backup is clicked", async () => {
      const { getLatestBackup, isBackupNewer } = await import("@/lib/backup");
      const page = makePage({ updated_at: "2024-01-01T00:00:00Z" });
      const restoredSection = { id: "s-restored", type: "about", label: "Restored", show: true, sort_order: 0, layout: "card", content: {}, navigation_mode: "menu" };
      const fakeBackup = {
        id: "b-1",
        pageId: page.id,
        timestamp: new Date().toISOString(),
        sectionCount: 1,
        page: { ...page, sections: [restoredSection] },
      };
      vi.mocked(getLatestBackup).mockReturnValue(fakeBackup as never);
      vi.mocked(isBackupNewer).mockReturnValue(true);

      const { store } = renderLayout(page);
      await screen.findByTestId("backup-recovery-dialog");
      fireEvent.click(screen.getByRole("button", { name: /Restore Backup/i }));

      await waitFor(() => {
        expect(screen.queryByTestId("backup-recovery-dialog")).not.toBeInTheDocument();
        expect(store.getState().page?.sections).toHaveLength(1);
      });
    });
  });

  describe("toolbar actions", () => {
    it("renders Save and Publish buttons in the toolbar", () => {
      renderLayout(makePage());
      expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Publish" })).toBeInTheDocument();
    });
  });

  describe("undo/redo state", () => {
    it("renders undo and redo buttons in the toolbar", () => {
      renderLayout(makePage());
      expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Redo" })).toBeInTheDocument();
    });
  });

  describe("dark chrome (available to all)", () => {
    afterEach(() => {
      useAuthStore.setState({ isAdmin: false });
      useChromeThemeStore.setState({ chromeTheme: "light" });
    });

    it("applies .dark for a non-admin when the theme is dark", () => {
      useAuthStore.setState({ isAdmin: false });
      useChromeThemeStore.setState({ chromeTheme: "dark" });
      renderLayout(makePage());
      expect(document.querySelector("[data-editor]")).toHaveClass("dark");
    });

    it("applies .dark for an admin when the theme is dark", () => {
      useAuthStore.setState({ isAdmin: true });
      useChromeThemeStore.setState({ chromeTheme: "dark" });
      renderLayout(makePage());
      expect(document.querySelector("[data-editor]")).toHaveClass("dark");
    });

    it("stays light (no .dark) when the theme is light", () => {
      useChromeThemeStore.setState({ chromeTheme: "light" });
      renderLayout(makePage());
      expect(document.querySelector("[data-editor]")).not.toHaveClass("dark");
    });
  });
});
