import { describe, it, expect, vi, afterEach } from "vitest";
import { render, act, fireEvent } from "@testing-library/react";
import { HeroBackground } from "@/components/public/hero/HeroBackground";
import type { Page } from "@/types";

const VIDEO = "https://cdn.example/clip.mp4";
const POSTER = "https://cdn.example/still.jpg";

/**
 * Install a matchMedia stub that reports the given viewport. `useMinWidth` reads
 * `matchMedia(...).matches` in an effect, so this decides whether the hero mounts
 * the <video> (desktop) or stays on the poster still (mobile) — a real mount gate,
 * not a CSS visibility toggle.
 */
function setViewport(isDesktop: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: isDesktop,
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

afterEach(() => {
  vi.restoreAllMocks();
});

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
 *  position class. Find that wrapper from the poster <img>. */
function posterWrapperOf(container: HTMLElement): HTMLElement | null {
  const img = container.querySelector("img");
  return (img?.closest("div.overflow-hidden") as HTMLElement | null) ?? null;
}

describe("HeroBackground — video with poster still", () => {
  it("on desktop mounts the video (with native poster) and NOT the poster image", () => {
    setViewport(true);
    const { container } = renderVideoHero({ hero_video: VIDEO, hero_video_poster: POSTER });

    const video = container.querySelector("video");
    expect(video).not.toBeNull();
    expect(video?.getAttribute("poster")).toBe(POSTER);
    // Desktop shows the live video only — no separate poster <img> is rendered.
    expect(container.querySelector("img")).toBeNull();
  });

  it("on mobile does NOT mount the video at all — only the poster still", () => {
    setViewport(false);
    const { container } = renderVideoHero({ hero_video: VIDEO, hero_video_poster: POSTER });

    // The whole point of the fallback: the phone never sources/downloads the clip.
    expect(container.querySelector("video")).toBeNull();
    const posterImg = container.querySelector("img");
    expect(posterImg?.getAttribute("src")).toBe(POSTER);
  });

  it("plays the video at every width when no poster is set (even on mobile)", () => {
    setViewport(false);
    const { container } = renderVideoHero({ hero_video: VIDEO });
    const video = container.querySelector("video");
    expect(video).not.toBeNull();
    expect(video?.getAttribute("poster")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
  });

  it("falls back to the poster still when the video fails", () => {
    setViewport(true);
    const { container } = renderVideoHero({ hero_video: VIDEO, hero_video_poster: POSTER });

    act(() => {
      fireEvent.error(container.querySelector("video")!);
    });

    expect(container.querySelector("video")).toBeNull();
    expect(container.querySelector("img")?.getAttribute("src")).toBe(POSTER);
    // Overlay still drawn over the poster.
    const overlay = Array.from(container.querySelectorAll("div")).find(
      (d) => d.style.opacity === "0.5",
    );
    expect(overlay).toBeTruthy();
  });

  it("falls back to the gradient when the video fails and there is no poster", () => {
    setViewport(true);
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

  it("pins the video to the viewport when hero_background_fixed is set (desktop)", () => {
    setViewport(true);
    const { container } = renderVideoHero({
      hero_video: VIDEO,
      hero_video_poster: POSTER,
      hero_background_fixed: true,
    });
    const videoWrapper = container.querySelector("video")?.closest("div") as HTMLElement;
    expect(videoWrapper.className).toContain("fixed");
    expect(videoWrapper.className).toContain("-z-10");
  });

  it("pins the poster still to the viewport when fixed (mobile)", () => {
    setViewport(false);
    const { container } = renderVideoHero({
      hero_video: VIDEO,
      hero_video_poster: POSTER,
      hero_background_fixed: true,
    });
    expect(posterWrapperOf(container)?.className).toContain("fixed");
    expect(posterWrapperOf(container)?.className).toContain("-z-10");
  });
});

describe("HeroBackground — descriptions nobody sees", () => {
  it("names the video, and the still that stands in for it", () => {
    const page = { hero_video: VIDEO, hero_video_poster: POSTER, hero_video_description: "Couples dancing on a terrace" };
    setViewport(true);
    expect(renderVideoHero(page).container.querySelector("video")?.getAttribute("aria-label")).toBe("Couples dancing on a terrace");
    setViewport(false);
    expect(renderVideoHero(page).container.querySelector("img")?.getAttribute("alt")).toBe("Couples dancing on a terrace");
  });

  it("publishes the header image's alt text, and keeps an undescribed image decorative", () => {
    const image = (alt?: string) => render(
      <HeroBackground
        page={{ hero_background_type: "image", hero_image_alt: alt } as unknown as Page}
        effectiveHeroImage={POSTER}
        effectiveColorHeroOverlay="rgba(0,0,0,0.5)"
        effectiveColorPrimary="#000"
        effectiveColorGradientEnd="#111"
        getGradientStyle={(a, b) => `linear-gradient(${a}, ${b})`}
      />,
    ).container.querySelector("img");
    expect(image("A salsa class")?.getAttribute("alt")).toBe("A salsa class");
    expect(image("A salsa class")?.hasAttribute("aria-hidden")).toBe(false);
    expect(image()?.getAttribute("alt")).toBe("");
    expect(image()?.getAttribute("aria-hidden")).toBe("true");
  });
});
