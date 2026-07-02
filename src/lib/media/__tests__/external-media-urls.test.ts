import { scanExternalMediaUrls } from "@/lib/media/external-media-urls";
import type { Page } from "@/types";

/**
 * Build a minimal Page whose fields carry the given URLs in a variety of
 * places (page-level media, section content, inline HTML). The scan serializes
 * the whole object, so the exact shape matters less than the strings appearing
 * somewhere inside it.
 */
function makePage(overrides: Partial<Page> = {}): Page {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    ...overrides,
  } as unknown as Page;
}

describe("scanExternalMediaUrls", () => {
  it("keeps Supabase Storage public URLs (even without an extension)", () => {
    const url =
      "https://abc.supabase.co/storage/v1/object/public/media/hero";
    const { urls } = scanExternalMediaUrls(makePage({ hero_image: url }));
    expect(urls).toContain(url);
  });

  it("keeps third-party assets by extension (image, video, pdf, font)", () => {
    const page = makePage({
      hero_image: "https://cdn.example.com/a/photo.jpg",
      hero_video: "https://cdn.example.com/a/clip.mp4",
      // Fields the scan reaches via JSON serialization regardless of schema:
      banner: "https://files.example.com/brochure.pdf",
      logo: "https://fonts.example.com/brand.woff2",
    });
    const { urls } = scanExternalMediaUrls(page);
    expect(urls).toEqual(
      expect.arrayContaining([
        "https://cdn.example.com/a/photo.jpg",
        "https://cdn.example.com/a/clip.mp4",
        "https://files.example.com/brochure.pdf",
        "https://fonts.example.com/brand.woff2",
      ]),
    );
  });

  it("keeps asset URLs embedded inside inline HTML content", () => {
    const html =
      '<p>hi</p><img src="https://cdn.example.com/inline.png" alt="x">';
    const { urls } = scanExternalMediaUrls(makePage({ banner: html }));
    expect(urls).toContain("https://cdn.example.com/inline.png");
  });

  it("drops embed hosts (YouTube, Vimeo, Google Maps)", () => {
    const page = makePage({
      hero_image: "https://www.youtube.com/embed/abc123",
      hero_video: "https://player.vimeo.com/video/123456",
      banner: "https://www.google.com/maps/embed?pb=xyz",
    });
    const { urls } = scanExternalMediaUrls(page);
    expect(urls).toHaveLength(0);
  });

  it("drops assets already on our R2 domain or key shape", () => {
    const onR2Domain =
      "https://media.socialdancecentral.com/pages/x/media/a.jpg";
    const onStaleBase =
      "https://old.example.com/pages/11111111-1111-4111-8111-111111111111/media/b.png";
    const { urls } = scanExternalMediaUrls(
      makePage({ hero_image: onR2Domain, hero_video: onStaleBase }),
    );
    expect(urls).toHaveLength(0);
  });

  it("drops non-asset links (page hrefs, mailto, tel, relative)", () => {
    const page = makePage({
      // A CTA/link target that is a web page, not a downloadable asset:
      banner: "https://example.com/about-us",
      logo: "mailto:hello@example.com",
      hero_image: "/relative/local.png",
      hero_video: "tel:+1234567890",
    });
    const { urls } = scanExternalMediaUrls(page);
    expect(urls).toHaveLength(0);
  });

  it("de-duplicates repeated URLs", () => {
    const url = "https://cdn.example.com/dup.webp";
    const { urls } = scanExternalMediaUrls(
      makePage({ hero_image: url, banner: url, logo: url }),
    );
    expect(urls.filter((u) => u === url)).toHaveLength(1);
  });
});
