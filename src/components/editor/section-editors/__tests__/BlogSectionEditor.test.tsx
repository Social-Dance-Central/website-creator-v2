/**
 * BlogSectionEditor tests.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import BlogSectionEditor from "../BlogSectionEditor";

// ── Helpers ────────────────────────────────────────────────────────────────

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <BlogSectionEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("BlogSectionEditor", () => {
  describe("rendering", () => {
    it("renders the Section Title input", () => {
      setup();
      expect(screen.getByLabelText("Section Title")).toBeInTheDocument();
    });

    it("renders the Display Mode select", () => {
      setup();
      expect(screen.getByText("Display Mode")).toBeInTheDocument();
    });

    it("renders the Number of Posts to Show input", () => {
      setup();
      expect(screen.getByLabelText("Number of Posts to Show")).toBeInTheDocument();
    });

    it("renders the Show 'View All' Link switch", () => {
      setup();
      expect(screen.getByRole("switch")).toBeInTheDocument();
    });

    it("renders the Blog tab info message", () => {
      setup();
      expect(screen.getByText(/Blog tab/i)).toBeInTheDocument();
    });

    it("shows existing title value", () => {
      setup({ title: "Latest News" });
      expect(screen.getByDisplayValue("Latest News")).toBeInTheDocument();
    });

    it("defaults post count to 6", () => {
      setup();
      expect(screen.getByDisplayValue("6")).toBeInTheDocument();
    });
  });

  describe("section title editing", () => {
    it("calls onContentChange with updated title when typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ title: "" });
      await user.type(screen.getByPlaceholderText("e.g. Latest News"), "N");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ title: expect.stringContaining("N") }),
      );
    });
  });

  describe("post count editing", () => {
    it("calls onContentChange with numeric postCount when changed", async () => {
      const { onContentChange } = setup({ postCount: 6 });
      const input = screen.getByLabelText("Number of Posts to Show");
      // Use fireEvent for number inputs to avoid multi-keystroke parsing issues
      const { fireEvent } = await import("@testing-library/react");
      fireEvent.change(input, { target: { value: "3" } });
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ postCount: 3 }),
      );
    });
  });

  describe("show view all toggle", () => {
    it("calls onContentChange with showViewAll=false when switch is toggled off", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ showViewAll: true });
      await user.click(screen.getByRole("switch"));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ showViewAll: false }),
      );
    });

    it("calls onContentChange with showViewAll=true when switch is toggled on", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ showViewAll: false });
      await user.click(screen.getByRole("switch"));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ showViewAll: true }),
      );
    });
  });
});
