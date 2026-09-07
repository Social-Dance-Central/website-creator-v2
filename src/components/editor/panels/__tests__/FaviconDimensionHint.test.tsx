import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { assessFavicon, FaviconDimensionHint } from "../FaviconDimensionHint";

describe("assessFavicon", () => {
  it("warns when the image is not square (the wide-logo case)", () => {
    const a = assessFavicon(4500, 3000);
    expect(a.level).toBe("warning");
    expect(a.message).toContain("4500×3000");
    expect(a.message).toContain("not square");
  });

  it("warns for tall (portrait) non-square images too", () => {
    expect(assessFavicon(200, 600).level).toBe("warning");
  });

  it("treats a small deviation from square as acceptable (within tolerance)", () => {
    // 512 vs 500 → ratio 1.024, inside the 10% tolerance.
    expect(assessFavicon(512, 500).level).toBe("ok");
  });

  it("flags a square-but-tiny favicon as info, not a hard warning", () => {
    const a = assessFavicon(32, 32);
    expect(a.level).toBe("info");
    expect(a.message).toContain("small");
  });

  it("flags a square-but-oversized favicon as info", () => {
    const a = assessFavicon(4000, 4000);
    expect(a.level).toBe("info");
    expect(a.message).toContain("larger than needed");
  });

  it("accepts a well-sized square favicon", () => {
    const a = assessFavicon(512, 512);
    expect(a.level).toBe("ok");
    expect(a.message).toContain("looks good");
  });
});

describe("<FaviconDimensionHint>", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows the static recommendation when no favicon is set", () => {
    render(<FaviconDimensionHint url="" />);
    expect(screen.getByText(/Recommended: a square image/i)).toBeTruthy();
  });

  it("skips the raster check for SVG favicons", () => {
    render(<FaviconDimensionHint url="https://cdn.example.com/icon.svg" />);
    expect(screen.getByText(/SVG favicon/i)).toBeTruthy();
  });

  it("renders an alert for a non-square raster favicon", async () => {
    // jsdom's Image never loads a real file — stub it to report dimensions.
    class StubImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 4500;
      naturalHeight = 3000;
      set src(_: string) {
        // fire asynchronously like a real image load
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal("Image", StubImage);

    render(<FaviconDimensionHint url="https://cdn.example.com/logo.png" />);
    await waitFor(() => {
      const alert = screen.getByRole("alert");
      expect(alert.textContent).toContain("not square");
      expect(alert.textContent).toContain("4500×3000");
    });
  });
});
