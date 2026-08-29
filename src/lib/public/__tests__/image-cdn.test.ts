import { describe, it, expect, afterEach, vi } from "vitest";
import { cdnImage, cdnImageSrcSet } from "@/lib/public/image-cdn";

const MEDIA = "https://media.socialdancecentral.com/pages/abc/DSC05094.jpg";
const SUPABASE =
  "https://ulcafjgfykbajfbwivso.supabase.co/storage/v1/object/public/event-images/x/y.jpg";

function enable() {
  vi.stubEnv("VITE_ENABLE_CF_IMAGE_RESIZE", "true");
}

function disable() {
  vi.stubEnv("VITE_ENABLE_CF_IMAGE_RESIZE", "false");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("cdnImage", () => {
  it("rewrites a media-CDN URL to a /cdn-cgi/image transform when enabled", () => {
    enable();
    const out = cdnImage(MEDIA, { width: 600 });
    expect(out).toBe(
      "https://media.socialdancecentral.com/cdn-cgi/image/width=600,quality=75,format=auto,fit=scale-down/pages/abc/DSC05094.jpg",
    );
  });

  it("respects a custom quality", () => {
    enable();
    expect(cdnImage(MEDIA, { width: 300, quality: 60 })).toContain("width=300,quality=60,");
  });

  it("passes Supabase / external / blob / data / relative URLs through unchanged", () => {
    enable();
    expect(cdnImage(SUPABASE, { width: 600 })).toBe(SUPABASE);
    expect(cdnImage("https://example.com/a.jpg", { width: 600 })).toBe("https://example.com/a.jpg");
    expect(cdnImage("blob:https://app/x", { width: 600 })).toBe("blob:https://app/x");
    expect(cdnImage("data:image/png;base64,AAAA", { width: 600 })).toBe("data:image/png;base64,AAAA");
    expect(cdnImage("/media/DSC05094.jpg", { width: 600 })).toBe("/media/DSC05094.jpg");
  });

  it("is enabled by default (transforms without any env stub)", () => {
    // flag not stubbed → enabled by default
    expect(cdnImage(MEDIA, { width: 600 })).toContain("/cdn-cgi/image/");
  });

  it("is a no-op when explicitly disabled (returns the original)", () => {
    disable();
    expect(cdnImage(MEDIA, { width: 600 })).toBe(MEDIA);
  });
});

describe("cdnImageSrcSet", () => {
  it("builds a multi-width srcSet for a media-CDN URL when enabled", () => {
    enable();
    const out = cdnImageSrcSet(MEDIA, [300, 600]);
    expect(out).toBe(
      "https://media.socialdancecentral.com/cdn-cgi/image/width=300,quality=75,format=auto,fit=scale-down/pages/abc/DSC05094.jpg 300w, " +
        "https://media.socialdancecentral.com/cdn-cgi/image/width=600,quality=75,format=auto,fit=scale-down/pages/abc/DSC05094.jpg 600w",
    );
  });

  it("returns '' for non-media URLs and when disabled", () => {
    enable();
    expect(cdnImageSrcSet(SUPABASE, [300, 600])).toBe("");
    disable();
    expect(cdnImageSrcSet(MEDIA, [300, 600])).toBe("");
  });
});
