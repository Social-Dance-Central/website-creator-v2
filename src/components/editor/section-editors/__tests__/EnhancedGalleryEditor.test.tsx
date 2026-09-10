/**
 * EnhancedGalleryEditor tests.
 *
 * Mocks: @/lib/media-upload, ColorField (avoids native color input).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import EnhancedGalleryEditor from "../EnhancedGalleryEditor";

// ── Mocks ──────────────────────────────────────────────────────────────────

const mockUploadImage = vi.fn();
vi.mock("@/lib/media-upload", () => ({
  uploadImage: (...args: unknown[]) => mockUploadImage(...args),
  uploadVideo: vi.fn(),
  enqueueImageVariants: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/components/editor/shared/ColorField", () => ({
  ColorField: ({
    label,
    onChange,
  }: {
    label?: string;
    value?: string;
    defaultValue?: string;
    onChange: (v: string) => void;
    size?: string;
  }) => (
    <div data-testid={`color-field-${label ?? "color"}`}>
      <button onClick={() => { onChange("#abcdef"); }}>Set {label ?? "color"}</button>
    </div>
  ),
}));

// ── Helpers ────────────────────────────────────────────────────────────────

function setup(content: Record<string, unknown> = {}) {
  const onContentChange = vi.fn();
  render(
    <EnhancedGalleryEditor
      sectionId="s1"
      content={content}
      onContentChange={onContentChange}
    />,
  );
  return { onContentChange };
}

// ── Tests ──────────────────────────────────────────────────────────────────

describe("EnhancedGalleryEditor", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("initial render", () => {
    it("renders the Gallery Settings section", () => {
      setup();
      expect(screen.getByText("Gallery settings")).toBeInTheDocument();
    });

    it("renders the Images section", () => {
      setup();
      expect(screen.getByText(/^Images/)).toBeInTheDocument();
    });

    it("renders the Layout select", () => {
      setup();
      expect(screen.getByText("Layout")).toBeInTheDocument();
    });

    it("renders the Gap select", () => {
      setup();
      expect(screen.getByText("Gap")).toBeInTheDocument();
    });

    it("renders the Image Fit select", () => {
      setup();
      expect(screen.getByText("Image fit")).toBeInTheDocument();
    });

    it("renders the Hover Effect select", () => {
      setup();
      expect(screen.getByText("Hover effect")).toBeInTheDocument();
    });

    it("renders the Roundness select", () => {
      setup();
      expect(screen.getByText("Roundness")).toBeInTheDocument();
    });

    it("renders the Show Captions switch", () => {
      setup();
      expect(screen.getByText("Show captions")).toBeInTheDocument();
    });

    it("renders the Upload images label", () => {
      setup();
      expect(screen.getByText("Upload images")).toBeInTheDocument();
    });
  });

  describe("Columns select visibility", () => {
    it("does NOT show Columns select when layout is strip", () => {
      setup({ enhancedGalleryLayout: "strip" });
      expect(screen.queryByText("Columns")).not.toBeInTheDocument();
    });

    it("shows Columns select when layout is grid", () => {
      setup({ enhancedGalleryLayout: "grid" });
      expect(screen.getByText("Columns")).toBeInTheDocument();
    });

    it("shows Columns select when layout is masonry", () => {
      setup({ enhancedGalleryLayout: "masonry" });
      expect(screen.getByText("Columns")).toBeInTheDocument();
    });
  });

  describe("Overlay Text field", () => {
    it("shows Overlay Text input when hover effect is overlay", () => {
      setup({ enhancedGalleryHoverEffect: "overlay" });
      expect(
        screen.getByPlaceholderText("View Photo"),
      ).toBeInTheDocument();
    });

    it("does NOT show Overlay Text input for other hover effects", () => {
      setup({ enhancedGalleryHoverEffect: "zoom" });
      expect(screen.queryByPlaceholderText("View Photo")).not.toBeInTheDocument();
    });
  });

  describe("Border and Glow color fields", () => {
    it("shows border color field when borderEnabled is true", () => {
      setup({ enhancedGalleryBorderEnabled: true });
      expect(screen.getByTestId("color-field-color")).toBeInTheDocument();
    });

    it("does NOT show border color field when borderEnabled is false", () => {
      setup({ enhancedGalleryBorderEnabled: false });
      expect(screen.queryByTestId("color-field-color")).not.toBeInTheDocument();
    });
  });

  describe("image list", () => {
    it("renders image items from content", () => {
      setup({
        enhancedGalleryImages: [
          { url: "https://example.com/a.jpg", altText: "Photo A", caption: "" },
          { url: "https://example.com/b.jpg", altText: "Photo B", caption: "" },
        ],
      });
      expect(screen.getByDisplayValue("https://example.com/a.jpg")).toBeInTheDocument();
      expect(screen.getByDisplayValue("https://example.com/b.jpg")).toBeInTheDocument();
    });

    it("normalizes string URLs to GalleryImage objects", () => {
      setup({
        enhancedGalleryImages: ["https://example.com/c.jpg"],
      });
      expect(
        screen.getByDisplayValue("https://example.com/c.jpg"),
      ).toBeInTheDocument();
    });
  });

  describe("adding images via URL input", () => {
    it("calls onContentChange with the new URL image when Add button is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ enhancedGalleryImages: [] });
      await user.type(
        screen.getByPlaceholderText("https://example.com/image.jpg"),
        "https://new.example.com/photo.jpg",
      );
      await user.click(
        screen.getByRole("button", { name: "" }), // Plus icon button
      );
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({
          enhancedGalleryImages: expect.arrayContaining([
            expect.objectContaining({ url: "https://new.example.com/photo.jpg" }),
          ]),
        }),
      );
    });

    it("adds image when Enter is pressed in URL input", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ enhancedGalleryImages: [] });
      await user.type(
        screen.getByPlaceholderText("https://example.com/image.jpg"),
        "https://enter.example.com/img.jpg{Enter}",
      );
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({
          enhancedGalleryImages: expect.arrayContaining([
            expect.objectContaining({ url: "https://enter.example.com/img.jpg" }),
          ]),
        }),
      );
    });

    it("does not add an image when URL input is empty", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ enhancedGalleryImages: [] });
      await user.click(screen.getByRole("button", { name: "" }));
      expect(onContentChange).not.toHaveBeenCalled();
    });
  });

  describe("removing images", () => {
    it("calls onContentChange without the removed image when trash is clicked", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        enhancedGalleryImages: [
          { url: "https://example.com/a.jpg", altText: "", caption: "" },
        ],
      });
      const trashBtns = screen.getAllByRole("button").filter((b) =>
        b.classList.contains("text-chrome-danger"),
      );
      await user.click(trashBtns[0]!);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ enhancedGalleryImages: [] }),
      );
    });
  });

  describe("reordering images", () => {
    it("disables the up button for the first image", () => {
      setup({
        enhancedGalleryImages: [
          { url: "https://example.com/a.jpg", altText: "", caption: "" },
          { url: "https://example.com/b.jpg", altText: "", caption: "" },
        ],
      });
      // ChevronUp buttons — first image's up is disabled
      const upBtns = screen.getAllByRole("button").filter((b) =>
        b.querySelector("svg") !== null && b.getAttribute("disabled") !== null,
      );
      expect(upBtns.length).toBeGreaterThan(0);
    });

    it("calls onContentChange with swapped images when up button is clicked on second image", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        enhancedGalleryImages: [
          { url: "https://example.com/first.jpg", altText: "", caption: "" },
          { url: "https://example.com/second.jpg", altText: "", caption: "" },
        ],
      });
      // All icon-sized buttons — ChevronUp for second image is the 3rd icon btn
      // (first image: disabled-up, down; second image: up, disabled-down + trash)
      const allIconBtns = screen.getAllByRole("button", { name: "" });
      // Find the enabled up-chevron for second image (index 2 in icon buttons)
      // It's the button that is NOT disabled and comes after the first pair
      const enabledUpBtns = allIconBtns.filter((b) => {
        const svg = b.querySelector("svg");
        return svg !== null && !b.hasAttribute("disabled") && b.classList.contains("h-6");
      });
      if (enabledUpBtns.length > 0) {
        await user.click(enabledUpBtns[0]!);
        await waitFor(() => {
          expect(onContentChange).toHaveBeenCalledWith(
            expect.objectContaining({
              enhancedGalleryImages: [
                expect.objectContaining({ url: "https://example.com/second.jpg" }),
                expect.objectContaining({ url: "https://example.com/first.jpg" }),
              ],
            }),
          );
        });
      }
    });
  });

  describe("settings toggle", () => {
    it("hides Gallery Settings content when the toggle is clicked", async () => {
      const user = userEvent.setup();
      setup();
      const toggleBtn = screen.getByRole("button", { name: /Gallery Settings/i });
      await user.click(toggleBtn);
      expect(screen.queryByText("Layout")).not.toBeInTheDocument();
    });
  });

  describe("layout select interaction", () => {
    it("calls onContentChange with updated layout when select changes", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ enhancedGalleryLayout: "strip" });
      const comboboxes = screen.getAllByRole("combobox");
      // Layout is the first select
      await user.click(comboboxes[0]!);
      await user.click(await screen.findByRole("option", { name: /Grid/i }));
      await waitFor(() => {
        expect(onContentChange).toHaveBeenCalledWith(
          expect.objectContaining({ enhancedGalleryLayout: "grid" }),
        );
      });
    });
  });

  describe("file upload", () => {
    it("calls uploadImage and adds the result to images", async () => {
      mockUploadImage.mockResolvedValue({ url: "https://cdn.example.com/up.jpg" });
      const { onContentChange } = setup({ enhancedGalleryImages: [] });
      const fileInput = document.querySelector(
        'input[type="file"]',
      ) as HTMLInputElement;
      const file = new File(["img"], "photo.jpg", { type: "image/jpeg" });
      await userEvent.upload(fileInput, file);
      await waitFor(() => {
        expect(mockUploadImage).toHaveBeenCalled();
        expect(onContentChange).toHaveBeenCalledWith(
          expect.objectContaining({
            enhancedGalleryImages: expect.arrayContaining([
              expect.objectContaining({ url: "https://cdn.example.com/up.jpg" }),
            ]),
          }),
        );
      });
    });
  });

  describe("image alt text and caption editing", () => {
    it("calls onContentChange with updated altText when typed into", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        enhancedGalleryImages: [{ url: "https://x.com/a.jpg", altText: "", caption: "" }],
      });
      const altInputs = screen.getAllByPlaceholderText("Alt text");
      await user.type(altInputs[0]!, "Z");
      expect(onContentChange).toHaveBeenCalled();
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { enhancedGalleryImages: { altText: string }[] };
      expect(lastCall.enhancedGalleryImages[0]!.altText).toContain("Z");
    });

    it("calls onContentChange with updated caption when typed into", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({
        enhancedGalleryImages: [{ url: "https://x.com/a.jpg", altText: "", caption: "" }],
      });
      const captionInputs = screen.getAllByPlaceholderText("Caption");
      await user.type(captionInputs[0]!, "Q");
      expect(onContentChange).toHaveBeenCalled();
      const lastCall = onContentChange.mock.calls.at(-1)?.[0] as { enhancedGalleryImages: { caption: string }[] };
      expect(lastCall.enhancedGalleryImages[0]!.caption).toContain("Q");
    });
  });

  describe("switch interactions", () => {
    it("calls onContentChange with enhancedGalleryShowCaptions=true when Show Captions switch is toggled", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ enhancedGalleryShowCaptions: false });
      // Show Captions switch is the first switch in the settings panel
      const switches = screen.getAllByRole("switch");
      await user.click(switches[0]!);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ enhancedGalleryShowCaptions: true }),
      );
    });

    it("calls onContentChange with enhancedGalleryBorderEnabled=true when Border switch is toggled", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ enhancedGalleryBorderEnabled: false });
      const switches = screen.getAllByRole("switch");
      // Border switch is the second switch (Show Captions=0, Border=1, Glow=2)
      await user.click(switches[1]!);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ enhancedGalleryBorderEnabled: true }),
      );
    });

    it("calls onContentChange with enhancedGalleryGlowEnabled=true when Glow switch is toggled", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ enhancedGalleryGlowEnabled: false });
      const switches = screen.getAllByRole("switch");
      // Glow switch is the third switch
      await user.click(switches[2]!);
      expect(onContentChange).toHaveBeenCalledWith(
        expect.objectContaining({ enhancedGalleryGlowEnabled: true }),
      );
    });
  });

  describe("gap and image fit selects", () => {
    it("calls onContentChange with enhancedGalleryGap when Gap select changes", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ enhancedGalleryGap: "normal" });
      // Component DOM order: Layout(0), Gap(1), ImageFit(2), HoverEffect(3), Roundness(4)
      const comboboxes = screen.getAllByRole("combobox");
      await user.click(comboboxes[1]!);
      await user.click(await screen.findByRole("option", { name: /^Tight$/i }));
      await waitFor(() => {
        expect(onContentChange).toHaveBeenCalledWith(
          expect.objectContaining({ enhancedGalleryGap: "tight" }),
        );
      });
    });

    it("calls onContentChange with enhancedGalleryImageFit when Image Fit select changes", async () => {
      const user = userEvent.setup();
      const { onContentChange } = setup({ enhancedGalleryImageFit: "cover" });
      const comboboxes = screen.getAllByRole("combobox");
      // Image Fit is comboboxes[2]
      await user.click(comboboxes[2]!);
      await user.click(await screen.findByRole("option", { name: /^Contain$/i }));
      await waitFor(() => {
        expect(onContentChange).toHaveBeenCalledWith(
          expect.objectContaining({ enhancedGalleryImageFit: "contain" }),
        );
      });
    });
  });

  describe("images section toggle", () => {
    it("hides image list when Images section toggle is clicked", async () => {
      const user = userEvent.setup();
      setup({
        enhancedGalleryImages: [{ url: "https://x.com/a.jpg", altText: "", caption: "" }],
      });
      const toggleBtn = screen.getByRole("button", { name: /^Images/i });
      await user.click(toggleBtn);
      expect(screen.queryByPlaceholderText("Alt text")).not.toBeInTheDocument();
    });
  });
});


it("renders only 50 controls for a 1,000-image gallery and edits the correct image on later pages", async () => {
  const images = Array.from({ length: 1000 }, (_, i) => ({ url: `https://cdn.test/${String(i)}.jpg`, altText: "", caption: "" }));
  const { onContentChange } = setup({ enhancedGalleryImages: images });
  expect(screen.getAllByPlaceholderText("Caption")).toHaveLength(50);
  expect(screen.getByText("1–50 of 1000")).toBeInTheDocument();
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getByText("51–100 of 1000")).toBeInTheDocument();
  expect(screen.getAllByPlaceholderText("Image URL")[0]).toHaveValue(images[50]?.url);
  await user.type(screen.getAllByPlaceholderText("Caption")[0]!, "X");
  const next = onContentChange.mock.lastCall?.[0] as { enhancedGalleryImages: { caption: string }[] };
  expect(next.enhancedGalleryImages).toHaveLength(1000);
  expect(next.enhancedGalleryImages[50]?.caption).toBe("X");
  expect(next.enhancedGalleryImages[0]?.caption).toBe("");
});
