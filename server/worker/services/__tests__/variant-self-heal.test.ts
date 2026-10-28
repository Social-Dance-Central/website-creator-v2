// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { mediaPublicUrlForKey } from "../../../shared/r2-media.js";
import {
  collectPageRasterKeys,
  findKeysMissingVariants,
  selfHealImageVariants,
  variantProbeKey,
} from "../variant-self-heal.js";

const PAGE = "576bed05-2bfd-42b4-894b-3f811565c37e";
const OTHER = "11111111-2222-4333-8444-555555555555";
const key = (name: string, page = PAGE) => `pages/${page}/media/${name}`;
const url = (k: string) => mediaPublicUrlForKey(k);

describe("collectPageRasterKeys", () => {
  it("finds the page's raster originals in fields, rich text and CSS url()", () => {
    const data = {
      pageData: {
        hero_image: url(key("home-bg.webp")),
        sections: [
          { content: { body: `<p><img src="${url(key("inline.jpg"))}?v=2"></p>` } },
          { content: { style: `background:url(${url(key("tile.png"))})` } },
          { content: { again: url(key("home-bg.webp")) } },
        ],
      },
    };
    expect(collectPageRasterKeys(data, PAGE).sort()).toEqual(
      [key("home-bg.webp"), key("inline.jpg"), key("tile.png")].sort(),
    );
  });

  it("skips variants, other pages' media, non-raster files and foreign hosts", () => {
    const data = [
      url(key("home-bg.webp__w1200.v2.avif")),
      url(key("shared.jpg", OTHER)),
      url(key("clip.mp4")),
      url(key("logo.svg")),
      "https://example.com/pages/x/media/a.jpg",
    ];
    expect(collectPageRasterKeys(data, PAGE)).toEqual([]);
  });

  it("stops at the limit", () => {
    const data = Array.from({ length: 10 }, (_, i) => url(key(`img-${String(i)}.jpg`)));
    expect(collectPageRasterKeys(data, PAGE, 3)).toHaveLength(3);
  });
});

describe("findKeysMissingVariants", () => {
  it("probes the largest AVIF rung and treats probe errors as present", async () => {
    const keys = [key("a.jpg"), key("b.jpg"), key("c.jpg")];
    const exists = vi.fn((probe: string) => {
      if (probe === variantProbeKey(key("a.jpg"))) return Promise.resolve(true);
      if (probe === variantProbeKey(key("b.jpg"))) return Promise.resolve(false);
      return Promise.reject(new Error("R2 hiccup"));
    });
    await expect(findKeysMissingVariants(keys, exists)).resolves.toEqual([key("b.jpg")]);
    expect(variantProbeKey(key("a.jpg"))).toBe(`${key("a.jpg")}__w2560.v2.avif`);
  });
});

describe("selfHealImageVariants", () => {
  it("enqueues authorized variant jobs for images without variants only", async () => {
    const enqueue = vi.fn().mockResolvedValue(undefined);
    const data = { hero: url(key("home-bg.webp")), logo: url(key("logo.webp")) };
    const exists = (probe: string) => Promise.resolve(probe.includes("logo.webp"));
    await expect(selfHealImageVariants({ data, pageId: PAGE, userId: "u1", enqueue, exists })).resolves.toBe(1);
    expect(enqueue).toHaveBeenCalledWith([{ key: key("home-bg.webp"), pageId: PAGE, userId: "u1", purgeCdn: true }]);
  });

  it("does nothing when every image already has variants", async () => {
    const enqueue = vi.fn();
    await selfHealImageVariants({ data: url(key("a.jpg")), pageId: PAGE, userId: "u1", enqueue, exists: () => Promise.resolve(true) });
    expect(enqueue).not.toHaveBeenCalled();
  });
});
