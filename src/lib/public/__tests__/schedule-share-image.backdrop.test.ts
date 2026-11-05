import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as Canvas from "../schedule-canvas";
import { renderStoryImage, type StoryInput } from "../schedule-share-image";

const { loadImage, renderLayoutToPng } = vi.hoisted(() => ({
  loadImage: vi.fn(),
  renderLayoutToPng: vi.fn(),
}));

// jsdom has no canvas: only the image loader and the painter are stubbed.
vi.mock("../schedule-canvas", async (importOriginal) => ({
  ...(await importOriginal<typeof Canvas>()),
  loadImage,
  renderLayoutToPng,
}));

const theme = { background: "#000", gradientEnd: "#111", glow: "#0ff", card: "#111", text: "#fff", cardText: "#eee", muted: "#999", accent: "#f0f", primary: "#0a84ff", headingFont: "H", bodyFont: "B" };
const input: StoryInput = {
  title: "ANA'S SCHEDULE",
  eyebrow: "BCR",
  days: [],
  schedule: { days: [], rooms: [], categories: [], levels: [], sessions: [], teams: [], artists: [], allRoomsLabel: "Main", showLegend: true, showFilters: true, enableBookmarks: true } as never,
  colorOf: () => "#fff",
  theme,
};
const loadedBackground = { naturalWidth: 100, naturalHeight: 200 } as HTMLImageElement;

beforeEach(() => {
  vi.clearAllMocks();
  renderLayoutToPng.mockResolvedValue(new Blob(["png"]));
});

describe("story backdrop falls back to the original (ARCH-SCHED-5)", () => {
  const VARIANT = "https://cdn.test/hero-1920.webp";
  const ORIGINAL = "https://cdn.test/hero.png";
  const sources = { background: VARIANT, backgroundFallback: ORIGINAL };
  const imagesOf = () => renderLayoutToPng.mock.calls[0]?.[2] as Record<string, unknown>;

  it("draws the original when the variant is not there yet", async () => {
    loadImage.mockImplementation((_doc: Document, src?: string) => Promise.resolve(src === ORIGINAL ? loadedBackground : null));
    await renderStoryImage(input, document, sources);
    expect(loadImage).toHaveBeenCalledWith(document, VARIANT);
    expect(loadImage).toHaveBeenCalledWith(document, ORIGINAL);
    expect(imagesOf().background).toBe(loadedBackground);
  });

  it("does not fetch the original when the variant loaded", async () => {
    loadImage.mockImplementation((_doc: Document, src?: string) => Promise.resolve(src === VARIANT ? loadedBackground : null));
    await renderStoryImage(input, document, sources);
    expect(loadImage).not.toHaveBeenCalledWith(document, ORIGINAL);
    expect(imagesOf().background).toBe(loadedBackground);
  });

  it("does not retry the same URL, and draws no backdrop when both fail", async () => {
    loadImage.mockResolvedValue(null);
    await renderStoryImage(input, document, { background: ORIGINAL, backgroundFallback: ORIGINAL });
    expect(loadImage.mock.calls.filter(([, src]) => src === ORIGINAL)).toHaveLength(1);
    expect(imagesOf().background).toBeUndefined();
  });
});
