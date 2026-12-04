/**
 * ImageSectionEditor tests.
 *
 * Focus: the optional on-click link controls (mirrors the Button link model).
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ImageSectionEditor from "../ImageSectionEditor";

// Tiptap doesn't run in jsdom; stand in a textarea that forwards HTML.
vi.mock("@/components/editor/shared/RichTextEditor", () => ({
  RichTextEditor: ({ content, onChange, placeholder }: { content: string; onChange: (v: string) => void; placeholder?: string }) => (
    <textarea placeholder={placeholder} value={content} onChange={(e) => { onChange(e.target.value); }} />
  ),
}));

function setup(content: Record<string, unknown> = {}, sections?: { id: string; label: string }[]) {
  const onContentChange = vi.fn();
  render(
    <ImageSectionEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
      sections={sections}
    />,
  );
  return { onContentChange };
}

describe("ImageSectionEditor", () => {
  describe("core fields", () => {
    it("renders the Caption and Alt Text inputs", () => {
      setup();
      expect(screen.getByPlaceholderText("Add a caption...")).toBeInTheDocument();
      expect(
        screen.getByPlaceholderText("Describe the image for accessibility..."),
      ).toBeInTheDocument();
    });

    it("edits the caption as rich text (HTML)", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ caption: "" });
      await user.type(screen.getByPlaceholderText("Add a caption..."), "x");
      expect(onContentChange).toHaveBeenCalledWith({ caption: "x" });
    });

    it("Faded caption is on by default and writes captionFaded: false when turned off", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({});
      const toggle = screen.getByRole("switch", { name: "Faded caption" });
      expect(toggle).toHaveAttribute("aria-checked", "true");
      await user.click(toggle);
      expect(onContentChange).toHaveBeenCalledWith({ captionFaded: false });
    });

    it("Faded caption reflects a stored false", () => {
      setup({ captionFaded: false });
      expect(screen.getByRole("switch", { name: "Faded caption" })).toHaveAttribute("aria-checked", "false");
    });

    it("renders the Link on Click selector", () => {
      setup();
      expect(screen.getByText("Link on Click (optional)")).toBeInTheDocument();
    });

    it("hides the target field when no link is set", () => {
      setup();
      expect(screen.queryByLabelText("Target URL")).not.toBeInTheDocument();
    });
  });

  describe("link type — url", () => {
    it("shows the URL target field and placeholder when linkType is url", () => {
      setup({ linkType: "url" });
      expect(
        screen.getByPlaceholderText("https://example.com or /page-slug"),
      ).toBeInTheDocument();
    });

    it("calls onContentChange with linkTarget when a URL is typed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ linkType: "url", linkTarget: "" });
      await user.type(
        screen.getByPlaceholderText("https://example.com or /page-slug"),
        "https://test.com",
      );
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ linkTarget: expect.stringContaining("h") }),
      );
    });
  });

  describe("link type — whatsapp", () => {
    it("shows the WhatsApp field and hint when linkType is whatsapp", () => {
      setup({ linkType: "whatsapp" });
      expect(screen.getByPlaceholderText("+1234567890")).toBeInTheDocument();
      expect(screen.getByText("Include country code")).toBeInTheDocument();
    });
  });

  describe("link type — scroll-to-section", () => {
    it("shows a section selector when linkType is scroll-to-section and sections are provided", () => {
      setup({ linkType: "scroll-to-section" }, [{ id: "sec-1", label: "About Us" }]);
      // Action Type select + target section select => at least 2 comboboxes.
      expect(screen.getAllByRole("combobox").length).toBeGreaterThanOrEqual(2);
    });

    it("shows the empty page/section select state when linkType is scroll-to-section but no sections provided", async () => {
      const user = userEvent.setup();
      setup({ linkType: "scroll-to-section" });
      const comboboxes = screen.getAllByRole("combobox");
      await user.click(comboboxes[comboboxes.length - 1]!);
      expect(await screen.findByText("No pages or sections")).toBeInTheDocument();
    });
  });
});
