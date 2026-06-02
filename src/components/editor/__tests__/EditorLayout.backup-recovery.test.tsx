/**
 * @file EditorLayout.backup-recovery.test.tsx
 * @description Integration test for the backup-recovery gate in EditorLayout —
 * the effect that decides whether to surface the "Unsaved Work Found" dialog.
 *
 * The real BackupRecoveryDialog is rendered so we assert the gate's decision
 * through actual UI. Everything heavy around it (toolbar, sidebar, preview,
 * collaborators, editor hooks, UI/auth stores) is mocked so the test stays
 * focused on the gate. `@/lib/backup` is mocked to control what backup exists
 * and whether it's considered newer than the saved version.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { createEditorStore } from "@/store/editor-store";
import type { BackupEntry } from "@/lib/backup";
import type { Page, Section } from "@/types";

// ── Mock surface ────────────────────────────────────────────────────────────

const { mockGetLatestBackup, mockIsBackupNewer, mockClearBackups } = vi.hoisted(
  () => ({
    mockGetLatestBackup: vi.fn(),
    mockIsBackupNewer: vi.fn(),
    mockClearBackups: vi.fn(),
  }),
);

vi.mock("@/lib/backup", () => ({
  getLatestBackup: mockGetLatestBackup,
  isBackupNewer: mockIsBackupNewer,
  clearBackups: mockClearBackups,
}));

vi.mock("@/store", () => ({
  useUIStore: () => ({
    isFullScreenPreview: false,
    toggleFullScreenPreview: vi.fn(),
    setActiveSectionId: vi.fn(),
    activeSectionId: null,
  }),
  useAuthStore: () => ({ user: null }),
}));

vi.mock("@/hooks/editor/use-page-crud", () => ({
  usePageCrud: () => ({ savePage: vi.fn() }),
}));

vi.mock("@/hooks/editor/use-export", () => ({
  useExport: () => ({
    startExport: vi.fn(),
    status: "idle",
    result: null,
    error: null,
    isExporting: false,
  }),
}));

vi.mock("@/hooks/editor/use-auto-backup", () => ({
  useAutoBackup: () => ({ lastBackupTime: null, isBackingUp: false, triggerBackup: vi.fn() }),
}));

vi.mock("@/hooks/editor/use-before-unload", () => ({ useBeforeUnload: vi.fn() }));
vi.mock("@/hooks/editor/use-keyboard-shortcuts", () => ({ useKeyboardShortcuts: vi.fn() }));

vi.mock("@/contexts/EditorLanguageContext", () => ({
  EditorLanguageProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock("../EditorToolbar", () => ({ EditorToolbar: () => <div data-testid="toolbar" /> }));
vi.mock("../EditorSidebar", () => ({ EditorSidebar: () => <div data-testid="sidebar" /> }));
vi.mock("../LivePreview", () => ({ LivePreview: () => <div data-testid="preview" /> }));
vi.mock("../EditorStatusBar", () => ({ EditorStatusBar: () => <div data-testid="status-bar" /> }));
vi.mock("../CollaboratorsDialog", () => ({ CollaboratorsDialog: () => <div data-testid="collaborators" /> }));

import { EditorLayout } from "../EditorLayout";

// ── Helpers ─────────────────────────────────────────────────────────────────

function makeSection(id: string, bio = ""): Section {
  return {
    id,
    type: "about",
    label: "About",
    show: true,
    sort_order: 0,
    layout: "card",
    content: { bio, image: "", image_alt: "" },
  } as unknown as Section;
}

function makePage(sections: Section[]): Page {
  return {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test Page",
    updated_at: "2026-06-02T00:00:00.000Z",
    sections,
  } as unknown as Page;
}

function makeBackup(sections: Section[]): BackupEntry {
  return {
    id: "backup_1",
    pageId: "page-1",
    timestamp: "2026-06-02T01:00:00.000Z",
    sectionCount: sections.length,
    sections,
  };
}

function renderLayout(page: Page) {
  const store = createEditorStore({ page });
  return render(
    <EditorLayout
      storeApi={store}
      pages={[]}
      onSelectPage={vi.fn()}
      onCreatePage={vi.fn()}
    />,
  );
}

const DIALOG_TITLE = /Unsaved Work Found/i;

// ── Tests ─────────────────────────────────────────────────────────────────

describe("EditorLayout — backup recovery gate", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows the recovery dialog when a newer backup differs from saved sections", () => {
    const page = makePage([makeSection("s1", "saved")]);
    mockGetLatestBackup.mockReturnValue(makeBackup([makeSection("s1", "edited in backup")]));
    mockIsBackupNewer.mockReturnValue(true);

    renderLayout(page);

    expect(screen.getByText(DIALOG_TITLE)).toBeInTheDocument();
  });

  it("does NOT show the dialog when the backup content matches saved sections (zero changes)", () => {
    const sections = [makeSection("s1", "identical")];
    const page = makePage(sections);
    // Same content, different array identity — must be compared by value, not reference.
    mockGetLatestBackup.mockReturnValue(makeBackup([makeSection("s1", "identical")]));
    mockIsBackupNewer.mockReturnValue(true);

    renderLayout(page);

    expect(screen.queryByText(DIALOG_TITLE)).not.toBeInTheDocument();
  });

  it("does NOT show the dialog when the backup is not newer than the saved version", () => {
    const page = makePage([makeSection("s1", "saved")]);
    mockGetLatestBackup.mockReturnValue(makeBackup([makeSection("s1", "older backup")]));
    mockIsBackupNewer.mockReturnValue(false);

    renderLayout(page);

    expect(screen.queryByText(DIALOG_TITLE)).not.toBeInTheDocument();
  });

  it("does NOT show the dialog when there is no backup at all", () => {
    const page = makePage([makeSection("s1", "saved")]);
    mockGetLatestBackup.mockReturnValue(null);

    renderLayout(page);

    expect(screen.queryByText(DIALOG_TITLE)).not.toBeInTheDocument();
  });
});
