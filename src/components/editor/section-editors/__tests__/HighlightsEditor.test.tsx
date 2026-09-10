/**
 * HighlightsEditor tests.
 *
 * Mocks: RichTextEditor (avoids tiptap), iconUtils (large icon registry).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import HighlightsEditor from "../HighlightsEditor";

// ── Mocks ──────────────────────────────────────────────────────────────────

vi.mock("@/components/editor/shared/RichTextEditor", () => ({
  RichTextEditor: ({
    onChange,
    placeholder,
  }: {
    content: string;
    onChange: (v: string) => void;
    placeholder?: string;
    minHeight?: string;
  }) => (
    <textarea
      data-testid="rich-text-editor"
      placeholder={placeholder}
      onChange={(e) => { onChange(e.target.value); }}
    />
  ),
}));

vi.mock("@/components/editor/shared/iconUtils", () => ({
  AVAILABLE_ICONS: [
    { name: "sparkles", icon: () => <svg data-testid="icon-sparkles" /> },
    { name: "star", icon: () => <svg data-testid="icon-star" /> },
  ],
  getIconComponent: () => () => <svg data-testid="icon-default" />,
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <HighlightsEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("HighlightsEditor", () => {
  describe("initial render", () => {
    it("renders Display Style label", () => {
      setup();
      expect(screen.getByText("Display Style")).toBeInTheDocument();
    });

    it("renders Alignment label", () => {
      setup();
      expect(screen.getByText("Alignment")).toBeInTheDocument();
    });

    it("renders Highlights label with Add Highlight button", () => {
      setup();
      expect(screen.getByText("Highlights")).toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: /Add Highlight/i }),
      ).toBeInTheDocument();
    });

    it("shows empty state message when no highlights exist", () => {
      setup({ highlights: [] });
      expect(
        screen.getByText(/No highlights yet/i),
      ).toBeInTheDocument();
    });

    it("renders a RichTextEditor for each highlight", () => {
      setup({
        highlights: [
          { text: "<p>Live DJ</p>", icon: "sparkles" },
          { text: "<p>Free entry</p>", icon: "star" },
        ],
      });
      const editors = screen.getAllByTestId("rich-text-editor");
      expect(editors).toHaveLength(2);
    });
  });

  describe("adding highlights", () => {
    it("calls onContentChange with a new highlight when Add Highlight is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ highlights: [] });
      await user.click(screen.getByRole("button", { name: /Add Highlight/i }));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({
          highlights: expect.arrayContaining([
            expect.objectContaining({ text: "", icon: "sparkles" }),
          ]),
        }),
      );
    });
  });

  describe("removing highlights", () => {
    it("calls onContentChange without the removed highlight when trash is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        highlights: [{ text: "<p>Live DJ</p>", icon: "sparkles" }],
      });
      const trashBtns = screen.getAllByRole("button").filter((b) =>
        b.classList.contains("text-chrome-danger"),
      );
      await user.click(trashBtns[0]!);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ highlights: [] }),
      );
    });
  });

  describe("updating highlight text", () => {
    it("calls onContentChange with updated text when RichTextEditor changes", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        highlights: [{ text: "", icon: "sparkles" }],
      });
      const editor = screen.getByTestId("rich-text-editor");
      await user.type(editor, "New highlight text");
      await waitFor(() => {
        expect(onContentChange).toHaveBeenCalledWith(
          expect.objectContaining({
            highlights: expect.arrayContaining([
              expect.objectContaining({ text: expect.stringContaining("N") }),
            ]),
          }),
        );
      });
    });
  });

  describe("display mode toggle", () => {
    it("calls onContentChange when Grid toggle is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ highlightsDisplayMode: "lines" });
      // Display Style is a ChromeSegmented (role="radio" options).
      await user.click(screen.getByRole("radio", { name: "Grid" }));
      await waitFor(() => {
        expect(onContentChange).toHaveBeenCalledWith(
          expect.objectContaining({ highlightsDisplayMode: "grid" }),
        );
      });
    });
  });
});
