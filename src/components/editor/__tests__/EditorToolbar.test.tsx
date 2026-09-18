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
  PageSelector: ({ currentTitle, hasUnsavedChanges }: { currentTitle: string; hasUnsavedChanges: boolean }) => (
    <div data-testid="page-selector" data-unsaved={hasUnsavedChanges}>{currentTitle}</div>
  ),
}));

vi.mock("../PresenceStack", () => ({
  PresenceStack: ({ users }: { users: { id: string; name: string }[] }) => (
    <div data-testid="presence-stack">{users.map((u) => u.name).join(",")}</div>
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
      expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    });

    it("renders the Redo button", () => {
      renderToolbar();
      expect(screen.getByRole("button", { name: "Redo" })).toBeInTheDocument();
    });

    it("renders the BackupIndicator stub", () => {
      renderToolbar();
      expect(screen.getByTestId("backup-indicator")).toBeInTheDocument();
    });
  });

  // COLLAB MODE (Phase 1): passing `collabStatus` swaps the backup indicator +
  // dirty chrome for a passive "Synced" indicator that sits ALONGSIDE an explicit
  // Save button (which commits the draft to pages_v2 via /api/flush).
  describe("collab mode (Synced indicator + explicit Save)", () => {
    it("renders 'Synced' when collab is synced", () => {
      renderToolbar({ collabStatus: "synced" });
      expect(screen.getByText("Synced")).toBeInTheDocument();
    });

    it("renders an ENABLED Save button when a draft is dirty and fully synced", () => {
      renderToolbar({ collabStatus: "synced", draftDirty: true });
      expect(screen.getByRole("button", { name: /save/i })).toBeEnabled();
      expect(screen.getByText("Save")).toBeInTheDocument();
    });

    it("shows a DISABLED 'Saved' button when there is no unsaved draft", () => {
      renderToolbar({ collabStatus: "synced", draftDirty: false });
      expect(screen.getByRole("button", { name: /save/i })).toBeDisabled();
      expect(screen.getByText("Saved")).toBeInTheDocument();
    });

    it("disables Save when dirty but not fully synced (offline / pending)", () => {
      renderToolbar({ collabStatus: "synced", draftDirty: true, connection: "disconnected" });
      expect(screen.getByRole("button", { name: /save/i })).toBeDisabled();
    });

    it("shows a spinner + 'Saving' while an explicit save is in flight", () => {
      renderToolbar({ collabStatus: "synced", draftDirty: true, collabSaving: true });
      const save = screen.getByRole("button", { name: /save/i });
      expect(save).toBeDisabled();
      expect(screen.getByText("Saving")).toBeInTheDocument();
    });

    it("invokes onSave when the collab Save button is clicked", async () => {
      const user = userEvent.setup();
      const defaults = renderToolbar({ collabStatus: "synced", draftDirty: true });
      await user.click(screen.getByRole("button", { name: /save/i }));
      expect(defaults.onSave).toHaveBeenCalledTimes(1);
    });

    it("renders 'Offline — reconnecting' when the socket drops after first sync", () => {
      renderToolbar({ collabStatus: "synced", connection: "disconnected" });
      expect(screen.getByText("Offline — reconnecting")).toBeInTheDocument();
    });

    it("renders 'Syncing…' while local edits are unsynced", () => {
      renderToolbar({ collabStatus: "synced", pendingChanges: 4 });
      expect(screen.getByText("Syncing…")).toBeInTheDocument();
    });

    it.each(["connecting", "idle"] as const)("renders 'Syncing…' while %s", (collabStatus) => {
      renderToolbar({ collabStatus });
      expect(screen.getByText("Syncing…")).toBeInTheDocument();
    });

    it("renders 'Offline — reconnecting' on error", () => {
      renderToolbar({ collabStatus: "error" });
      expect(screen.getByText("Offline — reconnecting")).toBeInTheDocument();
    });

    it("hides the backup indicator and drops the dirty flag in collab mode", () => {
      renderToolbar({ collabStatus: "synced", saveStatus: "dirty" });
      expect(screen.queryByTestId("backup-indicator")).not.toBeInTheDocument();
      expect(screen.getByTestId("page-selector")).toHaveAttribute("data-unsaved", "false");
    });

    it("keeps the Publish button as an explicit action", () => {
      renderToolbar({ collabStatus: "synced" });
      expect(screen.getByRole("button", { name: /publish/i })).toBeInTheDocument();
    });

    it("still renders the Save button on the default (flag-off) path", () => {
      renderToolbar();
      expect(screen.getByRole("button", { name: /save/i })).toBeInTheDocument();
      expect(screen.getByTestId("backup-indicator")).toBeInTheDocument();
    });
  });

  // COLLAB MODE (Phase 2): a Rollback / "Discard unsaved changes" control sits
  // next to Save, enabled on the same predicate (an unsaved draft AND fully synced).
  describe("collab mode (Phase 2 Rollback / Discard)", () => {
    it("renders no Discard control without an onRollback handler", () => {
      renderToolbar({ collabStatus: "synced", draftDirty: true });
      expect(screen.queryByRole("button", { name: "Discard unsaved changes" })).not.toBeInTheDocument();
    });

    it("renders an ENABLED Discard button when a draft is dirty and fully synced", () => {
      renderToolbar({ collabStatus: "synced", draftDirty: true, onRollback: vi.fn() });
      expect(screen.getByRole("button", { name: "Discard unsaved changes" })).not.toBeDisabled();
    });

    it("disables Discard when there is no unsaved draft", () => {
      renderToolbar({ collabStatus: "synced", draftDirty: false, onRollback: vi.fn() });
      expect(screen.getByRole("button", { name: "Discard unsaved changes" })).toBeDisabled();
    });

    it("disables Discard when dirty but not fully synced (offline / pending)", () => {
      renderToolbar({ collabStatus: "synced", draftDirty: true, connection: "disconnected", onRollback: vi.fn() });
      expect(screen.getByRole("button", { name: "Discard unsaved changes" })).toBeDisabled();
    });

    it("shows a spinner while a rollback is in flight", () => {
      renderToolbar({ collabStatus: "synced", draftDirty: true, collabRollingBack: true, onRollback: vi.fn() });
      expect(screen.getByRole("button", { name: "Discard unsaved changes" })).toBeDisabled();
    });

    it("invokes onRollback when the Discard button is clicked", async () => {
      const user = userEvent.setup();
      const defaults = renderToolbar({ collabStatus: "synced", draftDirty: true, onRollback: vi.fn() });
      await user.click(screen.getByRole("button", { name: "Discard unsaved changes" }));
      expect(defaults.onRollback).toHaveBeenCalledTimes(1);
    });
  });

  // Collaborator presence (C4d): an avatar stack in collab mode only.
  describe("collaborator presence", () => {
    it("renders no presence UI on the default (flag-off) path", () => {
      renderToolbar();
      expect(screen.queryByTestId("presence-stack")).not.toBeInTheDocument();
    });

    it("renders no presence UI in collab mode when solo (no other collaborators)", () => {
      renderToolbar({ collabStatus: "synced", presence: [] });
      expect(screen.queryByTestId("presence-stack")).not.toBeInTheDocument();
    });

    it("renders the presence stack in collab mode with other collaborators", () => {
      renderToolbar({
        collabStatus: "synced",
        presence: [{ clientId: 1, id: "u1", name: "Alice", color: "#111111" }],
      });
      expect(screen.getByTestId("presence-stack")).toHaveTextContent("Alice");
    });
  });

  describe("save status is not duplicated in the toolbar", () => {
    it.each(["dirty", "saving", "error"] as const)("guards page switching while %s", (saveStatus) => {
      renderToolbar({ saveStatus });
      expect(screen.getByTestId("page-selector")).toHaveAttribute("data-unsaved", "true");
    });

    it("allows page switching without confirmation when clean", () => {
      renderToolbar();
      expect(screen.getByTestId("page-selector")).toHaveAttribute("data-unsaved", "false");
    });

    // The save-state readout now lives solely in the status bar (a single
    // aria-live region) plus the Save button's own spinner — the toolbar no
    // longer renders a "Unsaved changes" / "Saved …" / "Save failed" subtitle.
    it("does not render a save-status subtitle when dirty", () => {
      renderToolbar({ saveStatus: "dirty" });
      expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
    });

    it("does not render a save-status subtitle when error", () => {
      renderToolbar({ saveStatus: "error" });
      expect(screen.queryByText("Save failed")).not.toBeInTheDocument();
    });

    it("does not render a saved-time subtitle when clean", () => {
      const date = new Date(2024, 0, 1, 14, 30);
      renderToolbar({ saveStatus: "clean", lastSavedAt: date });
      expect(screen.queryByText(/Saved \d/)).not.toBeInTheDocument();
    });
  });

  describe("button states", () => {
    it("disables Undo when canUndo is false", () => {
      renderToolbar({ canUndo: false });
      expect(screen.getByRole("button", { name: "Undo" })).toBeDisabled();
    });

    it("enables Undo when canUndo is true", () => {
      renderToolbar({ canUndo: true });
      expect(screen.getByRole("button", { name: "Undo" })).not.toBeDisabled();
    });

    it("disables Redo when canRedo is false", () => {
      renderToolbar({ canRedo: false });
      expect(screen.getByRole("button", { name: "Redo" })).toBeDisabled();
    });

    it("enables Redo when canRedo is true", () => {
      renderToolbar({ canRedo: true });
      expect(screen.getByRole("button", { name: "Redo" })).not.toBeDisabled();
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
      await user.click(screen.getByRole("button", { name: "Undo" }));
      expect(onUndo).toHaveBeenCalledOnce();
    });

    it("calls onRedo when Redo button is clicked (when enabled)", async () => {
      const user = userEvent.setup();
      const { onRedo } = renderToolbar({ canRedo: true });
      await user.click(screen.getByRole("button", { name: "Redo" }));
      expect(onRedo).toHaveBeenCalledOnce();
    });
  });

  describe("logout dialog", () => {
    it("shows Log out confirmation dialog when logout button is clicked", async () => {
      const user = userEvent.setup();
      renderToolbar();
      await user.click(screen.getByRole("button", { name: /^Log out$/i }));
      expect(screen.getByText("Log out?")).toBeInTheDocument();
    });

    it("dismisses the dialog when Cancel is clicked", async () => {
      const user = userEvent.setup();
      renderToolbar();
      await user.click(screen.getByRole("button", { name: /^Log out$/i }));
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
      await user.click(screen.getByRole("button", { name: /full-screen preview/i }));
      expect(useUIStore.getState().isFullScreenPreview).toBe(!before);
    });
  });

  describe("role badge", () => {
    it("shows admin role when isAdmin is true and no page match", () => {
      useAuthStore.setState({ isAdmin: true });
      renderToolbar({ currentPageId: undefined, pages: [] });
      // Role text comes from RoleBadge — admin shows "Admin"
      expect(screen.getByText(/admin/i)).toBeInTheDocument();
    });
  });

  describe("dark-mode toggle (available to all)", () => {
    it("shows the light/dark toggle for non-admins", () => {
      useAuthStore.setState({ isAdmin: false });
      renderToolbar();
      expect(
        screen.getByRole("button", { name: /switch to (dark|light) mode/i }),
      ).toBeInTheDocument();
    });

    it("shows the light/dark toggle for admins", () => {
      useAuthStore.setState({ isAdmin: true });
      renderToolbar();
      expect(
        screen.getByRole("button", { name: /switch to (dark|light) mode/i }),
      ).toBeInTheDocument();
    });
  });
});
