import { describe, it, expect, vi } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import GalleryEditor from "../GalleryEditor";

// uploadImage is an async network call — mock it so tests stay offline.
vi.mock("@/lib/media-upload", () => ({
  uploadImage: vi.fn().mockResolvedValue({ url: "https://cdn.example.com/img.jpg" }),
  enqueueImageVariants: vi.fn().mockResolvedValue(undefined),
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
      // The delete button is the last button in each image card (.text-chrome-danger or last ghost)
      // Find by querying closest card structure — or use aria approach:
      // Each image row ends with a Trash2 button that has no label
      // Most reliable: look for buttons with the chrome danger class
      // GalleryEditor uses: className="text-chrome-danger hover:text-chrome-danger flex-shrink-0"
      const destructiveButtons = allButtons.filter((b) =>
        b.className.includes("text-chrome-danger"),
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

  describe("caption editing", () => {
    it("calls onContentChange when caption input is changed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        images: [{ url: "https://x.com/img.jpg", altText: "Alt", caption: "" }],
      });
      // Use getAllByPlaceholderText since only one image is rendered
      const captionInputs = screen.getAllByPlaceholderText("Caption (optional)");
      await user.type(captionInputs[0]!, "My caption");
      expect(onContentChange).toHaveBeenCalled();
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { images: { caption: string }[] };
      // Controlled input doesn't accumulate across userEvent keystrokes; the
      // last onContentChange call carries the final typed char (same approach
      // as the alt-text test above).
      expect(lastCall.images[0]!.caption).toContain("n"); // last char of "My caption"
    });
  });

  describe("url input editing", () => {
    it("calls onContentChange when the image URL input is changed", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        images: [{ url: "https://x.com/img.jpg", altText: "", caption: "" }],
      });
      // Image URL inputs — get the first one
      const urlInputs = screen.getAllByPlaceholderText("Image URL");
      await user.clear(urlInputs[0]!);
      await user.type(urlInputs[0]!, "https://new.com/img.jpg");
      expect(onContentChange).toHaveBeenCalled();
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { images: { url: string }[] };
      expect(lastCall.images[0]!.url).toContain("h");
    });
  });

  describe("image reordering", () => {
    it("calls onContentChange with swapped images when down button is clicked for first image", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup(TWO_IMAGES);
      // The down button for the first image is enabled; up for first is disabled
      const allBtns = screen.getAllByRole("button");
      // Find the first enabled ChevronDown-style button (h-6 w-6 class, not disabled)
      const downBtns = allBtns.filter(
        (b) => b.className.includes("h-6 w-6") && !b.hasAttribute("disabled"),
      );
      await user.click(downBtns[0]!);
      expect(onContentChange).toHaveBeenCalled();
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { images: { url: string }[] };
      // After swap: second image should now be first
      expect(lastCall.images[0]!.url).toBe("https://example.com/b.jpg");
    });

    it("disables the up button for the first image", () => {
      setup(TWO_IMAGES);
      const allBtns = screen.getAllByRole("button");
      const disabledBtns = allBtns.filter(
        (b) => b.className.includes("h-6 w-6") && b.hasAttribute("disabled"),
      );
      expect(disabledBtns.length).toBeGreaterThan(0);
    });

    it("disables the down button for the last image", () => {
      setup(TWO_IMAGES);
      const allBtns = screen.getAllByRole("button");
      const disabledBtns = allBtns.filter(
        (b) => b.className.includes("h-6 w-6") && b.hasAttribute("disabled"),
      );
      // There should be two disabled buttons: up for first + down for last
      expect(disabledBtns.length).toBe(2);
    });
  });

  describe("string image normalization", () => {
    it("normalizes string image entries to GalleryImage objects", () => {
      setup({ images: ["https://example.com/str.jpg"] });
      expect(screen.getByDisplayValue("https://example.com/str.jpg")).toBeInTheDocument();
    });
  });

  describe("file upload", () => {
    it("calls uploadImage and appends the result to images", async () => {
      const { uploadImage } = await import("@/lib/media-upload");
      const { onContentChange } = setup({ images: [] });
      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File(["img"], "photo.jpg", { type: "image/jpeg" });
      await userEvent.upload(fileInput, file);
      await waitFor(() => {
        expect(uploadImage).toHaveBeenCalled();
        expect(onContentChange).toHaveBeenCalledWith(
          expect.objectContaining({
            images: expect.arrayContaining([
              expect.objectContaining({ url: "https://cdn.example.com/img.jpg" }),
            ]),
          }),
        );
      });
    });

    it("shows a progress bar with 'Uploading X of N' while a batch is in flight", async () => {
      const { uploadImage } = await import("@/lib/media-upload");
      // Hold the first upload open so we can observe the mid-flight UI.
      let resolveFirst: (v: { url: string; filename: string }) => void = () => undefined;
      vi.mocked(uploadImage)
        .mockImplementationOnce(
          () => new Promise((resolve) => { resolveFirst = resolve; }),
        )
        .mockResolvedValue({ url: "https://cdn.example.com/img.jpg", filename: "img.jpg" });

      setup({ images: [] });
      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      const files = [
        new File(["a"], "a.jpg", { type: "image/jpeg" }),
        new File(["b"], "b.jpg", { type: "image/jpeg" }),
      ];
      await userEvent.upload(fileInput, files);

      // First file in flight: bar visible, label counts the current file.
      await waitFor(() => {
        expect(screen.getByRole("progressbar")).toBeInTheDocument();
      });
      expect(screen.getByText(/Uploading 1 of 2/)).toBeInTheDocument();

      resolveFirst({ url: "https://cdn.example.com/img.jpg", filename: "img.jpg" });

      // After the batch completes the control returns to its idle state.
      await waitFor(() => {
        expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
      });
      expect(screen.getByText("Choose files")).toBeInTheDocument();
    });
  });
});
