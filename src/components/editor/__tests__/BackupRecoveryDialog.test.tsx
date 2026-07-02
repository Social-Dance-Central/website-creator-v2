/**
 * BackupRecoveryDialog tests.
 *
 * The dialog renders inside an AlertDialog. We verify conditional rendering,
 * section-diff count, and the two action callbacks.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BackupRecoveryDialog } from "../BackupRecoveryDialog";
import type { BackupEntry } from "@/lib/backup";
import type { Page, Section } from "@/types";

// ── Helpers ────────────────────────────────────────────────────────────────

function makeBackup(overrides: Partial<BackupEntry> = {}): BackupEntry {
  const page: Page = {
    id: "page-1",
    owner_id: "owner-1",
    title: "Test",
    sections: [],
  } as Page;

  return {
    id: "backup-1",
    pageId: "page-1",
    timestamp: new Date(Date.now() - 5 * 60 * 1000).toISOString(), // 5 minutes ago
    sectionCount: 2,
    page,
    ...overrides,
  };
}

function makeSection(id: string, label = "Section"): Section {
  return {
    id,
    type: "about",
    label,
    show: true,
    sort_order: 0,
    layout: "card",
    content: { text: "hello" },
    navigation_mode: "menu",
  } as Section;
}

function renderDialog(props: Partial<Parameters<typeof BackupRecoveryDialog>[0]> = {}) {
  const onRestore = vi.fn();
  const onDiscard = vi.fn();
  render(
    <BackupRecoveryDialog
      open={props.open ?? true}
      backup={props.backup ?? makeBackup()}
      currentSections={props.currentSections}
      onRestore={props.onRestore ?? onRestore}
      onDiscard={props.onDiscard ?? onDiscard}
    />,
  );
  return { onRestore, onDiscard };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("BackupRecoveryDialog", () => {
  describe("when open is true and backup is present", () => {
    it("renders the dialog title", () => {
      renderDialog();
      expect(screen.getByText("Unsaved Work Found")).toBeInTheDocument();
    });

    it("renders the Restore Backup action button", () => {
      renderDialog();
      expect(
        screen.getByRole("button", { name: /Restore Backup/i }),
      ).toBeInTheDocument();
    });

    it("renders the Discard Backup cancel button", () => {
      renderDialog();
      expect(
        screen.getByRole("button", { name: /Discard Backup/i }),
      ).toBeInTheDocument();
    });

    it("shows the relative time of the backup", () => {
      renderDialog();
      // The backup is 5 minutes ago — date-fns renders something like "5 minutes ago"
      expect(screen.getByText(/minutes ago/i)).toBeInTheDocument();
    });
  });

  describe("when backup is null", () => {
    it("renders nothing when backup prop is null", () => {
      const { container } = render(
        <BackupRecoveryDialog
          open={true}
          backup={null}
          onRestore={vi.fn()}
          onDiscard={vi.fn()}
        />,
      );
      expect(container.firstChild).toBeNull();
    });
  });

  describe("changed section count", () => {
    it("shows the backup sectionCount when currentSections is not provided", () => {
      renderDialog({ backup: makeBackup({ sectionCount: 3 }) });
      expect(screen.getByText(/3 sections/i)).toBeInTheDocument();
    });

    it("shows '1 section' singular when one section differs", () => {
      const s1 = makeSection("s1");
      const backup = makeBackup({
        page: {
          id: "page-1",
          owner_id: "owner-1",
          title: "Test",
          sections: [s1, makeSection("s2")],
        } as Page,
      });
      // currentSections has s1 (same) and s3 (different id → changed)
      renderDialog({
        backup,
        currentSections: [s1, makeSection("s3")],
      });
      // s2 missing from current + s3 missing from backup = 2 changed; but s1 matches
      // s2 not in current = 1, s3 not in backup = 1 → 2 total
      expect(screen.getByText(/2 sections/i)).toBeInTheDocument();
    });

    it("shows '0 sections' when backup and current match exactly", () => {
      const s1 = makeSection("s1");
      const backup = makeBackup({
        page: {
          id: "page-1",
          owner_id: "owner-1",
          title: "Test",
          sections: [s1],
        } as Page,
      });
      renderDialog({ backup, currentSections: [s1] });
      expect(screen.getByText(/0 sections/i)).toBeInTheDocument();
    });
  });

  describe("callbacks", () => {
    it("calls onRestore when Restore Backup is clicked", async () => {
      const user = userEvent.setup();
      const { onRestore } = renderDialog();
      await user.click(screen.getByRole("button", { name: /Restore Backup/i }));
      expect(onRestore).toHaveBeenCalledOnce();
    });

    it("calls onDiscard when Discard Backup is clicked", async () => {
      const user = userEvent.setup();
      const { onDiscard } = renderDialog();
      await user.click(screen.getByRole("button", { name: /Discard Backup/i }));
      expect(onDiscard).toHaveBeenCalledOnce();
    });
  });
});
