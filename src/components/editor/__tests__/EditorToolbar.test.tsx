/**
 * EditorToolbar tests.
 *
 * Mocks: BackupIndicator, PageSelector, @/lib/supabase/client.
 * Drives useUIStore / useAuthStore via setState (real zustand stores).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditorToolbar } from "../EditorToolbar";
import { useUIStore, useAuthStore } from "@/store";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("../BackupIndicator", () => ({
  BackupIndicator: () => <div data-testid="backup-indicator" />,
}));

vi.mock("../PageSelector", () => ({
  PageSelector: ({ currentTitle }: { currentTitle: string }) => (
    <div data-testid="page-selector">{currentTitle}</div>
  ),
}));

vi.mock("@/lib/supabase/client", () => ({
  getSupabaseClient: () => ({
    auth: {
      signOut: vi.fn().mockResolvedValue({}),
    },
  }),
}));

// Prevent actual navigation
beforeEach(() => {
  Object.defineProperty(window, "location", {
    value: { href: "" },
    writable: true,
    configurable: true,
  });
});

// ── Helpers ────────────────────────────────────────────────────────────────

function renderToolbar(overrides: Partial<Parameters<typeof EditorToolbar>[0]> = {}) {
  const defaults = {
    pageTitle: "My Test Page",
    currentPageId: "page-1",
    pages: [],
    onSelectPage: vi.fn(),
    onCreatePage: vi.fn(),
    saveStatus: "clean" as const,
    lastSavedAt: null,
    lastBackupTime: null,
    isPublishing: false,
    canUndo: false,
    canRedo: false,
    historyCount: 0,
    onUndo: vi.fn(),
    onRedo: vi.fn(),
    onSave: vi.fn(),
    onPublish: vi.fn(),
    ...overrides,
  };
  render(<EditorToolbar {...defaults} />);
  return defaults;
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("EditorToolbar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useUIStore.setState({ isFullScreenPreview: false });
    useAuthStore.setState({ isAdmin: false, user: null });
  });

  describe("basic rendering", () => {
    it("renders PageSelector with the page title", () => {
      renderToolbar({ pageTitle: "Dance Studio" });
      expect(screen.getByTestId("page-selector")).toHaveTextContent("Dance Studio");
    });

    it("renders the Save button", () => {
      renderToolbar();
      expect(screen.getByRole("button", { name: /save/i })).toBeInTheDocument();
    });

    it("renders the Publish Changes button", () => {
      renderToolbar();
      expect(screen.getByRole("button", { name: /publish/i })).toBeInTheDocument();
    });

    it("renders the Undo button", () => {
      renderToolbar();
      expect(screen.getByTitle("Undo (Ctrl+Z)")).toBeInTheDocument();
    });

    it("renders the Redo button", () => {
      renderToolbar();
      expect(screen.getByTitle("Redo (Ctrl+Shift+Z)")).toBeInTheDocument();
    });

    it("renders the BackupIndicator stub", () => {
      renderToolbar();
      expect(screen.getByTestId("backup-indicator")).toBeInTheDocument();
    });
  });

  describe("save status messages", () => {
    it("shows 'Unsaved changes' when saveStatus is dirty", () => {
      renderToolbar({ saveStatus: "dirty" });
      expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    });

    it("shows 'Save failed' when saveStatus is error", () => {
      renderToolbar({ saveStatus: "error" });
      expect(screen.getByText("Save failed")).toBeInTheDocument();
    });

    it("shows saved time when saveStatus is clean and lastSavedAt is set", () => {
      const date = new Date(2024, 0, 1, 14, 30);
      renderToolbar({ saveStatus: "clean", lastSavedAt: date });
      expect(screen.getByText(/Saved/)).toBeInTheDocument();
    });
  });

  describe("button states", () => {
    it("disables Undo when canUndo is false", () => {
      renderToolbar({ canUndo: false });
      expect(screen.getByTitle("Undo (Ctrl+Z)")).toBeDisabled();
    });

    it("enables Undo when canUndo is true", () => {
      renderToolbar({ canUndo: true });
      expect(screen.getByTitle("Undo (Ctrl+Z)")).not.toBeDisabled();
    });

    it("disables Redo when canRedo is false", () => {
      renderToolbar({ canRedo: false });
      expect(screen.getByTitle("Redo (Ctrl+Shift+Z)")).toBeDisabled();
    });

    it("enables Redo when canRedo is true", () => {
      renderToolbar({ canRedo: true });
      expect(screen.getByTitle("Redo (Ctrl+Shift+Z)")).not.toBeDisabled();
    });

    it("disables Publish when isPublishing is true", () => {
      renderToolbar({ isPublishing: true });
      // The publish button is disabled when publishing
      const publishBtn = screen.getByRole("button", { name: /publish/i });
      expect(publishBtn).toBeDisabled();
    });
  });

  describe("history count badge", () => {
    it("shows history count badge when historyCount > 0", () => {
      renderToolbar({ historyCount: 5 });
      expect(screen.getByText("5")).toBeInTheDocument();
    });

    it("does not show history count badge when historyCount is 0", () => {
      renderToolbar({ historyCount: 0 });
      expect(screen.queryByText("0")).not.toBeInTheDocument();
    });
  });

  describe("callbacks", () => {
    it("calls onSave when Save button is clicked", async () => {
      const user = userEvent.setup();
      const { onSave } = renderToolbar();
      await user.click(screen.getByRole("button", { name: /save/i }));
      expect(onSave).toHaveBeenCalledOnce();
    });

    it("calls onPublish when Publish button is clicked", async () => {
      const user = userEvent.setup();
      const { onPublish } = renderToolbar();
      await user.click(screen.getByRole("button", { name: /publish/i }));
      expect(onPublish).toHaveBeenCalledOnce();
    });

    it("calls onUndo when Undo button is clicked (when enabled)", async () => {
      const user = userEvent.setup();
      const { onUndo } = renderToolbar({ canUndo: true });
      await user.click(screen.getByTitle("Undo (Ctrl+Z)"));
      expect(onUndo).toHaveBeenCalledOnce();
    });

    it("calls onRedo when Redo button is clicked (when enabled)", async () => {
      const user = userEvent.setup();
      const { onRedo } = renderToolbar({ canRedo: true });
      await user.click(screen.getByTitle("Redo (Ctrl+Shift+Z)"));
      expect(onRedo).toHaveBeenCalledOnce();
    });
  });

  describe("logout dialog", () => {
    it("shows Log out confirmation dialog when logout button is clicked", async () => {
      const user = userEvent.setup();
      renderToolbar();
      await user.click(screen.getByTitle("Log out"));
      expect(screen.getByText("Log out?")).toBeInTheDocument();
    });

    it("dismisses the dialog when Cancel is clicked", async () => {
      const user = userEvent.setup();
      renderToolbar();
      await user.click(screen.getByTitle("Log out"));
      await screen.findByText("Log out?");
      await user.click(screen.getByRole("button", { name: /^Cancel$/i }));
      expect(screen.queryByText("Log out?")).not.toBeInTheDocument();
    });
  });

  describe("useUIStore integration", () => {
    it("calls toggleFullScreenPreview on the store when fullscreen button is clicked", async () => {
      const user = userEvent.setup();
      renderToolbar();
      const before = useUIStore.getState().isFullScreenPreview;
      await user.click(screen.getByTitle("Full-screen preview (Esc to exit)"));
      expect(useUIStore.getState().isFullScreenPreview).toBe(!before);
    });
  });

  describe("role badge", () => {
    it("shows admin role when isAdmin is true and no page match", () => {
      useAuthStore.setState({ isAdmin: true });
      renderToolbar({ currentPageId: undefined, pages: [] });
      // Badge text comes from getRoleBadge — admin shows "admin" or "Admin"
      expect(screen.getByText(/admin/i)).toBeInTheDocument();
    });
  });
});
