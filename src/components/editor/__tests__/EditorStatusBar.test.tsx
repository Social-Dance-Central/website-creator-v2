/**
 * EditorStatusBar tests — mostly pure render, no mocks needed.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { EditorStatusBar } from "../EditorStatusBar";

// ── Tests ──────────────────────────────────────────────────────────────────

describe("EditorStatusBar", () => {
  describe("status text", () => {
    it("shows 'Saving…' when saveStatus is saving", () => {
      render(<EditorStatusBar saveStatus="saving" lastSavedAt={null} />);
      expect(screen.getByText("Saving…")).toBeInTheDocument();
    });

    it("shows 'Save failed' when saveStatus is error", () => {
      render(<EditorStatusBar saveStatus="error" lastSavedAt={null} />);
      expect(screen.getByText("Save failed")).toBeInTheDocument();
    });

    it("shows 'Unsaved changes' when saveStatus is dirty", () => {
      render(<EditorStatusBar saveStatus="dirty" lastSavedAt={null} />);
      expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    });

    it("shows 'All changes saved' when saveStatus is clean with no lastSavedAt", () => {
      render(<EditorStatusBar saveStatus="clean" lastSavedAt={null} />);
      expect(screen.getByText("All changes saved")).toBeInTheDocument();
    });

    it("shows 'Saved HH:MM' when saveStatus is clean with a lastSavedAt date", () => {
      const date = new Date(2024, 0, 1, 14, 30);
      render(<EditorStatusBar saveStatus="clean" lastSavedAt={date} />);
      expect(screen.getByText(/^Saved /)).toBeInTheDocument();
    });
  });

  describe("keyboard shortcuts", () => {
    it("shows the Save shortcut label", () => {
      render(<EditorStatusBar saveStatus="clean" lastSavedAt={null} />);
      expect(screen.getByText("Save")).toBeInTheDocument();
    });

    it("shows the Undo shortcut label", () => {
      render(<EditorStatusBar saveStatus="clean" lastSavedAt={null} />);
      expect(screen.getByText("Undo")).toBeInTheDocument();
    });

    it("shows the Redo shortcut label", () => {
      render(<EditorStatusBar saveStatus="clean" lastSavedAt={null} />);
      expect(screen.getByText("Redo")).toBeInTheDocument();
    });

    it("renders keyboard shortcut badges", () => {
      render(<EditorStatusBar saveStatus="clean" lastSavedAt={null} />);
      const kbds = document.querySelectorAll("kbd");
      expect(kbds.length).toBeGreaterThanOrEqual(3);
    });
  });

  describe("status indicator dot", () => {
    it("renders a status dot element", () => {
      render(<EditorStatusBar saveStatus="clean" lastSavedAt={null} />);
      // The dot is a span with rounded-full class
      const dot = document.querySelector(".rounded-full");
      expect(dot).toBeInTheDocument();
    });

    it("applies the danger token for error status", () => {
      render(<EditorStatusBar saveStatus="error" lastSavedAt={null} />);
      const dot = document.querySelector(".bg-chrome-danger");
      expect(dot).toBeInTheDocument();
    });

    it("applies the success token for clean status", () => {
      render(<EditorStatusBar saveStatus="clean" lastSavedAt={null} />);
      const dot = document.querySelector(".bg-chrome-success");
      expect(dot).toBeInTheDocument();
    });

    it("applies the warning token for dirty status", () => {
      render(<EditorStatusBar saveStatus="dirty" lastSavedAt={null} />);
      const dot = document.querySelector(".bg-chrome-warning");
      expect(dot).toBeInTheDocument();
    });
  });
});
