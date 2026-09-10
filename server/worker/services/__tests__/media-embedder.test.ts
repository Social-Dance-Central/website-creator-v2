// @vitest-environment node
import { describe, it, expect, vi, afterEach } from "vitest";
import { mkdtempSync, rmSync, existsSync, statSync } from "node:fs";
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

describe("SSRF policy", () => {
  let dir: string | undefined;

  afterEach(() => {
    vi.unstubAllGlobals();
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it("refuses non-https and private hosts before any request is made", async () => {
    dir = mkdtempSync(join(tmpdir(), "media-ssrf-"));
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await downloadMediaFiles([
      { originalUrl: "http://cdn.test/a.jpg", filename: "a.jpg", localPath: "/media/a.jpg" },
      { originalUrl: "https://10.0.0.5/b.jpg", filename: "b.jpg", localPath: "/media/b.jpg" },
      { originalUrl: "https://169.254.169.254/latest/meta.jpg", filename: "c.jpg", localPath: "/media/c.jpg" },
    ], dir);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.files).toEqual([]);
    expect(result.errors).toHaveLength(3);
    expect(result.errors.every((e) => e.includes("Refusing to fetch"))).toBe(true);
  });

  it("does not follow a redirect into a private network", async () => {
    dir = mkdtempSync(join(tmpdir(), "media-ssrf-"));
    const canceled = vi.fn();
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "HEAD") return Promise.resolve(new Response(null));
      if (url === "https://cdn.test/bounce.jpg") {
        return Promise.resolve(new Response(new ReadableStream({ cancel: canceled }), {
          status: 302,
          headers: { location: "https://192.168.1.10/secret.jpg" },
        }));
      }
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await downloadMediaFiles([
      { originalUrl: "https://cdn.test/bounce.jpg", filename: "bounce.jpg", localPath: "/media/bounce.jpg" },
    ], dir);

    expect(result.files).toEqual([]);
    expect(result.errors).toEqual([
      "Refusing to fetch https://192.168.1.10/secret.jpg: host is not publicly routable",
    ]);
    expect(canceled).toHaveBeenCalled();
    // Every request opted out of native redirect following, and the private
    // host was never requested (the GET's 302 was rejected before the hop).
    expect(fetchMock.mock.calls.every((c) => (c[1] as RequestInit).redirect === "manual")).toBe(true);
    expect(fetchMock.mock.calls.map((c) => c[0])).not.toContain("https://192.168.1.10/secret.jpg");
    expect(existsSync(join(dir, "media", "bounce.jpg.tmp"))).toBe(false);
  });

  it("follows a redirect to another public https host", async () => {
    dir = mkdtempSync(join(tmpdir(), "media-ssrf-"));
    const fetchMock = vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "HEAD") return Promise.resolve(new Response(null));
      if (url === "https://cdn.test/moved.jpg") {
        return Promise.resolve(new Response(null, {
          status: 301,
          headers: { location: "/final.jpg" },
        }));
      }
      if (url === "https://cdn.test/final.jpg") return Promise.resolve(new Response("img"));
      throw new Error(`unexpected fetch ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await downloadMediaFiles([
      { originalUrl: "https://cdn.test/moved.jpg", filename: "moved.jpg", localPath: "/media/moved.jpg" },
    ], dir);

    expect(result.errors).toEqual([]);
    expect(result.files.map((f) => f.path)).toEqual(["public/media/moved.jpg"]);
    expect(statSync(join(dir, "media", "moved.jpg")).size).toBe(3);
  });
});

describe("download limits and deadlines", () => {
  let dir: string | undefined;
  const mapping: MediaMapping = {
    originalUrl: "https://cdn.test/limited.jpg", filename: "limited.jpg", localPath: "/media/limited.jpg",
  };

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it.each([null, "1"])("stops oversized streaming bodies with Content-Length %s", async (contentLength) => {
    dir = mkdtempSync(join(tmpdir(), "media-limit-"));
    let chunksRead = 0;
    const canceled = vi.fn();
    vi.stubGlobal("fetch", vi.fn((_url: string, init?: RequestInit) => {
      if (init?.method === "HEAD") return Promise.resolve(new Response(null));
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (chunksRead === 16) { controller.close(); return; }
          chunksRead++;
          controller.enqueue(new Uint8Array(1024 * 1024));
        },
        cancel: canceled,
      });
      return Promise.resolve(new Response(body, {
        headers: contentLength ? { "content-length": contentLength } : {},
      }));
    }));

    const result = await downloadMediaFiles([mapping], dir);
    expect(result.files).toEqual([]);
    expect(result.errors).toEqual(["File exceeds the 10MB download limit"]);
    expect(chunksRead).toBeLessThan(16);
    expect(canceled).toHaveBeenCalled();
    expect(existsSync(join(dir, "media", "limited.jpg.tmp"))).toBe(false);
    expect(existsSync(join(dir, "media", "limited.jpg"))).toBe(false);
  });

  it("accepts exactly 10MB", async () => {
    dir = mkdtempSync(join(tmpdir(), "media-limit-"));
    vi.stubGlobal("fetch", vi.fn((_url: string, init?: RequestInit) => Promise.resolve(
      init?.method === "HEAD" ? new Response(null) : new Response(new Uint8Array(10 * 1024 * 1024)),
    )));
    const result = await downloadMediaFiles([mapping], dir);
    expect(result.errors).toEqual([]);
    expect(result.files).toHaveLength(1);
    expect(statSync(join(dir, "media", "limited.jpg")).size).toBe(10 * 1024 * 1024);
  });

  it("cancels an advertised oversized body before writing and keeps other downloads working", async () => {
    dir = mkdtempSync(join(tmpdir(), "media-limit-"));
    const canceled = vi.fn();
    vi.stubGlobal("fetch", vi.fn((url: string, init?: RequestInit) => {
      if (init?.method === "HEAD") return Promise.resolve(new Response(null));
      if (url.endsWith("good.jpg")) return Promise.resolve(new Response("small image"));
      return Promise.resolve(new Response(new ReadableStream({ cancel: canceled }), {
        headers: { "content-length": String(11 * 1024 * 1024) },
      }));
    }));
    const result = await downloadMediaFiles([
      mapping,
      { originalUrl: "https://cdn.test/good.jpg", filename: "good.jpg", localPath: "/media/good.jpg" },
    ], dir);
    expect(result.errors).toHaveLength(1);
    expect(result.files.map((file) => file.path)).toEqual(["public/media/good.jpg"]);
    expect(canceled).toHaveBeenCalled();
    expect(existsSync(join(dir, "media", "limited.jpg.tmp"))).toBe(false);
  });

  it.each(["HEAD", "GET", "body"])("bounds a stalled %s and cleans up its body", async (stage) => {
    dir = mkdtempSync(join(tmpdir(), "media-deadline-"));
    const controllers: AbortController[] = [];
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      const controller = new AbortController();
      controllers.push(controller);
      return controller.signal;
    });
    const canceled = vi.fn();
    vi.stubGlobal("fetch", vi.fn((_url: string, init: RequestInit) => {
      const method = init.method ?? "GET";
      const controller = controllers.find((candidate) => candidate.signal === init.signal);
      if (!controller) throw new Error("Missing request deadline");
      if (method === stage) {
        return new Promise<Response>((_resolve, reject) => {
          controller.signal.addEventListener("abort", () => { reject(new Error("request deadline")); });
          queueMicrotask(() => { controller.abort(); });
        });
      }
      if (method === "HEAD") return Promise.resolve(new Response(null));
      if (stage === "body") {
        const response = new Response(new ReadableStream<Uint8Array>({
          start(stream) {
            stream.enqueue(new Uint8Array(8));
            setTimeout(() => { controller.abort(); }, 0);
          },
          cancel: canceled,
        }));
        return Promise.resolve(response);
      }
      return Promise.resolve(new Response("image"));
    }));

    const result = await downloadMediaFiles([mapping], dir);
    expect(timeout.mock.calls.every(([ms]) => ms === 30_000)).toBe(true);
    expect(result.files).toHaveLength(stage === "HEAD" ? 1 : 0);
    expect(result.errors).toHaveLength(stage === "HEAD" ? 0 : 1);
    if (stage === "body") expect(canceled).toHaveBeenCalled();
    expect(existsSync(join(dir, "media", "limited.jpg.tmp"))).toBe(false);
  });
});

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

  it("rewrites URLs in both pageData and blogData when download succeeds", async () => {
    tmpDir = mkdtempSync(join(tmpdir(), "me-"));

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

    const pageData = { hero_image: "https://cdn.test/hero.jpg" };
    const blogData = [{ featured_image: "https://cdn.test/blog.jpg" }];

    const result = await embedMedia(pageData, blogData, tmpDir);

    expect(result.errors).toHaveLength(0);
    expect(result.mediaFiles.length).toBeGreaterThanOrEqual(2);
    // URLs in page data rewritten to local /media/... paths
    const rp = result.rewrittenPageData as typeof pageData;
    expect(rp.hero_image).toMatch(/^\/media\//);
    // URLs in blog data rewritten too
    const rb = result.rewrittenBlogData[0] as typeof blogData[0];
    expect(rb.featured_image).toMatch(/^\/media\//);
  });
});

// ── downloadMediaFiles: additional branches ──────────────────────────────────

describe("downloadMediaFiles: content-type rejection", () => {
  let tmpDir: string;

  afterEach(() => {
    vi.unstubAllGlobals();
    if (tmpDir && existsSync(tmpDir)) rmSync(tmpDir, { recursive: true, force: true });
  });

  it("records an error when HEAD returns a non-image content-type and URL has no image extension", async () => {
    tmpDir = mkdtempSync(join(tmpdir(), "me-"));

    const fetchMock = vi.fn((_input: unknown, init?: { method?: string }) => {
      if (init?.method === "HEAD") {
        return Promise.resolve({
          ok: true,
          status: 200,
          // HEAD reports non-image content-type
          headers: { get: (h: string) => (h === "content-type" ? "application/pdf" : null) },
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: { get: () => null },
        body: Readable.toWeb(Readable.from([Buffer.from("data")])),
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    // URL has no image extension, so the content-type check fires
    const mappings: MediaMapping[] = [
      {
        originalUrl: "https://cdn.test/document",
        filename: "document_abcd1234.jpg",
        localPath: "/media/document_abcd1234.jpg",
      },
    ];

    const { files, errors } = await downloadMediaFiles(mappings, tmpDir);

    expect(files).toHaveLength(0);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/Not an image/);
  });

  it("downloads a gallery image thumbnail alongside the full image", async () => {
    tmpDir = mkdtempSync(join(tmpdir(), "me-"));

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
        body: Readable.toWeb(Readable.from([Buffer.from("imgdata")])),
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const mappings: MediaMapping[] = [
      {
        originalUrl: "https://proj.supabase.co/storage/v1/object/public/media/g.jpg",
        filename: "g_abcd1234.jpg",
        localPath: "/media/g_abcd1234.jpg",
        galleryImage: true,
        thumbnailDownloadUrl:
          "https://proj.supabase.co/storage/v1/render/image/public/media/g.jpg?quality=75",
        thumbnailLocalPath: "/media/t/g_abcd1234.jpg",
      },
    ];

    const { files, errors } = await downloadMediaFiles(mappings, tmpDir);

    expect(errors).toHaveLength(0);
    // Should have both the full image and thumbnail
    const paths = files.map((f) => f.path);
    expect(paths.some((p) => p.includes("/media/t/"))).toBe(true);
    expect(paths.some((p) => p.startsWith("public/media/") && !p.includes("/t/"))).toBe(true);
  });
});

// ── extractMediaUrls: section background_image ────────────────────────────────

describe("extractMediaUrls: section-level background_image", () => {
  it("extracts background_image at the section level", () => {
    const result = extractMediaUrls({
      page: {
        sections: [
          {
            background_image: "https://cdn.test/bg.jpg",
            content: {},
          },
        ],
      },
    });
    expect(result.map((m) => m.originalUrl)).toContain("https://cdn.test/bg.jpg");
  });

  it("extracts content.image field inside a section", () => {
    const result = extractMediaUrls({
      page: {
        sections: [
          {
            content: {
              image: "https://cdn.test/content-img.png",
            },
          },
        ],
      },
    });
    expect(result.map((m) => m.originalUrl)).toContain("https://cdn.test/content-img.png");
  });
});

// ── rewriteMediaUrls: edge cases ──────────────────────────────────────────────

describe("rewriteMediaUrls: passthrough for non-string primitives", () => {
  it("passes null through unchanged", () => {
    const input = { val: null };
    const result = rewriteMediaUrls(input as unknown as Record<string, unknown>, new Map());
    expect((result as typeof input).val).toBeNull();
  });

  it("passes numeric values through unchanged", () => {
    const input = { count: 42 };
    const result = rewriteMediaUrls(input, new Map());
    expect((result as typeof input).count).toBe(42);
  });
});
