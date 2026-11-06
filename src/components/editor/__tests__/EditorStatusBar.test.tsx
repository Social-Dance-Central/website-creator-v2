/**
 * EditorStatusBar tests — the passive collab sync strip plus the keyboard-shortcut
 * legend. Pure render; no mocks needed.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { EditorStatusBar } from "../EditorStatusBar";

describe("EditorStatusBar", () => {
  describe("sync strip", () => {
    it("renders 'Autosaved' when the collab status is synced", () => {
      render(<EditorStatusBar syncStatus="synced" />);
      expect(screen.getByText("Autosaved")).toBeInTheDocument();
    });

    it("renders 'Offline — reconnecting' when the socket drops after first sync", () => {
      render(<EditorStatusBar syncStatus="synced" connection="disconnected" />);
      expect(screen.getByText("Offline — reconnecting")).toBeInTheDocument();
    });

    it("renders 'Saving…' while local edits are unsynced", () => {
      render(<EditorStatusBar syncStatus="synced" pendingChanges={2} />);
      expect(screen.getByText("Saving…")).toBeInTheDocument();
    });

    it("renders 'Not saved — retrying' when server persistence fails", () => {
      render(<EditorStatusBar syncStatus="synced" saveHealth="error" />);
      expect(screen.getByText("Not saved — retrying")).toBeInTheDocument();
    });

    it.each(["connecting", "idle"] as const)("renders 'Saving…' while %s", (syncStatus) => {
      render(<EditorStatusBar syncStatus={syncStatus} />);
      expect(screen.getByText("Saving…")).toBeInTheDocument();
    });

    it("renders 'Offline — reconnecting' on error", () => {
      render(<EditorStatusBar syncStatus="error" />);
      expect(screen.getByText("Offline — reconnecting")).toBeInTheDocument();
    });

    it("is not a second live region (the toolbar's indicator announces sync changes once)", () => {
      const { container } = render(<EditorStatusBar syncStatus="synced" pendingChanges={1} />);
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(container.querySelector("[aria-live]")).toBeNull();
      expect(container.querySelector("[data-editor-sync-strip]")).toHaveTextContent("Saving…");
    });

    it("never shows a dirty/unsaved count", () => {
      render(<EditorStatusBar syncStatus="synced" pendingChanges={3} />);
      expect(screen.queryByText(/unsaved change/)).not.toBeInTheDocument();
    });
  });

  describe("keyboard shortcuts", () => {
    it("renders the undo/redo labels + badges", () => {
      render(<EditorStatusBar syncStatus="synced" />);
      expect(screen.getByText("Undo")).toBeInTheDocument();
      expect(screen.getByText("Redo")).toBeInTheDocument();
      expect([...document.querySelectorAll("kbd")].map((k) => k.textContent)).toEqual(["⌘Z", "⌘⇧Z"]);
    });

    it("does not advertise ⌘S: explicit save is retired and the key does nothing", () => {
      render(<EditorStatusBar syncStatus="synced" />);
      expect(screen.queryByText("Save")).not.toBeInTheDocument();
      expect(screen.queryByText("⌘S")).not.toBeInTheDocument();
    });
  });
});
