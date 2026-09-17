// @vitest-environment node
import { describe, it, expect } from "vitest";
import {
  VARIANT_WIDTHS,
  NEAR_LOSSLESS_WIDTHS,
  VARIANT_VERSION,
  RASTER_EXT,
  isRasterKey,
  isRasterUrl,
  isVariantKey,
  variantKeyForKey,
  variantUrlForUrl,
  variantSrcSet,
  webpQualityForWidth,
  avifQualityForWidth,
} from "../image-variants.js";

const BASE = "https://media.socialdancecentral.com";

describe("VARIANT_WIDTHS", () => {
  it("is a sorted ascending ladder", () => {
    const sorted = [...VARIANT_WIDTHS].sort((a, b) => a - b);
    expect([...VARIANT_WIDTHS]).toEqual(sorted);
  });

  it("keeps the 2560 retina/hero rung and drops the trimmed 200/3840 rungs", () => {
    expect([...VARIANT_WIDTHS]).toContain(2560);
    expect([...VARIANT_WIDTHS]).not.toContain(3840);
    expect([...VARIANT_WIDTHS]).not.toContain(200);
  });
});

describe("webpQualityForWidth", () => {
  it("gives the large hero-only rungs (>=2560) quality 90", () => {
    expect(webpQualityForWidth(2560)).toBe(90);
    expect(webpQualityForWidth(3840)).toBe(90);
  });

  it("gives every smaller rung quality 85", () => {
    for (const w of [200, 400, 600, 900, 1200, 1600, 2048]) {
      expect(webpQualityForWidth(w)).toBe(85);
    }
  });
});

describe("avifQualityForWidth", () => {
  it("gives the large hero-only rungs (>=2560) quality 78", () => {
    expect(avifQualityForWidth(2560)).toBe(78);
    expect(avifQualityForWidth(3840)).toBe(78);
  });

  it("gives every smaller rung quality 70", () => {
    for (const w of [200, 400, 600, 900, 1200, 1600, 2048]) {
      expect(avifQualityForWidth(w)).toBe(70);
    }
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
  it("matches legacy (v1) variant keys/URLs (any case)", () => {
    expect(isVariantKey("pages/abc/DSC05094.jpg__w600.webp")).toBe(true);
    expect(isVariantKey("uploads/logo.png__w200.webp")).toBe(true);
    expect(isVariantKey(`${BASE}/pages/abc/x.jpg__w2048.webp`)).toBe(true);
    expect(isVariantKey("pages/abc/X.JPG__W600.WEBP")).toBe(true);
  });

  it("matches versioned (v2) webp + avif variant keys", () => {
    expect(isVariantKey("pages/abc/DSC05094.jpg__w600.v2.webp")).toBe(true);
    expect(isVariantKey("pages/abc/DSC05094.jpg__w600.v2.avif")).toBe(true);
    expect(isVariantKey(`${BASE}/pages/abc/x.jpg__w2048.v2.avif`)).toBe(true);
    expect(isVariantKey("pages/abc/X.JPG__W600.V2.AVIF")).toBe(true);
  });

  it("recognizes near-lossless variant keys (v1 `.nl.webp` and v2 `.v2.nl.webp`)", () => {
    expect(isVariantKey("uploads/logo.png__w400.nl.webp")).toBe(true);
    expect(isVariantKey(`${BASE}/pages/abc/logo.png__w200.nl.webp`)).toBe(true);
    expect(isVariantKey("pages/abc/LOGO.PNG__W800.NL.WEBP")).toBe(true);
    expect(isVariantKey("uploads/logo.png__w400.v2.nl.webp")).toBe(true);
    expect(isVariantKey("pages/abc/LOGO.PNG__W800.V2.NL.WEBP")).toBe(true);
  });

  it("rejects originals (incl. plain .webp) and non-variants", () => {
    expect(isVariantKey("pages/abc/DSC05094.jpg")).toBe(false);
    expect(isVariantKey("pages/abc/photo.webp")).toBe(false);
    expect(isVariantKey("pages/abc/logo.svg")).toBe(false);
  });
});

describe("variantKeyForKey", () => {
  // The current variant-key version, asserted once so a VARIANT_VERSION bump
  // surfaces here rather than silently drifting the hardcoded expectations below.
  it("is on version v2", () => {
    expect(VARIANT_VERSION).toBe("v2");
  });

  it("appends __w{n}.v2.webp to the full key (extension retained)", () => {
    expect(variantKeyForKey("pages/abc/DSC05094.jpg", 600)).toBe(
      "pages/abc/DSC05094.jpg__w600.v2.webp",
    );
    expect(variantKeyForKey("uploads/logo.png", 400)).toBe(
      "uploads/logo.png__w400.v2.webp",
    );
    expect(variantKeyForKey("pages/id/media/photo.jpeg", 1200)).toBe(
      "pages/id/media/photo.jpeg__w1200.v2.webp",
    );
  });

  it("swaps the extension to .avif for the avif format", () => {
    expect(variantKeyForKey("pages/abc/DSC05094.jpg", 600, "lossy", "avif")).toBe(
      "pages/abc/DSC05094.jpg__w600.v2.avif",
    );
    expect(variantKeyForKey("uploads/photo.png", 1200, "lossy", "avif")).toBe(
      "uploads/photo.png__w1200.v2.avif",
    );
  });

  it("keeps the extension so .jpg and .png never collide", () => {
    expect(variantKeyForKey("pages/x/banner.jpg", 600)).toBe(
      "pages/x/banner.jpg__w600.v2.webp",
    );
    expect(variantKeyForKey("pages/x/banner.png", 600)).toBe(
      "pages/x/banner.png__w600.v2.webp",
    );
    expect(variantKeyForKey("pages/x/banner.jpg", 600)).not.toBe(
      variantKeyForKey("pages/x/banner.png", 600),
    );
  });

  it("handles uppercase extensions", () => {
    expect(variantKeyForKey("pages/abc/IMG.JPG", 200)).toBe(
      "pages/abc/IMG.JPG__w200.v2.webp",
    );
  });

  it("inserts `.nl` before the extension for the nearLossless profile", () => {
    expect(variantKeyForKey("uploads/logo.png", 400, "nearLossless")).toBe(
      "uploads/logo.png__w400.v2.nl.webp",
    );
    // Explicit lossy matches the default.
    expect(variantKeyForKey("uploads/logo.png", 400, "lossy")).toBe(
      "uploads/logo.png__w400.v2.webp",
    );
  });
});

describe("variantUrlForUrl", () => {
  it("appends the variant suffix to the pathname, preserving origin", () => {
    expect(variantUrlForUrl(`${BASE}/pages/abc/DSC05094.jpg`, 600)).toBe(
      `${BASE}/pages/abc/DSC05094.jpg__w600.v2.webp`,
    );
    expect(variantUrlForUrl(`${BASE}/uploads/logo.png`, 400)).toBe(
      `${BASE}/uploads/logo.png__w400.v2.webp`,
    );
    expect(variantUrlForUrl(`${BASE}/pages/id/media/p.jpeg`, 1200)).toBe(
      `${BASE}/pages/id/media/p.jpeg__w1200.v2.webp`,
    );
  });

  it("swaps the extension to .avif for the avif format", () => {
    expect(variantUrlForUrl(`${BASE}/pages/abc/DSC05094.jpg`, 600, "lossy", "avif")).toBe(
      `${BASE}/pages/abc/DSC05094.jpg__w600.v2.avif`,
    );
  });

  it("preserves the query string", () => {
    expect(variantUrlForUrl(`${BASE}/pages/abc/x.jpg?v=2`, 900)).toBe(
      `${BASE}/pages/abc/x.jpg__w900.v2.webp?v=2`,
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

  it("inserts `.nl` for the nearLossless profile", () => {
    expect(variantUrlForUrl(`${BASE}/uploads/logo.png`, 400, "nearLossless")).toBe(
      `${BASE}/uploads/logo.png__w400.v2.nl.webp`,
    );
    expect(variantUrlForUrl(`${BASE}/uploads/logo.png?v=2`, 200, "nearLossless")).toBe(
      `${BASE}/uploads/logo.png__w200.v2.nl.webp?v=2`,
    );
  });
});

describe("NEAR_LOSSLESS_WIDTHS", () => {
  it("is the small logo-only set [400, 800]", () => {
    expect([...NEAR_LOSSLESS_WIDTHS]).toEqual([400, 800]);
  });
});

describe("variantSrcSet", () => {
  it("builds a '{url} {w}w, …' string of webp variants by default", () => {
    expect(variantSrcSet(`${BASE}/pages/abc/x.jpg`, [300, 600])).toBe(
      `${BASE}/pages/abc/x.jpg__w300.v2.webp 300w, ${BASE}/pages/abc/x.jpg__w600.v2.webp 600w`,
    );
  });

  it("builds avif variant URLs when format is avif", () => {
    expect(variantSrcSet(`${BASE}/pages/abc/x.jpg`, [300, 600], "avif")).toBe(
      `${BASE}/pages/abc/x.jpg__w300.v2.avif 300w, ${BASE}/pages/abc/x.jpg__w600.v2.avif 600w`,
    );
  });

  it("returns '' for non-raster URLs", () => {
    expect(variantSrcSet(`${BASE}/pages/abc/logo.svg`, [300, 600])).toBe("");
  });
});
