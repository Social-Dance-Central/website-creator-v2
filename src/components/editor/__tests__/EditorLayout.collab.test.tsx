/**
 * EditorLayout — Phase 2 presence-gated confirm (FLAG ON / collab).
 *
 * The "Shared-doc safety" rule: Save commits everyone's synced edits and Rollback
 * discards everyone's unsaved edits, so when OTHER collaborators are actively
 * present (`presence.length > 0`) both actions must go through a confirm dialog;
 * editing alone acts immediately. This is wired in EditorLayout (so it also covers
 * the Cmd-S keyboard path), which is what this suite exercises.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

// Flag ON so createYjsEditorStore() yields a store with a `.collab` slice.
vi.mock("@/lib/editor/yjs/flag", () => ({ YJS_EDITOR_ENABLED: true }));

// The Y.Doc store imports the provider transitively; mock it so no socket opens.
vi.mock("@hocuspocus/provider", () => {
  class HocuspocusProvider {
    synced = false;
    destroy = vi.fn();
  }
  return { HocuspocusProvider };
});

const { mockHandleCollabSave, mockHandleCollabRollback, keyboardOnSave } = vi.hoisted(() => ({
  mockHandleCollabSave: vi.fn(),
  mockHandleCollabRollback: vi.fn(),
  keyboardOnSave: { current: undefined as undefined | (() => void) },
}));

vi.mock("@/hooks/editor/use-editor-publish", () => ({
  useEditorPublish: () => ({
    handlePublish: vi.fn(),
    isPublishing: false,
    handleCollabSave: mockHandleCollabSave,
    isSavingDraft: false,
    handleCollabRollback: mockHandleCollabRollback,
    isRollingBack: false,
    isMonitoringPaused: false,
    exportError: null,
    checkAgain: vi.fn(),
  }),
}));
vi.mock("@/hooks/editor/use-page-crud", () => ({
  usePageCrud: () => ({ savePage: vi.fn().mockResolvedValue(true) }),
}));
vi.mock("@/hooks/editor/use-autosave", () => ({ useAutosave: vi.fn() }));
vi.mock("@/hooks/editor/use-backup-recovery", () => ({
  useBackupRecovery: () => ({ backup: null, handleRestore: vi.fn(), handleDiscard: vi.fn() }),
}));
vi.mock("@/hooks/editor/use-before-unload", () => ({ useBeforeUnload: vi.fn() }));
vi.mock("@/hooks/editor/use-keyboard-shortcuts", () => ({
  // Capture the onSave option so the test can exercise the Cmd-S path directly.
  useKeyboardShortcuts: (_store: unknown, opts: { onSave: () => void }) => {
    keyboardOnSave.current = opts.onSave;
  },
}));
vi.mock("@/hooks/editor/use-auto-backup", () => ({
  useAutoBackup: () => ({ lastBackupTime: null, triggerBackup: vi.fn() }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

// Child mocks — a lightweight toolbar exposing the Save + Discard actions.
vi.mock("@/components/editor/EditorToolbar", () => ({
  EditorToolbar: (props: { onSave: () => void; onRollback?: () => void }) => (
    <div data-testid="editor-toolbar">
      <button onClick={props.onSave}>Save</button>
      {props.onRollback && <button onClick={props.onRollback}>Discard</button>}
    </div>
  ),
}));
vi.mock("@/components/editor/EditorSidebar", () => ({ EditorSidebar: () => <div /> }));
vi.mock("@/components/editor/LivePreview", () => ({ LivePreview: () => <div /> }));
vi.mock("@/components/editor/EditorStatusBar", () => ({ EditorStatusBar: () => <div /> }));
vi.mock("@/components/editor/SaveRecovery", () => ({ SaveRecovery: () => null }));
vi.mock("@/components/editor/BackupRecoveryDialog", () => ({ BackupRecoveryDialog: () => null }));
vi.mock("@/components/editor/AddSectionDialog", () => ({ AddSectionDialog: () => null }));
vi.mock("@/components/editor/EditorErrorBoundary", () => ({
  EditorErrorBoundary: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

import { EditorLayout } from "../EditorLayout";
import { createYjsEditorStore } from "@/store/editor-store.yjs";
import { getCollabStore } from "@/store/editor-store.shared";
import type { Page } from "@/types";
import type { PresenceUser } from "@/store/editor-store.shared";

const OTHER: PresenceUser = { id: "peer-1", clientId: 1, name: "Ada", color: "#22c55e" };

function renderCollabLayout(presence: PresenceUser[]) {
  const store = createYjsEditorStore();
  store.getState().setPage({ id: "p", owner_id: "owner", title: "Page", sections: [] } as unknown as Page);
  getCollabStore(store)!.setState({ status: "synced", synced: true, authorityEpoch: 1, connection: "connected", draftDirty: true, presence });
  render(
    <EditorLayout storeApi={store} pages={[]} onSelectPage={vi.fn()} onCreatePage={vi.fn()} />,
  );
  return store;
}

beforeEach(() => {
  vi.clearAllMocks();
  keyboardOnSave.current = undefined;
});

describe("EditorLayout — presence-gated Save/Rollback confirm (collab)", () => {
  it("Save with other collaborators present opens a confirm dialog before acting", async () => {
    const user = userEvent.setup();
    renderCollabLayout([OTHER]);

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByText("Save for everyone?")).toBeInTheDocument();
    expect(mockHandleCollabSave).not.toHaveBeenCalled();

    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Save" }));
    expect(mockHandleCollabSave).toHaveBeenCalledTimes(1);
  });

  it("Save while editing alone acts immediately without a dialog", async () => {
    const user = userEvent.setup();
    renderCollabLayout([]);

    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(mockHandleCollabSave).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Save for everyone?")).not.toBeInTheDocument();
  });

  it("Rollback with other collaborators present opens a confirm dialog before acting", async () => {
    const user = userEvent.setup();
    renderCollabLayout([OTHER]);

    await user.click(screen.getByRole("button", { name: "Discard" }));

    expect(await screen.findByText("Discard unsaved changes?")).toBeInTheDocument();
    expect(mockHandleCollabRollback).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(mockHandleCollabRollback).toHaveBeenCalledTimes(1);
  });

  it("Rollback while editing alone acts immediately without a dialog", async () => {
    const user = userEvent.setup();
    renderCollabLayout([]);

    await user.click(screen.getByRole("button", { name: "Discard" }));

    expect(mockHandleCollabRollback).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Discard unsaved changes?")).not.toBeInTheDocument();
  });

  it("the Cmd-S keyboard path is presence-gated too (dialog when others present)", async () => {
    renderCollabLayout([OTHER]);

    expect(keyboardOnSave.current).toBeDefined();
    keyboardOnSave.current!();

    expect(await screen.findByText("Save for everyone?")).toBeInTheDocument();
    expect(mockHandleCollabSave).not.toHaveBeenCalled();
  });
});
