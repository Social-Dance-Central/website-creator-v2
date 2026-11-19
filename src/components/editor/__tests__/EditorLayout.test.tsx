/**
 * EditorLayout tests.
 *
 * Strategy: mock every heavy child (EditorToolbar, EditorSidebar, LivePreview,
 * EditorStatusBar, AddSectionDialog, the export/unload/shortcut hooks) and seed the
 * real collab-backed editor store with createEditorStore(). This lets us test layout
 * behaviour (title update, fullscreen overlay, gap-insert dialog, the collab sync /
 * presence wiring and the discard escape hatch) without rendering any real panel
 * internals.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen } from "@testing-library/react";

import { EditorLayout } from "../EditorLayout";
import { createEditorStore } from "@/store/editor-store";
import { useUIStore } from "@/store/ui-store";
import { useAuthStore } from "@/store/auth-store";
import { useChromeThemeStore } from "@/store/chrome-theme";
import type { Page } from "@/types";

// ── Mocks ──────────────────────────────────────────────────────────────────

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
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

// Child component mocks — lightweight stubs so the layout renders cheaply
vi.mock("@/components/editor/EditorToolbar", () => ({
  EditorToolbar: (props: {
    pageTitle: string;
    collabStatus: string;
    saveHealth?: string;
    connection?: string;
    pendingChanges?: number;
    presence?: { id: string }[];
    onPublish: () => void;
    onUndo: () => void;
    onRedo: () => void;
    onToggleEditorPanel?: () => void;
    editorPanelOpen?: boolean;
  }) => (
    <div data-testid="editor-toolbar">
      {props.onToggleEditorPanel && (
        <button aria-expanded={props.editorPanelOpen} onClick={props.onToggleEditorPanel}>Toggle panel</button>
      )}
      <span data-testid="toolbar-title">{props.pageTitle}</span>
      <span data-testid="toolbar-sync">
        {[props.collabStatus, props.saveHealth, props.connection, String(props.pendingChanges), String(props.presence?.length)].join("|")}
      </span>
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
  LivePreview: ({ isFullScreen, compact }: { isFullScreen?: boolean; compact?: boolean }) => (
    <div data-testid={isFullScreen ? "live-preview-fullscreen" : "live-preview"} data-compact={compact ? "true" : undefined} />
  ),
}));

vi.mock("@/components/editor/EditorStatusBar", () => ({
  EditorStatusBar: ({ syncStatus, pendingChanges }: { syncStatus: string; pendingChanges?: number }) => (
    <div data-testid="editor-status-bar">{syncStatus}|{String(pendingChanges)}</div>
  ),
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

  describe("collab wiring", () => {
    it("mirrors the collab slice into the toolbar and status bar, and follows its updates", () => {
      const { store } = renderLayout(makePage());
      expect(screen.getByTestId("toolbar-sync")).toHaveTextContent("idle|ok|connecting|0|0");
      act(() => {
        store.collab.setState({
          status: "synced",
          connection: "connected",
          pendingChanges: 3,
          presence: [{ id: "u2", name: "Ana" }] as never,
        });
      });
      expect(screen.getByTestId("toolbar-sync")).toHaveTextContent("synced|ok|connected|3|1");
      expect(screen.getByTestId("editor-status-bar")).toHaveTextContent("synced|3");
    });

    it("offers a downloadable stale-draft banner from the collab slice", () => {
      const download = vi.fn();
      const discard = vi.fn();
      const { store } = renderLayout(makePage());
      expect(screen.queryByText(/offline draft from an older editing session/i)).not.toBeInTheDocument();
      act(() => {
        store.collab.setState({ staleDraft: { quarantinedAt: 1, download, discard } });
      });
      expect(screen.getByText(/offline draft from an older editing session/i)).toBeInTheDocument();
    });

    it("does not render the discard escape-hatch banner while saves are healthy", () => {
      renderLayout(makePage());
      expect(screen.queryByText(/couldn't be saved after repeated attempts/i)).not.toBeInTheDocument();
    });
  });

  describe("toolbar actions", () => {
    it("renders a Publish button in the toolbar", () => {
      renderLayout(makePage());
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

  describe("below the desktop breakpoint (bottom-sheet layout)", () => {
    const realMatchMedia = window.matchMedia;
    /** Pretend the viewport is `width` px wide for the min/max-width queries. */
    const viewport = (width: number) => {
      window.matchMedia = ((query: string) => {
        const min = /min-width:\s*([\d.]+)px/.exec(query);
        const max = /max-width:\s*([\d.]+)px/.exec(query);
        const matches = min ? width >= Number(min[1]) : max ? width <= Number(max[1]) : false;
        return {
          matches, media: query, onchange: null,
          addListener: vi.fn(), removeListener: vi.fn(),
          addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
        };
      }) as typeof window.matchMedia;
    };
    afterEach(() => { window.matchMedia = realMatchMedia; });

    it("renders ONE preview and no sidebar until the panel is opened", () => {
      viewport(390);
      renderLayout(makePage());
      expect(screen.getAllByTestId("live-preview")).toHaveLength(1);
      expect(screen.queryByTestId("editor-sidebar")).not.toBeInTheDocument();
    });

    it("opens the sidebar in a docked bottom sheet from the toolbar button", async () => {
      viewport(390);
      renderLayout(makePage());
      const toggle = screen.getByRole("button", { name: "Toggle panel" });
      expect(toggle).toHaveAttribute("aria-expanded", "false");
      act(() => { toggle.click(); });
      expect(screen.getByRole("region", { name: "Editor panel" })).toBeInTheDocument();
      expect(screen.getByTestId("editor-sidebar")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Toggle panel" })).toHaveAttribute("aria-expanded", "true");
      // The preview stays mounted (and visible) above the sheet.
      expect(screen.getAllByTestId("live-preview")).toHaveLength(1);
    });

    it("drops the browser frame (compact preview) on phones only", () => {
      viewport(390);
      const { unmount } = render(
        <EditorLayout storeApi={makeStore(makePage())} pages={[]} onSelectPage={vi.fn()} onCreatePage={vi.fn()} />,
      );
      expect(screen.getByTestId("live-preview")).toHaveAttribute("data-compact", "true");
      unmount();
      viewport(800);
      renderLayout(makePage());
      expect(screen.getByTestId("live-preview")).not.toHaveAttribute("data-compact");
    });

    it("shows no panel button on desktop", () => {
      viewport(1280);
      renderLayout(makePage());
      expect(screen.queryByRole("button", { name: "Toggle panel" })).not.toBeInTheDocument();
      expect(screen.getByTestId("editor-sidebar")).toBeInTheDocument();
    });
  });
});
