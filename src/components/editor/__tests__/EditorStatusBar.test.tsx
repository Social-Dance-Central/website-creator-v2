/**
 * EditorStatusBar tests — the four-state status strip (§2.2). Pure render + a
 * couple of action clicks; no mocks needed.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { EditorStatusBar } from "../EditorStatusBar";

const base = {
  unsavedCount: 0,
  historyCount: 0,
  onUndo: () => {},
  onSaveNow: () => {},
};

describe("EditorStatusBar", () => {
  describe("status text always states a number", () => {
    it("saving: 'Saving 3 changes…'", () => {
      render(<EditorStatusBar {...base} saveStatus="saving" unsavedCount={3} />);
      expect(screen.getByText("Saving 3 changes…")).toBeInTheDocument();
    });

    it("failed: 'Couldn't save 3 changes …' with a Retry action", () => {
      render(<EditorStatusBar {...base} saveStatus="error" unsavedCount={3} />);
      expect(screen.getByText(/Couldn't save 3 changes/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    });

    it("dirty: '3 unsaved changes' with Undo + Save now", () => {
      render(<EditorStatusBar {...base} saveStatus="dirty" unsavedCount={3} />);
      expect(screen.getByText("3 unsaved changes")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save now" })).toBeInTheDocument();
    });

    it("pluralises the singular ('1 unsaved change')", () => {
      render(<EditorStatusBar {...base} saveStatus="dirty" unsavedCount={1} />);
      expect(screen.getByText("1 unsaved change")).toBeInTheDocument();
    });

    it("clean: 'All changes saved' + 'History · N'", () => {
      render(<EditorStatusBar {...base} saveStatus="clean" historyCount={47} />);
      expect(screen.getByText("All changes saved")).toBeInTheDocument();
      expect(screen.getByText("History · 47")).toBeInTheDocument();
    });
  });

  describe("actions", () => {
    it("Undo and Save now call their handlers", () => {
      const onUndo = vi.fn();
      const onSaveNow = vi.fn();
      render(
        <EditorStatusBar {...base} saveStatus="dirty" unsavedCount={2} onUndo={onUndo} onSaveNow={onSaveNow} />,
      );
      fireEvent.click(screen.getByRole("button", { name: "Undo" }));
      fireEvent.click(screen.getByRole("button", { name: "Save now" }));
      expect(onUndo).toHaveBeenCalledOnce();
      expect(onSaveNow).toHaveBeenCalledOnce();
    });

    it("Retry calls onSaveNow", () => {
      const onSaveNow = vi.fn();
      render(<EditorStatusBar {...base} saveStatus="error" unsavedCount={1} onSaveNow={onSaveNow} />);
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));
      expect(onSaveNow).toHaveBeenCalledOnce();
    });
  });

  describe("a11y + dot", () => {
    it("is a polite live region when not failed", () => {
      render(<EditorStatusBar {...base} saveStatus="dirty" unsavedCount={1} />);
      expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    });

    it("escalates to assertive on failure", () => {
      render(<EditorStatusBar {...base} saveStatus="error" unsavedCount={1} />);
      expect(screen.getByRole("status")).toHaveAttribute("aria-live", "assertive");
    });

    it("uses chrome confirm/warn tokens for the dot", () => {
      const { rerender } = render(<EditorStatusBar {...base} saveStatus="clean" />);
      expect(document.querySelector(".bg-chrome-confirm")).toBeInTheDocument();
      rerender(<EditorStatusBar {...base} saveStatus="dirty" unsavedCount={1} />);
      expect(document.querySelector(".bg-chrome-warn")).toBeInTheDocument();
    });

    it("does NOT use the old hardcoded bg-green-500 / bg-amber-500", () => {
      const { container } = render(<EditorStatusBar {...base} saveStatus="clean" />);
      expect(container.querySelector(".bg-green-500, .bg-amber-500")).toBeNull();
    });
  });

  describe("keyboard shortcuts", () => {
    it("renders the shortcut labels + badges", () => {
      render(<EditorStatusBar {...base} saveStatus="clean" />);
      expect(screen.getByText("Save")).toBeInTheDocument();
      expect(screen.getByText("Redo")).toBeInTheDocument();
      expect(document.querySelectorAll("kbd").length).toBeGreaterThanOrEqual(3);
    });
  });

  // COLLAB MODE (C4c): `syncStatus` switches the left strip to a passive,
  // sync-based readout — no dirty/unsaved count.
  describe("collab mode (sync-based strip)", () => {
    it("renders 'Autosaved' when the collab status is synced", () => {
      render(<EditorStatusBar {...base} saveStatus="clean" syncStatus="synced" />);
      expect(screen.getByText("Autosaved")).toBeInTheDocument();
    });

    it("renders 'Offline — reconnecting' when the socket drops after first sync", () => {
      render(
        <EditorStatusBar
          {...base}
          saveStatus="clean"
          syncStatus="synced"
          connection="disconnected"
        />,
      );
      expect(screen.getByText("Offline — reconnecting")).toBeInTheDocument();
    });

    it("renders 'Saving…' while local edits are unsynced", () => {
      render(
        <EditorStatusBar {...base} saveStatus="clean" syncStatus="synced" pendingChanges={2} />,
      );
      expect(screen.getByText("Saving…")).toBeInTheDocument();
    });

    it("renders 'Not saved — retrying' when server persistence fails", () => {
      render(
        <EditorStatusBar {...base} saveStatus="clean" syncStatus="synced" saveHealth="error" />,
      );
      expect(screen.getByText("Not saved — retrying")).toBeInTheDocument();
    });

    it.each(["connecting", "idle"] as const)("renders 'Saving…' while %s", (syncStatus) => {
      render(<EditorStatusBar {...base} saveStatus="clean" syncStatus={syncStatus} />);
      expect(screen.getByText("Saving…")).toBeInTheDocument();
    });

    it("renders 'Offline — reconnecting' on error", () => {
      render(<EditorStatusBar {...base} saveStatus="clean" syncStatus="error" />);
      expect(screen.getByText("Offline — reconnecting")).toBeInTheDocument();
    });

    it("does not show the dirty/unsaved count even when saveStatus is dirty", () => {
      render(<EditorStatusBar {...base} saveStatus="dirty" unsavedCount={3} syncStatus="synced" />);
      expect(screen.queryByText("3 unsaved changes")).not.toBeInTheDocument();
      expect(screen.getByText("Autosaved")).toBeInTheDocument();
    });

    it("stays a polite live region", () => {
      render(<EditorStatusBar {...base} saveStatus="clean" syncStatus="synced" />);
      expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    });
  });
});
