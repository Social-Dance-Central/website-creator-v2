import { describe, it, expect, afterEach, vi } from "vitest";
import {
  cdnImage,
  cdnImageSrcSet,
  cdnFallbackUrl,
  cdnPictureSources,
  handleImgVariantError,
  imgVariantRecoveryRef,
} from "@/lib/public/image-cdn";
import type { SyntheticEvent } from "react";

const MEDIA = "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg";
const MEDIA_SVG = "https://media.socialdancecentral.com/pages/abc/logo.svg";
const SUPABASE =
  "https://ulcafjgfykbajfbwivso.supabase.co/storage/v1/object/public/event-images/x/y.jpg";
const CF_PREFIX = "https://media.socialdancecentral.com/cdn-cgi/image/";

/** Force the precomputed-variant path off (fall back to Cloudflare). */
function precomputedOff() {
  vi.stubEnv("VITE_ENABLE_PRECOMPUTED_VARIANTS", "false");
}

/** Kill the Cloudflare fallback path. */
function cfOff() {
  vi.stubEnv("VITE_ENABLE_CF_IMAGE_RESIZE", "false");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("cdnImage (precomputed variants — default path)", () => {
  it("rewrites a media-CDN raster URL to the nearest ladder variant", () => {
    // 600 is on the ladder → exact. Suffix is appended (extension retained).
    expect(cdnImage(MEDIA, { width: 600 })).toBe(
      "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w600.v2.webp",
    );
  });

  it("snaps a non-ladder width up to the nearest ladder rung", () => {
    // 300 → 400 (nearest rung ≥ 300).
    expect(cdnImage(MEDIA, { width: 300 })).toBe(
      "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w400.v2.webp",
    );
  });

  it("clamps widths beyond the ladder max to the largest rung", () => {
    // Ladder now tops out at 2560 (the 3840 rung was trimmed).
    expect(cdnImage(MEDIA, { width: 5000 })).toBe(
      "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w2560.v2.webp",
    );
  });

  it("resolves 2560 to its own rung and clamps a 4K (3840) request down to 2560", () => {
    expect(cdnImage(MEDIA, { width: 2560 })).toBe(
      "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w2560.v2.webp",
    );
    // 3840 is no longer a rung → snaps up to the largest surviving rung, 2560.
    expect(cdnImage(MEDIA, { width: 3840 })).toBe(
      "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w2560.v2.webp",
    );
  });

  it("passes Supabase / external / blob / data / relative / svg URLs through unchanged", () => {
    expect(cdnImage(SUPABASE, { width: 600 })).toBe(SUPABASE);
    expect(cdnImage("https://example.com/a.jpg", { width: 600 })).toBe("https://example.com/a.jpg");
    expect(cdnImage("blob:https://app/x", { width: 600 })).toBe("blob:https://app/x");
    expect(cdnImage("data:image/png;base64,AAAA", { width: 600 })).toBe("data:image/png;base64,AAAA");
    expect(cdnImage("/media/DSC05094.jpg", { width: 600 })).toBe("/media/DSC05094.jpg");
    // A media-CDN SVG is not a raster → falls through to CF, which leaves the
    // pathname alone (still an svg) — but is NOT a variant .webp.
    expect(cdnImage(MEDIA_SVG, { width: 600 })).not.toContain("__w");
  });
});

describe("cdnImage (nearLossless profile — logos)", () => {
  it("rewrites to a `.nl.webp` variant, snapping to the near-lossless ladder", () => {
    // 400 is on the near-lossless ladder → exact.
    expect(cdnImage(MEDIA, { width: 400, profile: "nearLossless" })).toBe(
      "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w400.v2.nl.webp",
    );
  });

  it("snaps a non-ladder width up to the nearest near-lossless rung", () => {
    // 300 → 400; 500 → 800; beyond 800 clamps to 800.
    expect(cdnImage(MEDIA, { width: 300, profile: "nearLossless" })).toBe(
      "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w400.v2.nl.webp",
    );
    expect(cdnImage(MEDIA, { width: 500, profile: "nearLossless" })).toBe(
      "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w800.v2.nl.webp",
    );
    expect(cdnImage(MEDIA, { width: 2000, profile: "nearLossless" })).toBe(
      "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w800.v2.nl.webp",
    );
  });

  it("passes non-media URLs through unchanged", () => {
    expect(cdnImage(SUPABASE, { width: 400, profile: "nearLossless" })).toBe(SUPABASE);
  });

  it("an explicit lossy profile matches the default (no `.nl`)", () => {
    expect(cdnImage(MEDIA, { width: 600, profile: "lossy" })).toBe(
      cdnImage(MEDIA, { width: 600 }),
    );
  });
});

describe("cdnImage (Cloudflare fallback path — precomputed disabled)", () => {
  it("rewrites a media-CDN URL to a /cdn-cgi/image transform", () => {
    precomputedOff();
    expect(cdnImage(MEDIA, { width: 600 })).toBe(
      `${CF_PREFIX}width=600,quality=75,format=auto,fit=scale-down/pages/abc/DSC05094.jpg`,
    );
  });

  it("respects a custom quality", () => {
    precomputedOff();
    expect(cdnImage(MEDIA, { width: 300, quality: 60 })).toContain("width=300,quality=60,");
  });

  it("returns the original when both paths are disabled", () => {
    precomputedOff();
    cfOff();
    expect(cdnImage(MEDIA, { width: 600 })).toBe(MEDIA);
  });
});

describe("cdnImageSrcSet (precomputed variants — default path)", () => {
  it("builds a variant srcSet, snapping widths to the ladder and deduping", () => {
    // [300,600] → [400,600] (300 snaps to 400).
    expect(cdnImageSrcSet(MEDIA, [300, 600])).toBe(
      "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w400.v2.webp 400w, " +
        "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w600.v2.webp 600w",
    );
  });

  it("returns '' for non-media URLs", () => {
    expect(cdnImageSrcSet(SUPABASE, [300, 600])).toBe("");
  });
});

describe("cdnImageSrcSet (Cloudflare fallback path — precomputed disabled)", () => {
  it("builds a /cdn-cgi/image srcSet at the requested widths", () => {
    precomputedOff();
    expect(cdnImageSrcSet(MEDIA, [300, 600])).toBe(
      `${CF_PREFIX}width=300,quality=75,format=auto,fit=scale-down/pages/abc/DSC05094.jpg 300w, ` +
        `${CF_PREFIX}width=600,quality=75,format=auto,fit=scale-down/pages/abc/DSC05094.jpg 600w`,
    );
  });

  it("returns '' when both paths are disabled", () => {
    precomputedOff();
    cfOff();
    expect(cdnImageSrcSet(MEDIA, [300, 600])).toBe("");
  });
});

describe("cdnFallbackUrl", () => {
  it("always builds the Cloudflare transform, ignoring the precomputed gate", () => {
    // Even though precomputed variants are enabled by default, the fallback URL
    // is the Cloudflare runtime transform (used by onError recovery).
    expect(cdnFallbackUrl(MEDIA, 900)).toBe(
      `${CF_PREFIX}width=900,quality=75,format=auto,fit=scale-down/pages/abc/DSC05094.jpg`,
    );
  });

  it("returns the original when the Cloudflare path is disabled", () => {
    cfOff();
    expect(cdnFallbackUrl(MEDIA, 900)).toBe(MEDIA);
  });

  it("returns non-media URLs unchanged", () => {
    expect(cdnFallbackUrl(SUPABASE, 900)).toBe(SUPABASE);
  });
});

describe("cdnPictureSources (precomputed variants — default path)", () => {
  it("returns AVIF + WebP srcSets snapped/deduped to the ladder, plus a WebP img src", () => {
    const s = cdnPictureSources(MEDIA, {
      widths: [300, 600, 900],
      displayWidth: 600,
      sizes: "50vw",
    });
    expect(s.avif).toBe(
      "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w400.v2.avif 400w, " +
        "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w600.v2.avif 600w, " +
        "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w900.v2.avif 900w",
    );
    expect(s.webp).toBe(
      "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w400.v2.webp 400w, " +
        "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w600.v2.webp 600w, " +
        "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w900.v2.webp 900w",
    );
    // img src is the nearest single WebP variant to the display width.
    expect(s.imgSrc).toBe(
      "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w600.v2.webp",
    );
    expect(s.sizes).toBe("50vw");
  });

  it("returns only a CF-transform imgSrc (no sources) for non-media URLs", () => {
    const s = cdnPictureSources(SUPABASE, { widths: [300, 600], displayWidth: 600 });
    expect(s.avif).toBeUndefined();
    expect(s.webp).toBeUndefined();
    expect(s.imgSrc).toBe(SUPABASE);
  });

  it("returns only a CF-transform imgSrc when precomputed variants are disabled", () => {
    precomputedOff();
    const s = cdnPictureSources(MEDIA, { widths: [300, 600], displayWidth: 600 });
    expect(s.avif).toBeUndefined();
    expect(s.webp).toBeUndefined();
    expect(s.imgSrc).toBe(
      `${CF_PREFIX}width=600,quality=75,format=auto,fit=scale-down/pages/abc/DSC05094.jpg`,
    );
  });

  it("nearLossless (logos) returns no sources — a plain `.nl.webp` img", () => {
    const s = cdnPictureSources(MEDIA, {
      widths: [400],
      displayWidth: 400,
      profile: "nearLossless",
    });
    expect(s.avif).toBeUndefined();
    expect(s.webp).toBeUndefined();
    expect(s.imgSrc).toBe(
      "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg__w400.v2.nl.webp",
    );
  });
});

describe("handleImgVariantError (onError fallback inside <picture>)", () => {
  function makePicture(): { picture: HTMLPictureElement; img: HTMLImageElement } {
    const picture = document.createElement("picture");
    const avif = document.createElement("source");
    avif.type = "image/avif";
    avif.srcset = `${MEDIA}__w600.v2.avif 600w`;
    const webp = document.createElement("source");
    webp.type = "image/webp";
    webp.srcset = `${MEDIA}__w600.v2.webp 600w`;
    const img = document.createElement("img");
    img.setAttribute("srcset", `${MEDIA}__w600.v2.webp 600w`);
    picture.append(avif, webp, img);
    return { picture, img };
  }

  function fire(handler: (e: SyntheticEvent<HTMLImageElement>) => void, img: HTMLImageElement) {
    handler({ currentTarget: img } as unknown as SyntheticEvent<HTMLImageElement>);
  }

  it("removes the <source> siblings so the fallback src is honored, then uses the CF transform", () => {
    const { picture, img } = makePicture();
    fire(handleImgVariantError(MEDIA), img);
    // <source> precedence is the whole bug — they must be gone.
    expect(picture.querySelectorAll("source")).toHaveLength(0);
    expect(img.getAttribute("srcset")).toBe("");
    expect(img.src).toBe(cdnFallbackUrl(MEDIA, 900)); // jsdom naturalWidth 0 → 900
    expect(img.dataset.variantFallback).toBe("cf");
  });

  it("asks the CF transform for the rendered width times the pixel density (capped at 3x)", () => {
    const { img } = makePicture();
    Object.defineProperty(img, "width", { value: 320, configurable: true });
    const win = img.ownerDocument.defaultView!;
    const original = win.devicePixelRatio;
    try {
      Object.defineProperty(win, "devicePixelRatio", { value: 2, configurable: true });
      fire(handleImgVariantError(MEDIA), img);
      expect(img.src).toBe(cdnFallbackUrl(MEDIA, 640));

      const { img: img4x } = makePicture();
      Object.defineProperty(img4x, "width", { value: 320, configurable: true });
      Object.defineProperty(win, "devicePixelRatio", { value: 4, configurable: true });
      fire(handleImgVariantError(MEDIA), img4x);
      expect(img4x.src).toBe(cdnFallbackUrl(MEDIA, 960));
    } finally {
      Object.defineProperty(win, "devicePixelRatio", { value: original, configurable: true });
    }
  });

  it("falls back to the raw original on a second error (CF transform also failed)", () => {
    const { img } = makePicture();
    const handler = handleImgVariantError(MEDIA);
    fire(handler, img); // → CF transform
    fire(handler, img); // → raw original
    expect(img.src).toBe(MEDIA);
    expect(img.dataset.variantFallback).toBe("original");
  });

  it("stops after the original — no reload loop", () => {
    const { img } = makePicture();
    const handler = handleImgVariantError(MEDIA);
    fire(handler, img);
    fire(handler, img);
    img.setAttribute("src", "sentinel");
    fire(handler, img); // stage 'original' → early return, src untouched
    expect(img.getAttribute("src")).toBe("sentinel");
  });

  it("goes straight to the raw original on the first error when CF is disabled", () => {
    cfOff();
    const { img } = makePicture();
    fire(handleImgVariantError(MEDIA), img);
    expect(img.src).toBe(MEDIA);
    expect(img.dataset.variantFallback).toBe("original");
  });
});

describe("imgVariantRecoveryRef (variant failed before hydration)", () => {
  function makeImg(state: { complete: boolean; naturalWidth: number; currentSrc: string }) {
    const picture = document.createElement("picture");
    const source = document.createElement("source");
    source.srcset = `${MEDIA}__w600.v2.avif 600w`;
    const img = document.createElement("img");
    picture.append(source, img);
    for (const [prop, value] of Object.entries(state)) Object.defineProperty(img, prop, { value });
    return { picture, img };
  }

  it("runs the fallback for an image that finished without pixels", () => {
    const { picture, img } = makeImg({ complete: true, naturalWidth: 0, currentSrc: `${MEDIA}__w600.v2.avif` });
    imgVariantRecoveryRef(MEDIA)(img);
    expect(picture.querySelectorAll("source")).toHaveLength(0);
    expect(img.dataset.variantFallback).toBe("cf");
  });

  it("leaves loaded, still-loading and unmounted images alone", () => {
    const loaded = makeImg({ complete: true, naturalWidth: 1200, currentSrc: `${MEDIA}__w1200.v2.avif` });
    const loading = makeImg({ complete: false, naturalWidth: 0, currentSrc: "" });
    imgVariantRecoveryRef(MEDIA)(loaded.img);
    imgVariantRecoveryRef(MEDIA)(loading.img);
    imgVariantRecoveryRef(MEDIA)(null);
    expect(loaded.img.dataset.variantFallback).toBeUndefined();
    expect(loading.img.dataset.variantFallback).toBeUndefined();
    expect(loaded.picture.querySelectorAll("source")).toHaveLength(1);
  });
});
