import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import GalleryEditor from "../GalleryEditor";

// uploadImage is an async network call — mock it so tests stay offline.
vi.mock("@/lib/media-upload", () => ({
  uploadImage: vi.fn().mockResolvedValue({ url: "https://cdn.example.com/img.jpg" }),
}));

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <GalleryEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
      pageId="page-1"
    />,
  );
  return { onContentChange };
}

const TWO_IMAGES = {
  images: [
    { url: "https://example.com/a.jpg", altText: "Alpha", caption: "Cap A" },
    { url: "https://example.com/b.jpg", altText: "Beta", caption: "Cap B" },
  ],
};

describe("GalleryEditor", () => {
  describe("rendering", () => {
    it("shows the Gallery Images label", () => {
      setup();
      expect(screen.getByText("Gallery Images")).toBeInTheDocument();
    });

    it("renders Upload and URL tabs", () => {
      setup();
      expect(screen.getByRole("tab", { name: /Upload/i })).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: /URL/i })).toBeInTheDocument();
    });

    it("renders existing images with their alt text inputs", () => {
      setup(TWO_IMAGES);
      expect(screen.getByDisplayValue("Alpha")).toBeInTheDocument();
      expect(screen.getByDisplayValue("Beta")).toBeInTheDocument();
    });

    it("renders existing image captions", () => {
      setup(TWO_IMAGES);
      expect(screen.getByDisplayValue("Cap A")).toBeInTheDocument();
    });
  });

  describe("URL-based add", () => {
    it("adds an image via URL when Add button is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ images: [] });
      await user.click(screen.getByRole("tab", { name: /URL/i }));
      const urlInput = screen.getByPlaceholderText("https://example.com/image.jpg");
      await user.type(urlInput, "https://new.example.com/photo.jpg");
      // There are two "Add" buttons (tab-list contains "Add Image Slot" button at bottom).
      // The URL-tab Add button is the one inside the tab panel.
      const urlPanel = screen.getByRole("tabpanel");
      const addBtn = within(urlPanel).getByRole("button", { name: /Add/i });
      await user.click(addBtn);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({
          images: [
            expect.objectContaining({ url: "https://new.example.com/photo.jpg" }),
          ],
        }),
      );
    });

    it("does not add an empty URL", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ images: [] });
      await user.click(screen.getByRole("tab", { name: /URL/i }));
      const urlPanel = screen.getByRole("tabpanel");
      const addBtn = within(urlPanel).getByRole("button", { name: /Add/i });
      await user.click(addBtn);
      expect(onContentChange).not.toHaveBeenCalled();
    });

    it("adds image via URL when Enter is pressed in the input", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ images: [] });
      await user.click(screen.getByRole("tab", { name: /URL/i }));
      const urlInput = screen.getByPlaceholderText("https://example.com/image.jpg");
      await user.type(urlInput, "https://enter-test.com/img.jpg{Enter}");
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({
          images: [expect.objectContaining({ url: "https://enter-test.com/img.jpg" })],
        }),
      );
    });
  });

  describe("image slot addition", () => {
    it("adds a blank image slot when Add Image Slot is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ images: [] });
      await user.click(screen.getByRole("button", { name: /Add Image Slot/i }));
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({
          images: [expect.objectContaining({ url: "", altText: "", caption: "" })],
        }),
      );
    });
  });

  describe("image removal", () => {
    it("removes an image when its delete button is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup(TWO_IMAGES);
      // Each image card has a ghost button with a Trash2 icon (no text, no destructive class)
      // They appear before the move buttons in each card row
      // Use data-slot="button" and filter for those containing an SVG without accessible text
      const allButtons = screen.getAllByRole("button");
      // Ghost buttons in the image card area: up, down, delete per image
      // The delete button is the last button in each image card (.text-destructive or last ghost)
      // Find by querying closest card structure — or use aria approach:
      // Each image row ends with a Trash2 button that has no label
      // Most reliable: look for buttons with class "text-destructive"
      // GalleryEditor uses: className="text-destructive hover:text-destructive flex-shrink-0"
      const destructiveButtons = allButtons.filter((b) =>
        b.className.includes("text-destructive"),
      );
      await user.click(destructiveButtons[0]!);
      expect(onContentChange).toHaveBeenCalled();
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { images: { url: string }[] };
      expect(lastCall.images).toHaveLength(1);
    });
  });

  describe("alt text editing", () => {
    it("calls onContentChange when altText input is typed into", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        images: [{ url: "https://x.com/img.jpg", altText: "", caption: "" }],
      });
      // altText input starts empty — type directly
      const altInput = screen.getByPlaceholderText("Alt text (SEO)");
      await user.type(altInput, "Sunset");
      expect(onContentChange).toHaveBeenCalled();
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { images: { altText: string }[] };
      expect(lastCall.images[0]!.altText).toContain("t"); // last char of "Sunset"
    });
  });
});
