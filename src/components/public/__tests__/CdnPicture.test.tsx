import { describe, it, expect, afterEach, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { CdnPicture } from "@/components/public/CdnPicture";

const MEDIA = "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg";
const EXTERNAL = "https://example.com/photo.jpg";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("CdnPicture", () => {
  it("renders <source avif> then <source webp> then <img> for a media-CDN image", () => {
    const { container } = render(
      <CdnPicture url={MEDIA} displayWidth={600} widths={[300, 600, 900]} alt="Photo" />,
    );
    const picture = container.querySelector("picture");
    expect(picture).toBeTruthy();
    const sources = picture?.querySelectorAll("source") ?? [];
    // AVIF must precede WebP so capable browsers pick the denser format first.
    expect(sources[0]?.getAttribute("type")).toBe("image/avif");
    expect(sources[1]?.getAttribute("type")).toBe("image/webp");
    expect(sources[0]?.getAttribute("srcset")).toContain(".v2.avif");
    expect(sources[1]?.getAttribute("srcset")).toContain(".v2.webp");

    const img = picture?.querySelector("img");
    expect(img?.getAttribute("src")).toContain("__w600.v2.webp");
  });

  it("passes through img attributes (className, loading, width, height)", () => {
    const { container } = render(
      <CdnPicture
        url={MEDIA}
        displayWidth={600}
        widths={[600]}
        alt="Photo"
        className="w-full object-cover"
        loading="lazy"
        width={800}
        height={600}
      />,
    );
    const img = container.querySelector("img");
    expect(img?.getAttribute("class")).toBe("w-full object-cover");
    expect(img?.getAttribute("loading")).toBe("lazy");
    expect(img?.getAttribute("width")).toBe("800");
    expect(img?.getAttribute("height")).toBe("600");
  });

  it("renders a bare <img> (no sources) for a non-media URL", () => {
    const { container } = render(
      <CdnPicture url={EXTERNAL} displayWidth={600} widths={[300, 600]} alt="Photo" />,
    );
    expect(container.querySelectorAll("source")).toHaveLength(0);
    expect(container.querySelector("img")?.getAttribute("src")).toBe(EXTERNAL);
  });

  it("nearLossless (logo) profile renders no <source>s, just the `.nl.webp` img", () => {
    const { container } = render(
      <CdnPicture
        url={MEDIA}
        displayWidth={400}
        widths={[400]}
        alt="Logo"
        profile="nearLossless"
      />,
    );
    expect(container.querySelectorAll("source")).toHaveLength(0);
    expect(container.querySelector("img")?.getAttribute("src")).toContain(".v2.nl.webp");
  });

  it("onError neutralizes the <source>s and stages variant → CF transform → raw original", () => {
    const { container } = render(
      <CdnPicture url={MEDIA} displayWidth={600} widths={[600]} alt="Photo" />,
    );
    const picture = container.querySelector("picture") as HTMLPictureElement;
    const img = picture.querySelector("img") as HTMLImageElement;
    expect(picture.querySelectorAll("source").length).toBeGreaterThan(0);
    expect(img.getAttribute("src")).not.toContain("/cdn-cgi/image/");

    // 1st error: the matching <source>s must stop shadowing the <img> src (else
    // the browser keeps rendering the 404'd variant → alt text). They are
    // neutralized in place — `media="not all"` + no srcset — NOT detached, so
    // React (which owns them) can still unmount the <picture> without a
    // removeChild NotFoundError. The src swaps to the Cloudflare runtime transform.
    fireEvent.error(img);
    const sources = picture.querySelectorAll("source");
    expect(sources.length).toBeGreaterThan(0); // still in the DOM for React
    for (const source of sources) {
      expect(source.getAttribute("media")).toBe("not all");
      expect(source.getAttribute("srcset")).toBeNull();
    }
    expect(img.dataset.variantFallback).toBe("cf");
    expect(img.getAttribute("src")).toContain("/cdn-cgi/image/");
    expect(img.getAttribute("srcset") ?? "").toBe("");

    // 2nd error (CF transform also failed): fall back to the raw original bytes.
    fireEvent.error(img);
    expect(img.dataset.variantFallback).toBe("original");
    expect(img.getAttribute("src")).toBe(MEDIA);

    // 3rd error: no further change (no reload loop).
    fireEvent.error(img);
    expect(img.getAttribute("src")).toBe(MEDIA);
  });
});
