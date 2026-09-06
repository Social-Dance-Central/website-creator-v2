import { describe, it, expect } from "vitest";
import {
  VARIANT_WIDTHS,
  RASTER_EXT,
  isRasterKey,
  isRasterUrl,
  isVariantKey,
  variantKeyForKey,
  variantUrlForUrl,
  variantSrcSet,
} from "../image-variants.js";

const BASE = "https://media.socialdancecentral.com";

describe("VARIANT_WIDTHS", () => {
  it("is a sorted ascending ladder", () => {
    const sorted = [...VARIANT_WIDTHS].sort((a, b) => a - b);
    expect([...VARIANT_WIDTHS]).toEqual(sorted);
  });
});

describe("RASTER_EXT / isRasterKey / isRasterUrl", () => {
  it("matches jpg/jpeg/png/webp (any case)", () => {
    expect(RASTER_EXT.test("a.jpg")).toBe(true);
    expect(RASTER_EXT.test("a.jpeg")).toBe(true);
    expect(RASTER_EXT.test("a.PNG")).toBe(true);
    expect(RASTER_EXT.test("a.WebP")).toBe(true);
  });

  it("rejects svg/gif and extensionless", () => {
    expect(RASTER_EXT.test("a.svg")).toBe(false);
    expect(RASTER_EXT.test("a.gif")).toBe(false);
    expect(RASTER_EXT.test("a")).toBe(false);
  });

  it("isRasterKey works on R2 keys", () => {
    expect(isRasterKey("pages/abc/DSC05094.jpg")).toBe(true);
    expect(isRasterKey("uploads/logo.png")).toBe(true);
    expect(isRasterKey("pages/abc/media/icon.svg")).toBe(false);
  });

  it("isRasterUrl works on full URLs and query strings", () => {
    expect(isRasterUrl(`${BASE}/pages/abc/DSC05094.jpg`)).toBe(true);
    expect(isRasterUrl(`${BASE}/pages/abc/DSC05094.jpg?v=2`)).toBe(true);
    expect(isRasterUrl(`${BASE}/pages/abc/logo.svg`)).toBe(false);
    expect(isRasterUrl("blob:https://app/x")).toBe(false);
  });
});

describe("isVariantKey", () => {
  it("matches generated variant keys/URLs (any case)", () => {
    expect(isVariantKey("pages/abc/DSC05094.jpg__w600.webp")).toBe(true);
    expect(isVariantKey("uploads/logo.png__w200.webp")).toBe(true);
    expect(isVariantKey(`${BASE}/pages/abc/x.jpg__w2048.webp`)).toBe(true);
    expect(isVariantKey("pages/abc/X.JPG__W600.WEBP")).toBe(true);
  });

  it("rejects originals (incl. plain .webp) and non-variants", () => {
    expect(isVariantKey("pages/abc/DSC05094.jpg")).toBe(false);
    expect(isVariantKey("pages/abc/photo.webp")).toBe(false);
    expect(isVariantKey("pages/abc/logo.svg")).toBe(false);
  });
});

describe("variantKeyForKey", () => {
  it("appends __w{n}.webp to the full key (extension retained)", () => {
    expect(variantKeyForKey("pages/abc/DSC05094.jpg", 600)).toBe(
      "pages/abc/DSC05094.jpg__w600.webp",
    );
    expect(variantKeyForKey("uploads/logo.png", 400)).toBe(
      "uploads/logo.png__w400.webp",
    );
    expect(variantKeyForKey("pages/id/media/photo.jpeg", 1200)).toBe(
      "pages/id/media/photo.jpeg__w1200.webp",
    );
  });

  it("keeps the extension so .jpg and .png never collide", () => {
    expect(variantKeyForKey("pages/x/banner.jpg", 600)).toBe(
      "pages/x/banner.jpg__w600.webp",
    );
    expect(variantKeyForKey("pages/x/banner.png", 600)).toBe(
      "pages/x/banner.png__w600.webp",
    );
    expect(variantKeyForKey("pages/x/banner.jpg", 600)).not.toBe(
      variantKeyForKey("pages/x/banner.png", 600),
    );
  });

  it("handles uppercase extensions", () => {
    expect(variantKeyForKey("pages/abc/IMG.JPG", 200)).toBe(
      "pages/abc/IMG.JPG__w200.webp",
    );
  });
});

describe("variantUrlForUrl", () => {
  it("appends the variant suffix to the pathname, preserving origin", () => {
    expect(variantUrlForUrl(`${BASE}/pages/abc/DSC05094.jpg`, 600)).toBe(
      `${BASE}/pages/abc/DSC05094.jpg__w600.webp`,
    );
    expect(variantUrlForUrl(`${BASE}/uploads/logo.png`, 400)).toBe(
      `${BASE}/uploads/logo.png__w400.webp`,
    );
    expect(variantUrlForUrl(`${BASE}/pages/id/media/p.jpeg`, 1200)).toBe(
      `${BASE}/pages/id/media/p.jpeg__w1200.webp`,
    );
  });

  it("preserves the query string", () => {
    expect(variantUrlForUrl(`${BASE}/pages/abc/x.jpg?v=2`, 900)).toBe(
      `${BASE}/pages/abc/x.jpg__w900.webp?v=2`,
    );
  });

  it("returns non-raster URLs unchanged", () => {
    expect(variantUrlForUrl(`${BASE}/pages/abc/logo.svg`, 600)).toBe(
      `${BASE}/pages/abc/logo.svg`,
    );
    expect(variantUrlForUrl(`${BASE}/pages/abc/anim.gif`, 600)).toBe(
      `${BASE}/pages/abc/anim.gif`,
    );
  });

  it("returns non-parseable strings unchanged", () => {
    expect(variantUrlForUrl("/media/x.jpg", 600)).toBe("/media/x.jpg");
    expect(variantUrlForUrl("not a url", 600)).toBe("not a url");
  });
});

describe("variantSrcSet", () => {
  it("builds a '{url} {w}w, …' string", () => {
    expect(variantSrcSet(`${BASE}/pages/abc/x.jpg`, [300, 600])).toBe(
      `${BASE}/pages/abc/x.jpg__w300.webp 300w, ${BASE}/pages/abc/x.jpg__w600.webp 600w`,
    );
  });

  it("returns '' for non-raster URLs", () => {
    expect(variantSrcSet(`${BASE}/pages/abc/logo.svg`, [300, 600])).toBe("");
  });
});
