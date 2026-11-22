import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import { BackgroundMedia } from "@/components/public/BackgroundMedia";

const MEDIA = "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg";
const MEDIA_MOBILE = "https://media.socialdancecentral.com/pages/abc/mobile.jpg";

describe("BackgroundMedia", () => {
  it("anchors the crop with object-position from the focal point", () => {
    const { container } = render(
      <BackgroundMedia image={MEDIA} focal={{ x: 0.25, y: 0.1 }} />,
    );
    const img = container.querySelector("img");
    expect(img?.style.objectPosition).toBe("25% 10%");
    expect(img?.className).toContain("object-cover");
  });

  it("defaults to center when no focal is set", () => {
    const { container } = render(<BackgroundMedia image={MEDIA} />);
    expect(container.querySelector("img")?.style.objectPosition).toBe("50% 50%");
  });

  it("renders a single image layer when no mobile image is set", () => {
    const { container } = render(<BackgroundMedia image={MEDIA} />);
    const imgs = container.querySelectorAll("img");
    expect(imgs).toHaveLength(1);
    // No visibility toggling class when there is only one layer.
    expect(imgs[0]?.className).not.toContain("md:block");
  });

  it("stacks a mobile layer with its own focal and md-visibility split", () => {
    const { container } = render(
      <BackgroundMedia
        image={MEDIA}
        imageMobile={MEDIA_MOBILE}
        focal={{ x: 0.5, y: 0.2 }}
        focalMobile={{ x: 0.5, y: 0.8 }}
      />,
    );
    const imgs = container.querySelectorAll("img");
    expect(imgs).toHaveLength(2);
    const desktop = imgs[0];
    const mobile = imgs[1];
    expect(desktop?.className).toContain("hidden md:block");
    expect(desktop?.style.objectPosition).toBe("50% 20%");
    expect(mobile?.className).toContain("block md:hidden");
    expect(mobile?.style.objectPosition).toBe("50% 80%");
  });

  it("renders the overlay only when overlayOpacity > 0", () => {
    const { container: none } = render(<BackgroundMedia image={MEDIA} overlayOpacity={0} />);
    // wrapper + inner transform layer are divs; no overlay div at opacity 0.
    expect(none.querySelectorAll("div")).toHaveLength(2);

    const { container: withOverlay } = render(
      <BackgroundMedia image={MEDIA} overlayOpacity={40} overlayColor="#123456" />,
    );
    const overlay = Array.from(withOverlay.querySelectorAll("div")).find(
      (d) => d.style.opacity === "0.4",
    );
    expect(overlay).toBeTruthy();
    expect(overlay?.style.backgroundColor).toBe("rgb(18, 52, 86)");
  });

  it("applies blur + zoom only when requested", () => {
    const { container } = render(<BackgroundMedia image={MEDIA} blur={8} zoom />);
    const layer = container.querySelector(".overflow-hidden > div") as HTMLElement;
    expect(layer.style.transform).toBe("scale(1.1)");
    expect(layer.style.filter).toBe("blur(8px)");
  });

  it("eager-loads with high fetch priority for above-the-fold heroes", () => {
    const { container } = render(<BackgroundMedia image={MEDIA} eager />);
    const img = container.querySelector("img");
    expect(img?.getAttribute("loading")).toBe("eager");
    expect(img?.getAttribute("fetchpriority")).toBe("high");
  });

  it("scrolls with its section by default (absolute, no fixed/-z-10) — wrapper AND overlay", () => {
    // Render WITH a nonzero overlay so the overlay layer is actually exercised:
    // otherwise an overlay made unconditionally `fixed -z-10` would slip through.
    const { container } = render(<BackgroundMedia image={MEDIA} overlayOpacity={40} />);
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain("absolute");
    expect(wrapper.className).not.toContain("fixed");
    expect(wrapper.className).not.toContain("-z-10");

    const overlay = Array.from(container.querySelectorAll("div")).find(
      (d) => d.style.opacity === "0.4",
    ) as HTMLElement;
    expect(overlay).toBeTruthy();
    expect(overlay.className).toContain("absolute");
    expect(overlay.className).not.toContain("fixed");
    expect(overlay.className).not.toContain("-z-10");
  });

  it("pins the layer and its overlay to the viewport when fixed", () => {
    const { container } = render(
      <BackgroundMedia image={MEDIA} fixed overlayOpacity={40} />,
    );
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).toContain("fixed");
    expect(wrapper.className).toContain("-z-10");
    expect(wrapper.className).not.toContain("absolute");
    const overlay = Array.from(container.querySelectorAll("div")).find(
      (d) => d.style.opacity === "0.4",
    );
    expect(overlay?.className).toContain("fixed");
    expect(overlay?.className).toContain("-z-10");
  });
});
