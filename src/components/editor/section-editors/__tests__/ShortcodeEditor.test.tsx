/**
 * ShortcodeEditor tests.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ShortcodeEditor from "../ShortcodeEditor";

// ── Helpers ────────────────────────────────────────────────────────────────

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <ShortcodeEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("ShortcodeEditor", () => {
  describe("rendering", () => {
    it("renders security warning alert", () => {
      setup();
      expect(screen.getByText(/Only paste shortcodes from trusted sources/i)).toBeInTheDocument();
    });

    it("renders Shortcode / Embed Code textarea", () => {
      setup();
      expect(screen.getByLabelText("Shortcode / Embed Code")).toBeInTheDocument();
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

    it("shows existing shortcodeContent value", () => {
      setup({ shortcodeContent: "[gallery id=1]" });
      expect(screen.getByDisplayValue("[gallery id=1]")).toBeInTheDocument();
    });
  });

  describe("shortcode content editing", () => {
    it("calls onContentChange with updated shortcodeContent when typed", () => {
      const { onContentChange } = setup({ shortcodeContent: "" });
      // "[" is a special char for userEvent key descriptors — use fireEvent instead
      fireEvent.change(
        screen.getByPlaceholderText("Paste your shortcode or embed code here..."),
        { target: { value: "[gallery id=1]" } },
      );
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ shortcodeContent: "[gallery id=1]" }),
      );
    });
  });

  describe("alignment selection", () => {
    it("calls onContentChange with shortcodeAlignment=left when Left is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ shortcodeAlignment: "center" });
      await user.click(screen.getByText("Left"));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ shortcodeAlignment: "left" }),
      );
    });

    it("calls onContentChange with shortcodeAlignment=right when Right is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ shortcodeAlignment: "center" });
      await user.click(screen.getByText("Right"));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ shortcodeAlignment: "right" }),
      );
    });

    it("calls onContentChange with shortcodeAlignment=none when Original is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ shortcodeAlignment: "center" });
      await user.click(screen.getByText("Original"));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ shortcodeAlignment: "none" }),
      );
    });
  });
});
