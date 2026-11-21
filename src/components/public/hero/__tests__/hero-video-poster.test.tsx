import { describe, it, expect, vi, beforeAll } from "vitest";
import { render, act, fireEvent } from "@testing-library/react";
import { HeroBackground } from "@/components/public/hero/HeroBackground";
import type { Page } from "@/types";

beforeAll(() => {
  if (!window.matchMedia) {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  }
});

const VIDEO = "https://cdn.example/clip.mp4";
const POSTER = "https://cdn.example/still.jpg";

function renderVideoHero(page: Partial<Page>) {
  return render(
    <HeroBackground
      page={{ hero_background_type: "video", ...page } as unknown as Page}
      effectiveHeroImage=""
      effectiveColorHeroOverlay="rgba(0,0,0,0.5)"
      effectiveColorPrimary="#000"
      effectiveColorGradientEnd="#111"
      getGradientStyle={(a, b) => `linear-gradient(${a}, ${b})`}
    />,
  );
}

/** The poster still is rendered by BackgroundMedia; its outer wrapper carries the
 *  visibility class we pass. Find that wrapper from the poster <img>. */
function posterWrapperOf(container: HTMLElement): HTMLElement | null {
  const img = container.querySelector("img");
  return (img?.closest("div.overflow-hidden") as HTMLElement | null) ?? null;
}

describe("HeroBackground — video with poster still", () => {
  it("plays the video on desktop and shows the poster still on mobile", () => {
    const { container } = renderVideoHero({ hero_video: VIDEO, hero_video_poster: POSTER });

    const video = container.querySelector("video");
    expect(video).not.toBeNull();
    // Poster is also the native <video poster> so the buffering gap never flashes empty.
    expect(video?.getAttribute("poster")).toBe(POSTER);
    // The video layer is desktop-only when a poster exists.
    expect((video?.closest("div") as HTMLElement).className).toContain("hidden md:block");

    // The poster still renders as an <img>, hidden on desktop (mobile backdrop).
    const posterImg = container.querySelector("img");
    expect(posterImg?.getAttribute("src")).toBe(POSTER);
    expect(posterWrapperOf(container)?.className).toContain("md:hidden");
  });

  it("plays the video at every width when no poster is set", () => {
    const { container } = renderVideoHero({ hero_video: VIDEO });
    const video = container.querySelector("video");
    expect(video?.getAttribute("poster")).toBeNull();
    expect((video?.closest("div") as HTMLElement).className).not.toContain("md:block");
    // No poster image.
    expect(container.querySelector("img")).toBeNull();
  });

  it("falls back to the poster still (full width) when the video fails", () => {
    const { container } = renderVideoHero({ hero_video: VIDEO, hero_video_poster: POSTER });

    act(() => {
      fireEvent.error(container.querySelector("video")!);
    });

    // Video gone; poster now the backdrop at every width (no md:hidden gate).
    expect(container.querySelector("video")).toBeNull();
    const posterImg = container.querySelector("img");
    expect(posterImg?.getAttribute("src")).toBe(POSTER);
    expect(posterWrapperOf(container)?.className).not.toContain("md:hidden");
    // Overlay still drawn over the poster.
    const overlay = Array.from(container.querySelectorAll("div")).find(
      (d) => d.style.opacity === "0.5",
    );
    expect(overlay).toBeTruthy();
  });

  it("falls back to the gradient when the video fails and there is no poster", () => {
    const { container } = renderVideoHero({ hero_video: VIDEO });

    act(() => {
      fireEvent.error(container.querySelector("video")!);
    });

    expect(container.querySelector("video")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    const gradient = Array.from(container.querySelectorAll("div")).find((d) =>
      d.style.background.includes("linear-gradient"),
    );
    expect(gradient).toBeTruthy();
  });

  it("pins the video and poster to the viewport when hero_background_fixed is set", () => {
    const { container } = renderVideoHero({
      hero_video: VIDEO,
      hero_video_poster: POSTER,
      hero_background_fixed: true,
    });
    const videoWrapper = container.querySelector("video")?.closest("div") as HTMLElement;
    expect(videoWrapper.className).toContain("fixed");
    expect(videoWrapper.className).toContain("-z-10");
    expect(posterWrapperOf(container)?.className).toContain("fixed");
  });
});
