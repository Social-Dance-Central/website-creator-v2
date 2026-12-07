/**
 * ImageCarouselEditor tests: the movement / look settings, the photo list (add, remove,
 * reorder, description, link) and the pixel size stored with a photo that is added or
 * replaced.
 */
import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ImageCarouselEditor from "../ImageCarouselEditor";
import { enqueueImageVariants, uploadImage } from "@/lib/media-upload";

// The real uploader needs the media API; a plain URL field stands in for it.
vi.mock("@/components/editor/shared/ImageUpload", () => ({
  ImageUpload: ({ label, value, onChange }: { label?: string; value?: string; onChange: (url: string) => void }) => (
    <input aria-label={label} value={value ?? ""} onChange={(e) => { onChange(e.target.value); }} />
  ),
}));
vi.mock("@/lib/media-upload", () => ({
  uploadImage: vi.fn(),
  enqueueImageVariants: vi.fn(),
  uploadErrorMessage: () => "Please retry this file.",
}));
vi.mock("@/lib/logger", () => ({ logger: { error: vi.fn() } }));

type Content = Record<string, unknown>;
interface StoredImage {
  id: string;
  url: string;
  altText?: string;
  width?: number;
  height?: number;
  linkType?: string;
  linkTarget?: string;
}

const SECTIONS = [
  { id: "prices", label: "Prices" },
  { id: "classes", label: "Classes", navigation_mode: "page", page_slug: "classes" },
];

const TWO: StoredImage[] = [
  { id: "a", url: "https://cdn.test/a.jpg", altText: "Salsa poster", width: 800, height: 1200 },
  { id: "b", url: "https://cdn.test/b.jpg", altText: "Bachata poster", width: 800, height: 1000 },
];

/** Pixel sizes the fake `Image` reports per URL; any other URL fails to load. */
const IMAGE_SIZES: Record<string, [number, number]> = {
  "https://cdn.test/new.jpg": [1200, 800],
  "https://cdn.test/up-1.jpg": [600, 900],
};

class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  naturalWidth = 0;
  naturalHeight = 0;
  set src(url: string) {
    const size = IMAGE_SIZES[url];
    queueMicrotask(() => {
      if (!size) {
        this.onerror?.();
        return;
      }
      [this.naturalWidth, this.naturalHeight] = size;
      this.onload?.();
    });
  }
}

/** The editor wired to real state, applying patches the way the store does (`undefined` deletes). */
function Harness({ initial, onPatch }: { initial: Content; onPatch: (patch: Content) => void }) {
  const [content, setContent] = useState<Content>(initial);
  return (
    <ImageCarouselEditor
      sectionId="s1"
      pageId="p1"
      content={content}
      sections={SECTIONS}
      onContentChange={(patch) => {
        onPatch(patch);
        setContent((previous) =>
          Object.fromEntries(Object.entries({ ...previous, ...patch }).filter(([, value]) => value !== undefined)),
        );
      }}
    />
  );
}

function setup(initial: Content = {}) {
  const onPatch = vi.fn<(patch: Content) => void>();
  render(<Harness initial={initial} onPatch={onPatch} />);
  /** The photo list as last written. */
  const stored = (): StoredImage[] => {
    const calls = onPatch.mock.calls.filter(([patch]) => "carouselImages" in patch);
    return (calls[calls.length - 1]?.[0].carouselImages ?? []) as StoredImage[];
  };
  return { onPatch, stored };
}

/** The link target field of LinkTargetField (it has no label of its own). */
const LINK_PLACEHOLDER = "https://example.com or /page-slug";

const radio = (group: string, name: string) =>
  within(screen.getByRole("radiogroup", { name: group })).getByRole("radio", { name });

beforeEach(() => {
  vi.stubGlobal("Image", FakeImage);
  vi.mocked(enqueueImageVariants).mockResolvedValue([]);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("ImageCarouselEditor: settings", () => {
  it("shows the defaults of a new carousel without storing anything", () => {
    const { onPatch } = setup();
    expect(radio("Movement", "Step by step")).toBeChecked();
    expect(radio("Direction", "To the left")).toBeChecked();
    expect(radio("Image fit", "Whole photo")).toBeChecked();
    expect(radio("Corners", "Square")).toBeChecked();
    expect(screen.getByRole("slider", { name: "Seconds per photo" })).toHaveAttribute("aria-valuenow", "4");
    expect(screen.getByRole("slider", { name: "Height on desktop" })).toHaveAttribute("aria-valuenow", "700");
    expect(screen.getByRole("slider", { name: "Height on phones" })).toHaveAttribute("aria-valuenow", "420");
    expect(screen.getByRole("slider", { name: "Space between photos" })).toHaveAttribute("aria-valuenow", "26");
    expect(screen.getByRole("switch", { name: "Show arrows" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch", { name: "Move automatically" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch", { name: "Pause on hover" })).toHaveAttribute("aria-checked", "false");
    expect(onPatch).not.toHaveBeenCalled();
  });

  it("stores each choice", () => {
    const { onPatch } = setup();
    fireEvent.click(radio("Movement", "Continuous"));
    expect(onPatch).toHaveBeenLastCalledWith({ carouselMovement: "continuous" });
    fireEvent.click(radio("Direction", "To the right"));
    expect(onPatch).toHaveBeenLastCalledWith({ carouselDirection: "right" });
    fireEvent.click(radio("Corners", "Large"));
    expect(onPatch).toHaveBeenLastCalledWith({ carouselRoundness: "lg" });
    fireEvent.click(screen.getByRole("switch", { name: "Show arrows" }));
    expect(onPatch).toHaveBeenLastCalledWith({ carouselShowArrows: false });
    fireEvent.click(screen.getByRole("switch", { name: "Pause on hover" }));
    expect(onPatch).toHaveBeenLastCalledWith({ carouselPauseOnHover: true });
  });

  it("stores the sliders", () => {
    const { onPatch } = setup();
    fireEvent.keyDown(screen.getByRole("slider", { name: "Seconds per photo" }), { key: "ArrowRight" });
    expect(onPatch).toHaveBeenLastCalledWith({ carouselInterval: 5 });
    fireEvent.keyDown(screen.getByRole("slider", { name: "Height on desktop" }), { key: "ArrowLeft" });
    expect(onPatch).toHaveBeenLastCalledWith({ carouselHeight: 690 });
    fireEvent.keyDown(screen.getByRole("slider", { name: "Height on phones" }), { key: "ArrowRight" });
    expect(onPatch).toHaveBeenLastCalledWith({ carouselHeightMobile: 430 });
    fireEvent.keyDown(screen.getByRole("slider", { name: "Space between photos" }), { key: "ArrowRight" });
    expect(onPatch).toHaveBeenLastCalledWith({ carouselGap: 28 });
  });

  it("explains the seconds for the chosen movement", () => {
    setup();
    expect(screen.getByText("How long each photo stays before the next one slides in.")).toBeInTheDocument();
    fireEvent.click(radio("Movement", "Continuous"));
    expect(screen.getByText("How long a photo takes to glide past. Higher is slower.")).toBeInTheDocument();
  });

  it("asks for the tile shape only for equal tiles", () => {
    const { onPatch } = setup();
    expect(screen.queryByRole("radiogroup", { name: "Tile shape" })).toBeNull();
    fireEvent.click(radio("Image fit", "Equal tiles"));
    expect(onPatch).toHaveBeenLastCalledWith({ carouselImageFit: "tiles" });
    expect(radio("Tile shape", "Portrait")).toBeChecked();
    fireEvent.click(radio("Tile shape", "Landscape"));
    expect(onPatch).toHaveBeenLastCalledWith({ carouselTileShape: "landscape" });
  });

  it("hides pause on hover while the carousel does not move by itself", () => {
    const { onPatch } = setup();
    fireEvent.click(screen.getByRole("switch", { name: "Move automatically" }));
    expect(onPatch).toHaveBeenLastCalledWith({ carouselAutoplay: false });
    expect(screen.queryByRole("switch", { name: "Pause on hover" })).toBeNull();
  });

  it("shows stored values, clamped to the sliders' ranges", () => {
    setup({ carouselMovement: "continuous", carouselInterval: 99, carouselGap: 8, carouselRoundness: "md" });
    expect(radio("Movement", "Continuous")).toBeChecked();
    expect(radio("Corners", "Medium")).toBeChecked();
    expect(screen.getByRole("slider", { name: "Seconds per photo" })).toHaveAttribute("aria-valuenow", "20");
    expect(screen.getByRole("slider", { name: "Space between photos" })).toHaveAttribute("aria-valuenow", "8");
  });
});

describe("ImageCarouselEditor: photos", () => {
  it("lists the photos with their description and file", () => {
    setup({ carouselImages: TWO });
    expect(screen.getByRole("textbox", { name: "Image 1 description" })).toHaveValue("Salsa poster");
    expect(screen.getByRole("textbox", { name: "Image 2 description" })).toHaveValue("Bachata poster");
    expect(screen.getByRole("textbox", { name: "Image 1 file" })).toHaveValue("https://cdn.test/a.jpg");
  });

  it("says so when there are none", () => {
    setup();
    expect(screen.getByText("No images yet")).toBeInTheDocument();
  });

  it("adds an empty photo with its own id", () => {
    const { stored } = setup({ carouselImages: TWO });
    fireEvent.click(screen.getByRole("button", { name: "Add image" }));
    expect(stored()).toHaveLength(3);
    expect(stored()[2]).toMatchObject({ url: "", altText: "" });
    expect(stored()[2]?.id).toMatch(/[0-9a-f-]{36}/);
    expect(stored().slice(0, 2)).toEqual(TWO);
  });

  it("removes a photo", () => {
    const { stored } = setup({ carouselImages: TWO });
    fireEvent.click(screen.getByRole("button", { name: "Remove Salsa poster" }));
    expect(stored()).toEqual([TWO[1]]);
  });

  it("edits a description", () => {
    const { stored } = setup({ carouselImages: TWO });
    fireEvent.change(screen.getByRole("textbox", { name: "Image 2 description" }), { target: { value: "Bachata, Tuesdays" } });
    expect(stored()[1]).toEqual({ ...TWO[1], altText: "Bachata, Tuesdays" });
    expect(stored()[0]).toEqual(TWO[0]);
  });

  it("moves a photo with the keyboard", () => {
    const { stored } = setup({ carouselImages: TWO });
    fireEvent.keyDown(screen.getByRole("button", { name: "Reorder Salsa poster" }), { key: "ArrowDown", altKey: true });
    expect(stored().map((image) => image.id)).toEqual(["b", "a"]);
  });

  it("gives rows stored without an id a stable one when they are first edited", () => {
    const { stored } = setup({ carouselImages: ["https://cdn.test/a.jpg", { url: "https://cdn.test/b.jpg" }] });
    fireEvent.change(screen.getByRole("textbox", { name: "Image 2 description" }), { target: { value: "Second" } });
    expect(stored()).toEqual([
      { id: "image-0", url: "https://cdn.test/a.jpg" },
      { id: "image-1", url: "https://cdn.test/b.jpg", altText: "Second" },
    ]);
  });
});

describe("ImageCarouselEditor: link per photo", () => {
  it("starts with no link", () => {
    setup({ carouselImages: TWO });
    expect(screen.getAllByText("Without a link, the photo opens larger.")).toHaveLength(2);
    expect(screen.queryByPlaceholderText(LINK_PLACEHOLDER)).toBeNull();
  });

  it("explains what a click does only on a photo without a link", () => {
    setup({ carouselImages: [{ ...TWO[0], linkType: "url", linkTarget: "https://example.com" }, TWO[1]] });
    expect(screen.getAllByText("Without a link, the photo opens larger.")).toHaveLength(1);
  });

  it("stores a link on the photo it was set on", () => {
    const { stored } = setup({ carouselImages: [{ ...TWO[0], linkType: "url" }, TWO[1]] });
    fireEvent.change(screen.getByPlaceholderText(LINK_PLACEHOLDER), { target: { value: "https://example.com/salsa" } });
    expect(stored()[0]).toEqual({ ...TWO[0], linkType: "url", linkTarget: "https://example.com/salsa" });
    expect(stored()[1]).toEqual(TWO[1]);
  });

  it("removes the link fields, never stores them as undefined", () => {
    const { stored } = setup({ carouselImages: [{ ...TWO[0], linkType: "url", linkTarget: "https://example.com" }, TWO[1]] });
    fireEvent.change(screen.getByPlaceholderText(LINK_PLACEHOLDER), { target: { value: "" } });
    expect(stored()[0]).toEqual({ ...TWO[0], linkType: "url" });
    expect(Object.keys(stored()[0] ?? {})).not.toContain("linkTarget");
  });
});

describe("ImageCarouselEditor: pixel size", () => {
  it("writes nothing when a photo without a stored size is only opened", async () => {
    vi.useFakeTimers();
    const { onPatch } = setup({ carouselImages: [{ id: "a", url: "https://cdn.test/new.jpg" }] });
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    expect(onPatch).not.toHaveBeenCalled();
  });

  it("drops the old size when the file changes, then stores the new one", async () => {
    vi.useFakeTimers();
    const { stored } = setup({ carouselImages: TWO });
    fireEvent.change(screen.getByRole("textbox", { name: "Image 1 file" }), { target: { value: "https://cdn.test/new.jpg" } });
    expect(stored()[0]).toEqual({ id: "a", url: "https://cdn.test/new.jpg", altText: "Salsa poster" });
    await act(async () => { await vi.advanceTimersByTimeAsync(700); });
    expect(stored()[0]).toEqual({ id: "a", url: "https://cdn.test/new.jpg", altText: "Salsa poster", width: 1200, height: 800 });
    expect(stored()[1]).toEqual(TWO[1]);
  });

  it("reads the size once for a URL that is still being typed", async () => {
    vi.useFakeTimers();
    const seen: string[] = [];
    vi.stubGlobal("Image", class extends FakeImage {
      override set src(url: string) {
        seen.push(url);
        super.src = url;
      }
    });
    setup({ carouselImages: TWO });
    const field = screen.getByRole("textbox", { name: "Image 1 file" });
    fireEvent.change(field, { target: { value: "https://cdn.test/n" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    fireEvent.change(field, { target: { value: "https://cdn.test/new.jpg" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(700); });
    expect(seen).toEqual(["https://cdn.test/new.jpg"]);
  });

  it("keeps an edit made while the size was being read", async () => {
    vi.useFakeTimers();
    const { stored } = setup({ carouselImages: TWO });
    fireEvent.change(screen.getByRole("textbox", { name: "Image 1 file" }), { target: { value: "https://cdn.test/new.jpg" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Image 2 description" }), { target: { value: "Edited meanwhile" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(700); });
    expect(stored()[0]).toMatchObject({ url: "https://cdn.test/new.jpg", width: 1200, height: 800 });
    expect(stored()[1]).toMatchObject({ altText: "Edited meanwhile" });
  });

  it("stores no size for a photo that was removed meanwhile, or that does not load", async () => {
    vi.useFakeTimers();
    const { stored } = setup({ carouselImages: TWO });
    fireEvent.change(screen.getByRole("textbox", { name: "Image 1 file" }), { target: { value: "https://cdn.test/new.jpg" } });
    fireEvent.click(screen.getByRole("button", { name: "Remove Salsa poster" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Image 1 file" }), { target: { value: "https://cdn.test/broken.jpg" } });
    await act(async () => { await vi.advanceTimersByTimeAsync(700); });
    expect(stored()).toEqual([{ id: "b", url: "https://cdn.test/broken.jpg", altText: "Bachata poster" }]);
  });

  it("stores the size of photos added with Upload images, keeping their place and the links", async () => {
    vi.mocked(uploadImage).mockResolvedValue({ url: "https://cdn.test/up-1.jpg", filename: "up-1.jpg" });
    const linked = [{ ...TWO[0], linkType: "scroll-to-section", linkTarget: "prices" }, TWO[1]];
    const { stored } = setup({ carouselImages: linked });
    fireEvent.change(screen.getByLabelText("Upload images"), {
      target: { files: [new File(["image"], "up-1.jpg", { type: "image/jpeg" })] },
    });
    await waitFor(() => { expect(stored()).toHaveLength(3); });
    expect(stored().slice(0, 2)).toEqual(linked);
    await waitFor(() => { expect(stored()[2]).toMatchObject({ url: "https://cdn.test/up-1.jpg", width: 600, height: 900 }); }, { timeout: 4000 });
  });
});
