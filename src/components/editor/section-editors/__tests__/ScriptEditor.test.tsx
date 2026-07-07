/**
 * ScriptEditor tests.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ScriptEditor from "../ScriptEditor";

// ── Helpers ────────────────────────────────────────────────────────────────

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <ScriptEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("ScriptEditor", () => {
  describe("rendering", () => {
    it("renders security warning alert", () => {
      setup();
      expect(screen.getByText(/Only add scripts from trusted sources/i)).toBeInTheDocument();
    });

    it("renders Script Code textarea", () => {
      setup();
      expect(screen.getByLabelText("Script Code")).toBeInTheDocument();
    });

    it("renders Content Alignment radio group with 4 options", () => {
      setup();
      expect(screen.getAllByRole("radio")).toHaveLength(4);
    });

    it("shows alignment labels: Original, Left, Center, Right", () => {
      setup();
      expect(screen.getByText("Original")).toBeInTheDocument();
      expect(screen.getByText("Left")).toBeInTheDocument();
      expect(screen.getByText("Center")).toBeInTheDocument();
      expect(screen.getByText("Right")).toBeInTheDocument();
    });

    it("shows existing scriptContent value", () => {
      setup({ scriptContent: "<script>alert(1)</script>" });
      expect(screen.getByDisplayValue("<script>alert(1)</script>")).toBeInTheDocument();
    });
  });

  describe("script content editing", () => {
    it("calls onContentChange with updated scriptContent when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ scriptContent: "" });
      await user.type(screen.getByPlaceholderText("<script>...</script>"), "x");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ scriptContent: expect.stringContaining("x") }),
      );
    });
  });

  describe("alignment selection", () => {
    it("calls onContentChange with scriptAlignment=left when Left is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ scriptAlignment: "center" });
      await user.click(screen.getByText("Left"));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ scriptAlignment: "left" }),
      );
    });

    it("calls onContentChange with scriptAlignment=right when Right is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ scriptAlignment: "center" });
      await user.click(screen.getByText("Right"));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ scriptAlignment: "right" }),
      );
    });
  });
});
