/**
 * HtmlBlockEditor tests.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HtmlBlockEditor from "../HtmlBlockEditor";

// ── Helpers ────────────────────────────────────────────────────────────────

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <HtmlBlockEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("HtmlBlockEditor", () => {
  describe("rendering", () => {
    it("renders the security warning alert", () => {
      setup();
      expect(screen.getByText(/Only paste HTML from trusted sources/i)).toBeInTheDocument();
    });

    it("renders Title (optional) input", () => {
      setup();
      expect(screen.getByLabelText("Title (optional)")).toBeInTheDocument();
    });

    it("renders HTML Content textarea", () => {
      setup();
      expect(screen.getByLabelText("HTML Content")).toBeInTheDocument();
    });

    it("renders Content Alignment radio group with 4 options", () => {
      setup();
      const radios = screen.getAllByRole("radio");
      expect(radios.length).toBe(4);
    });

    it("shows existing title value", () => {
      setup({ title: "My Widget" });
      expect(screen.getByDisplayValue("My Widget")).toBeInTheDocument();
    });

    it("shows existing htmlContent value", () => {
      setup({ htmlContent: "<div>hello</div>" });
      expect(screen.getByDisplayValue("<div>hello</div>")).toBeInTheDocument();
    });

    it("renders alignment labels: Original, Left, Center, Right", () => {
      setup();
      expect(screen.getByText("Original")).toBeInTheDocument();
      expect(screen.getByText("Left")).toBeInTheDocument();
      expect(screen.getByText("Center")).toBeInTheDocument();
      expect(screen.getByText("Right")).toBeInTheDocument();
    });
  });

  describe("title editing", () => {
    it("calls onContentChange with updated title when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ title: "" });
      await user.type(screen.getByPlaceholderText("Section title"), "T");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ title: expect.stringContaining("T") }),
      );
    });
  });

  describe("html content editing", () => {
    it("calls onContentChange with updated htmlContent when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ htmlContent: "" });
      await user.type(screen.getByPlaceholderText("<div>Your HTML here...</div>"), "<");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ htmlContent: expect.stringContaining("<") }),
      );
    });
  });

  describe("alignment selection", () => {
    it("calls onContentChange with htmlBlockAlignment=left when Left radio is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ htmlBlockAlignment: "center" });
      // Click the label text (base-ui RadioGroup fires onValueChange(value, event))
      await user.click(screen.getByText("Left"));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ htmlBlockAlignment: "left" }),
      );
    });

    it("calls onContentChange with htmlBlockAlignment=none when Original radio is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ htmlBlockAlignment: "center" });
      await user.click(screen.getByText("Original"));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ htmlBlockAlignment: "none" }),
      );
    });
  });
});
