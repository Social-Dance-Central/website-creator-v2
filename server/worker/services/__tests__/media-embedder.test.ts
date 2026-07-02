// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import { mkdtempSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";

import {
  extractMediaUrls,
  rewriteMediaUrls,
  downloadMediaFiles,
  embedMedia,
} from "../media-embedder.js";
import type { MediaMapping } from "../../../shared/types.js";

// ── extractMediaUrls (pure) ─────────────────────────────────────────────────

describe("extractMediaUrls", () => {
  it("extracts page image fields with correct localPath/filename shape", () => {
    const result = extractMediaUrls({
      page: {
        hero_image: "https://cdn.test/a.jpg",
        logo: "https://cdn.test/logo.png",
      },
    });

    const byUrl = new Map(result.map((m) => [m.originalUrl, m]));
    expect(byUrl.has("https://cdn.test/a.jpg")).toBe(true);
    expect(byUrl.has("https://cdn.test/logo.png")).toBe(true);

    for (const m of result) {
      expect(m.localPath).toBe(`/media/${m.filename}`);
      expect(m.filename.endsWith(".jpg") || m.filename.endsWith(".png")).toBe(true);
    }
  });

  it("excludes video-host and video-extension URLs", () => {
    const result = extractMediaUrls({
      page: {
        hero_image: "https://www.youtube.com/watch?v=abc",
        banner: "https://x.test/clip.mp4",
      },
    });
    const urls = result.map((m) => m.originalUrl);
    expect(urls).not.toContain("https://www.youtube.com/watch?v=abc");
    expect(urls).not.toContain("https://x.test/clip.mp4");
  });

  it("excludes non-https URLs", () => {
    const result = extractMediaUrls({
      page: { hero_image: "http://cdn.test/insecure.jpg" },
    });
    expect(result).toHaveLength(0);
  });

  it("dedups a URL appearing in two fields", () => {
    const result = extractMediaUrls({
      page: {
        hero_image: "https://cdn.test/dup.jpg",
        banner: "https://cdn.test/dup.jpg",
      },
    });
    const matches = result.filter((m) => m.originalUrl === "https://cdn.test/dup.jpg");
    expect(matches).toHaveLength(1);
  });

  it("marks supabase gallery images with a render thumbnail URL", () => {
    const result = extractMediaUrls({
      page: {
        sections: [
          {
            type: "gallery",
            content: {
              images: [
                "https://proj.supabase.co/storage/v1/object/public/media/g.jpg",
              ],
            },
          },
        ],
      },
    });

    const m = result.find((x) =>
      x.originalUrl.includes("/storage/v1/object/public/media/g.jpg"),
    );
    expect(m).toBeDefined();
    expect(m?.galleryImage).toBe(true);
    expect(m?.thumbnailDownloadUrl).toContain("/storage/v1/render/image/public/");
    expect(m?.thumbnailDownloadUrl).toContain("quality=75");
  });

  it("does not add a thumbnail URL to a non-supabase gallery image", () => {
    const result = extractMediaUrls({
      page: {
        sections: [
          {
            type: "gallery",
            content: { images: ["https://cdn.test/plain.jpg"] },
          },
        ],
      },
    });
    const m = result.find((x) => x.originalUrl === "https://cdn.test/plain.jpg");
    expect(m).toBeDefined();
    expect(m?.thumbnailDownloadUrl).toBeUndefined();
  });

  it("extracts gallery images given as {url} / {src} objects", () => {
    const result = extractMediaUrls({
      page: {
        sections: [
          {
            type: "gallery",
            content: {
              images: [
                { url: "https://cdn.test/o.jpg" },
                { src: "https://cdn.test/s.png" },
              ],
            },
          },
        ],
      },
    });
    const urls = result.map((m) => m.originalUrl);
    expect(urls).toContain("https://cdn.test/o.jpg");
    expect(urls).toContain("https://cdn.test/s.png");
  });

  it("extracts testimonial photo and authorImage fields", () => {
    const result = extractMediaUrls({
      page: {
        sections: [
          {
            type: "testimonials",
            content: {
              testimonials: [
                {
                  photo: "https://cdn.test/p.jpg",
                  authorImage: "https://cdn.test/ai.png",
                },
              ],
            },
          },
        ],
      },
    });
    const urls = result.map((m) => m.originalUrl);
    expect(urls).toContain("https://cdn.test/p.jpg");
    expect(urls).toContain("https://cdn.test/ai.png");
  });

  it("extracts blog featured_image", () => {
    const result = extractMediaUrls({
      page: {},
      blog: [{ featured_image: "https://cdn.test/blog.jpg" }],
    });
    expect(result.map((m) => m.originalUrl)).toContain("https://cdn.test/blog.jpg");
  });

  it("extracts an embedded image URL via the generic regex walk", () => {
    const result = extractMediaUrls({
      page: {
        sections: [
          {
            type: "text",
            content: {
              body: "Look at this <img src='https://cdn.test/inline.webp'> here",
            },
          },
        ],
      },
    });
    expect(result.map((m) => m.originalUrl)).toContain("https://cdn.test/inline.webp");
  });
});

// ── rewriteMediaUrls (pure) ─────────────────────────────────────────────────

describe("rewriteMediaUrls", () => {
  it("replaces every occurrence across nested objects/arrays/strings", () => {
    const input = {
      a: "see https://cdn.test/a.jpg here",
      untouched: "no urls here",
      count: 42,
      flag: true,
      nested: { b: ["https://cdn.test/a.jpg"] },
    };
    const map = new Map([["https://cdn.test/a.jpg", "/media/a_x.jpg"]]);

    const result = rewriteMediaUrls(input, map) as typeof input;

    expect(result.a).toBe("see /media/a_x.jpg here");
    expect(result.nested.b[0]).toBe("/media/a_x.jpg");
    expect(result.untouched).toBe("no urls here");
    expect(result.count).toBe(42);
    expect(result.flag).toBe(true);
    // returns a new object
    expect(result).not.toBe(input);
  });
});

// ── downloadMediaFiles (IO) ─────────────────────────────────────────────────

describe("downloadMediaFiles", () => {
  let tmpDir: string;

  afterEach(() => {
    vi.unstubAllGlobals();
    if (tmpDir && existsSync(tmpDir)) rmSync(tmpDir, { recursive: true, force: true });
  });

  it("downloads one non-gallery image to disk and returns it", async () => {
    tmpDir = mkdtempSync(join(tmpdir(), "me-"));

    const url = "https://cdn.test/a.jpg";
    const fetchMock = vi.fn((_input: unknown, init?: { method?: string }) => {
      if (init?.method === "HEAD") {
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: (h: string) => (h === "content-type" ? "image/jpeg" : null) },
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: { get: () => null },
        body: Readable.toWeb(Readable.from([Buffer.from("img")])),
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const mappings: MediaMapping[] = [
      { originalUrl: url, filename: "a_abcd1234.jpg", localPath: "/media/a_abcd1234.jpg" },
    ];

    const { files, errors } = await downloadMediaFiles(mappings, tmpDir);

    expect(errors).toEqual([]);
    expect(files).toHaveLength(1);
    expect(files[0]!.path).toBe("public/media/a_abcd1234.jpg");
    expect(existsSync(join(tmpDir, "media", "a_abcd1234.jpg"))).toBe(true);
  });

  it("records an error when the GET download fails", async () => {
    tmpDir = mkdtempSync(join(tmpdir(), "me-"));

    const fetchMock = vi.fn((_input: unknown, init?: { method?: string }) => {
      if (init?.method === "HEAD") {
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: (h: string) => (h === "content-type" ? "image/jpeg" : null) },
        });
      }
      return Promise.resolve({ ok: false, status: 404, headers: { get: () => null } });
    });
    vi.stubGlobal("fetch", fetchMock);

    const mappings: MediaMapping[] = [
      {
        originalUrl: "https://cdn.test/missing.jpg",
        filename: "missing_x.jpg",
        localPath: "/media/missing_x.jpg",
      },
    ];

    const { files, errors } = await downloadMediaFiles(mappings, tmpDir);

    expect(files).toHaveLength(0);
    expect(errors).toHaveLength(1);
  });
});

// ── embedMedia (IO) ─────────────────────────────────────────────────────────

describe("embedMedia", () => {
  let tmpDir: string;

  afterEach(() => {
    vi.unstubAllGlobals();
    if (tmpDir && existsSync(tmpDir)) rmSync(tmpDir, { recursive: true, force: true });
  });

  it("returns the 4 keys and leaves URLs unrewritten when download fails", async () => {
    tmpDir = mkdtempSync(join(tmpdir(), "me-"));

    const fetchMock = vi.fn((_input: unknown, init?: { method?: string }) => {
      if (init?.method === "HEAD") {
        return Promise.resolve({
          ok: true,
          status: 200,
          headers: { get: (h: string) => (h === "content-type" ? "image/jpeg" : null) },
        });
      }
      return Promise.resolve({ ok: false, status: 500, headers: { get: () => null } });
    });
    vi.stubGlobal("fetch", fetchMock);

    const pageData = { hero_image: "https://cdn.test/a.jpg" };

    const result = await embedMedia(pageData, [], tmpDir);

    expect(result).toHaveProperty("rewrittenPageData");
    expect(result).toHaveProperty("rewrittenBlogData");
    expect(result).toHaveProperty("mediaFiles");
    expect(result).toHaveProperty("errors");
    expect(result.mediaFiles).toHaveLength(0);
    expect(result.errors).toHaveLength(1);
    // failed download → url left unchanged
    expect((result.rewrittenPageData as typeof pageData).hero_image).toBe(
      "https://cdn.test/a.jpg",
    );
  });
});
