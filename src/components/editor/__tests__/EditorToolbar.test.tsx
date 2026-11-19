/**
 * EditorToolbar tests.
 *
 * Mocks: PageSelector, PresenceStack, @/lib/supabase/client.
 * Drives useUIStore / useAuthStore via setState (real zustand stores).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EditorToolbar } from "../EditorToolbar";
import { useUIStore, useAuthStore } from "@/store";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("../PageSelector", () => ({
  PageSelector: ({ currentTitle }: { currentTitle: string }) => (
    <div data-testid="page-selector">{currentTitle}</div>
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
    collabStatus: "synced" as const,
    isPublishing: false,
    canUndo: false,
    canRedo: false,
    historyCount: 0,
    onUndo: vi.fn(),
    onRedo: vi.fn(),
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

  });

  // The doc syncs continuously, so a passive sync-status indicator stands in for Save.
  describe("sync indicator (there is no Save button)", () => {
    it("renders 'Autosaved' and no Save button when collab is synced", () => {
      renderToolbar({ collabStatus: "synced" });
      expect(screen.getByText("Autosaved")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /save/i })).not.toBeInTheDocument();
    });

    it("renders 'Offline — reconnecting' when the socket drops after first sync", () => {
      renderToolbar({ collabStatus: "synced", connection: "disconnected" });
      expect(within(screen.getByRole("status")).getByText("Offline — reconnecting")).toBeInTheDocument();
    });

    it("renders 'Saving…' while local edits are unsynced", () => {
      renderToolbar({ collabStatus: "synced", pendingChanges: 4 });
      expect(screen.getByText("Saving…")).toBeInTheDocument();
    });

    it.each(["connecting", "idle"] as const)("renders 'Saving…' while %s", (collabStatus) => {
      renderToolbar({ collabStatus });
      expect(screen.getByText("Saving…")).toBeInTheDocument();
    });

    it("renders 'Offline — reconnecting' on error", () => {
      renderToolbar({ collabStatus: "error" });
      expect(within(screen.getByRole("status")).getByText("Offline — reconnecting")).toBeInTheDocument();
    });

    it("keeps the label text inside the live region at every width (visually hidden below sm, not display:none)", () => {
      renderToolbar({ collabStatus: "synced", pendingChanges: 4 });
      const status = screen.getByRole("status");
      const label = screen.getByText("Saving…");
      expect(status).toContainElement(label);
      expect(label.className).toContain("sr-only");
      expect(label.className).toContain("sm:not-sr-only");
      expect(label.className.split(/\s+/)).not.toContain("hidden");
    });

    it("keeps the Publish button as the one explicit action", () => {
      renderToolbar({ collabStatus: "synced" });
      expect(screen.getByRole("button", { name: /publish/i })).toBeInTheDocument();
    });

  });

  // Collaborator presence (C4d): an avatar stack when others are on the page.
  describe("collaborator presence", () => {
    it("renders no presence UI before any presence is known", () => {
      renderToolbar();
      expect(screen.queryByTestId("presence-stack")).not.toBeInTheDocument();
    });

    it("renders no presence UI when solo (no other collaborators)", () => {
      renderToolbar({ collabStatus: "synced", presence: [] });
      expect(screen.queryByTestId("presence-stack")).not.toBeInTheDocument();
    });

    it("renders the presence stack with other collaborators", () => {
      renderToolbar({
        collabStatus: "synced",
        presence: [{ clientId: 1, id: "u1", name: "Alice", color: "#111111" }],
      });
      expect(screen.getByTestId("presence-stack")).toHaveTextContent("Alice");
    });
  });

  describe("no explicit Save", () => {
    it("has no Save button and no backup indicator", () => {
      renderToolbar();
      expect(screen.queryByRole("button", { name: /^save$/i })).not.toBeInTheDocument();
      expect(screen.queryByText(/backed up|no local backup/i)).not.toBeInTheDocument();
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

    it("forgets the festival organizer sessions on logout, and nothing else", async () => {
      localStorage.clear();
      localStorage.setItem("sdc-organizer-session:one.supabase.co", JSON.stringify({ accessToken: "a", refreshToken: "r", expiresAt: 1, email: "o@x.test" }));
      localStorage.setItem("sdc-organizer-session:two.supabase.co", JSON.stringify({ accessToken: "b", refreshToken: "r", expiresAt: 1, email: "o@x.test" }));
      localStorage.setItem("editor-locale", "es");
      const user = userEvent.setup();
      renderToolbar();
      await user.click(screen.getByRole("button", { name: /^Log out$/i }));
      await screen.findByText("Log out?");
      const confirm = screen.getAllByRole("button", { name: /^Log out$/i }).at(-1);
      if (!confirm) throw new Error("no confirm button");
      await user.click(confirm);
      await vi.waitFor(() => { expect(window.location.href).toBe("/sign-in"); });
      expect(localStorage.getItem("sdc-organizer-session:one.supabase.co")).toBeNull();
      expect(localStorage.getItem("sdc-organizer-session:two.supabase.co")).toBeNull();
      expect(localStorage.getItem("editor-locale")).toBe("es");
      localStorage.clear();
    });
  });

  describe("phone sync-problem bar", () => {
    const bar = () => document.querySelector("[data-sync-problem-bar]");

    it("shows the full message in a bar when offline", () => {
      renderToolbar({ collabStatus: "synced", connection: "disconnected" });
      expect(bar()).toHaveTextContent("Offline — reconnecting");
      // Visual duplicate only: the status region is the one live announcement.
      expect(bar()).toHaveAttribute("aria-hidden", "true");
    });

    it("shows the bar when saving to the server fails", () => {
      renderToolbar({ collabStatus: "synced", saveHealth: "error" });
      expect(bar()).not.toBeNull();
    });

    it("shows no bar while syncing normally", () => {
      renderToolbar({ collabStatus: "synced" });
      expect(bar()).toBeNull();
      renderToolbar({ collabStatus: "synced", pendingChanges: 3 });
      expect(bar()).toBeNull();
    });
  });

  describe("editor panel button (below the desktop breakpoint)", () => {
    it("is absent on desktop, where no toggle is passed", () => {
      renderToolbar();
      expect(screen.queryByRole("button", { name: /editor panel/i })).not.toBeInTheDocument();
    });

    it("toggles the bottom-sheet panel and reflects its state", async () => {
      const user = userEvent.setup();
      const onToggleEditorPanel = vi.fn();
      renderToolbar({ onToggleEditorPanel, editorPanelOpen: false });
      const open = screen.getByRole("button", { name: "Open editor panel" });
      expect(open).toHaveAttribute("aria-expanded", "false");
      await user.click(open);
      expect(onToggleEditorPanel).toHaveBeenCalledTimes(1);
    });

    it("labels the button Close while the panel is open", () => {
      renderToolbar({ onToggleEditorPanel: vi.fn(), editorPanelOpen: true });
      expect(screen.getByRole("button", { name: "Close editor panel" })).toHaveAttribute("aria-expanded", "true");
    });
  });

  describe("phone overflow menu", () => {
    // jsdom has no layout, so both the desktop buttons (hidden below sm) and the
    // "More actions" menu (hidden from sm up) are in the DOM: drive the menu directly.
    it("offers full-screen preview, theme, language and log out", async () => {
      const user = userEvent.setup();
      renderToolbar();
      await user.click(screen.getByRole("button", { name: /^More actions$/i }));
      const menu = await screen.findByRole("menu");
      expect(within(menu).getByRole("menuitem", { name: /full-screen preview/i })).toBeInTheDocument();
      expect(within(menu).getByRole("menuitem", { name: /switch to (dark|light) mode/i })).toBeInTheDocument();
      expect(within(menu).getByRole("menuitemradio", { name: /english/i })).toBeInTheDocument();
      expect(within(menu).getByRole("menuitem", { name: /^Log out$/i })).toBeInTheDocument();
    });

    it("toggles the full-screen preview from the menu", async () => {
      const user = userEvent.setup();
      renderToolbar();
      const before = useUIStore.getState().isFullScreenPreview;
      await user.click(screen.getByRole("button", { name: /^More actions$/i }));
      await user.click(await screen.findByRole("menuitem", { name: /full-screen preview/i }));
      expect(useUIStore.getState().isFullScreenPreview).toBe(!before);
    });

    it("opens the same Log out confirmation from the menu", async () => {
      const user = userEvent.setup();
      renderToolbar();
      await user.click(screen.getByRole("button", { name: /^More actions$/i }));
      await user.click(await screen.findByRole("menuitem", { name: /^Log out$/i }));
      expect(await screen.findByText("Log out?")).toBeInTheDocument();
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
