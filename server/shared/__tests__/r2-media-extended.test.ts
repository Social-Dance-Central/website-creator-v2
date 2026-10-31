// @vitest-environment node
vi.mock("../safe-download.js", () => ({ safeFetch: (url: string, options?: RequestInit) => fetch(url, options) }));
/**
 * Extension tests covering branches added by the external-media migration (#209)
 * that are not covered by the baseline r2-media.test.ts:
 *   - getMediaObject / putMediaObject
 *   - mediaPublicUrlForKey / mediaKeyFromPublicUrl
 *   - purgeMediaCdnCache (token/zoneId present, HTTP failure, network error)
 *   - migrateUrlsToR2: SSRF block, content-type rejection, size-cap
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// Set env vars before the module loads (same technique as r2-media.test.ts).
vi.hoisted(() => {
  process.env.R2_ENDPOINT = "https://r2.example.com";
  process.env.R2_ACCESS_KEY = "test-access-key";
  process.env.R2_SECRET_KEY = "test-secret-key";
  process.env.R2_MEDIA_BUCKET = "test-bucket";
  process.env.R2_MEDIA_BUCKET_PUBLIC_URL = "https://cdn.example.com";
  delete process.env.R2_PUBLIC_URL;
  // CDN purge creds — set here so purge tests can read them.
  process.env.CLOUDFLARE_API_TOKEN = "cf-token";
  process.env.CLOUDFLARE_ZONE_ID = "cf-zone";
});

const { s3SendMock } = vi.hoisted(() => ({ s3SendMock: vi.fn() }));

vi.mock("@aws-sdk/client-s3", () => {
  function S3ClientMock() {
    return { send: s3SendMock };
  }
  function PutObjectCommandMock(args: unknown) {
    return { _cmd: "PutObject", ...(args as object) };
  }
  function GetObjectCommandMock(args: unknown) {
    return { _cmd: "GetObject", ...(args as object) };
  }
  function DeleteObjectsCommandMock(args: unknown) {
    return { _cmd: "DeleteObjects", ...(args as object) };
  }
  function ListObjectsV2CommandMock(args: unknown) {
    return { _cmd: "ListObjectsV2", ...(args as object) };
  }
  return {
    S3Client: S3ClientMock,
    PutObjectCommand: PutObjectCommandMock,
    GetObjectCommand: GetObjectCommandMock,
    DeleteObjectsCommand: DeleteObjectsCommandMock,
    ListObjectsV2Command: ListObjectsV2CommandMock,
  };
});

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: vi.fn().mockResolvedValue("https://r2.example.com/presigned"),
}));

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

const { warnSpy } = vi.hoisted(() => ({ warnSpy: vi.fn() }));
vi.mock("../logger.js", () => ({
  getLogger: () => ({ warn: warnSpy, info: vi.fn(), error: vi.fn(), debug: vi.fn() }),
}));

import {
  getMediaObject,
  getMediaObjectStream,
  putMediaObject,
  putMediaObjectStream,
  mediaPublicUrlForKey,
  mediaKeyFromPublicUrl,
  purgeMediaCdnCache,
  migrateUrlsToR2,
} from "../r2-media.js";
import { Readable } from "node:stream";

beforeEach(() => {
  vi.clearAllMocks();
});

// ── mediaPublicUrlForKey ──────────────────────────────────────────────────────

describe("mediaPublicUrlForKey", () => {
  it("builds a full CDN URL from the key", () => {
    expect(mediaPublicUrlForKey("pages/pg-1/vid.mp4")).toBe(
      "https://cdn.example.com/pages/pg-1/vid.mp4",
    );
  });
});

// ── mediaKeyFromPublicUrl ─────────────────────────────────────────────────────

describe("mediaKeyFromPublicUrl", () => {
  it("extracts the key from a valid CDN URL", () => {
    expect(
      mediaKeyFromPublicUrl("https://cdn.example.com/pages/pg-1/vid.mp4"),
    ).toBe("pages/pg-1/vid.mp4");
  });

  it("returns null for a URL under a different domain", () => {
    expect(
      mediaKeyFromPublicUrl("https://other.example.com/pages/pg-1/vid.mp4"),
    ).toBeNull();
  });

  it("returns null for a Supabase Storage URL", () => {
    expect(
      mediaKeyFromPublicUrl(
        "https://proj.supabase.co/storage/v1/object/public/media/img.jpg",
      ),
    ).toBeNull();
  });

  it("returns null when the path after the base is empty", () => {
    // URL is exactly the base + trailing slash with no key
    expect(mediaKeyFromPublicUrl("https://cdn.example.com/")).toBeNull();
  });
});

// ── getMediaObject ────────────────────────────────────────────────────────────

describe("getMediaObject", () => {
  it("downloads an object and returns its body as a Buffer", async () => {
    const fakeBytes = new Uint8Array([0x01, 0x02, 0x03]);
    s3SendMock.mockResolvedValueOnce({
      Body: { transformToByteArray: () => Promise.resolve(fakeBytes) },
      ContentType: "video/mp4",
    });

    const { body, contentType } = await getMediaObject("pages/pg-1/vid.mp4");

    expect(body).toEqual(Buffer.from(fakeBytes));
    expect(contentType).toBe("video/mp4");
    expect(s3SendMock).toHaveBeenCalledOnce();
    const cmd = s3SendMock.mock.calls[0]?.[0] as { Bucket?: string; Key?: string };
    expect(cmd.Bucket).toBe("test-bucket");
    expect(cmd.Key).toBe("pages/pg-1/vid.mp4");
  });

  it("throws when the response Body is absent", async () => {
    s3SendMock.mockResolvedValueOnce({ Body: null });

    await expect(getMediaObject("pages/pg-1/missing.mp4")).rejects.toThrow(
      "R2 object has no body",
    );
  });
});

// ── putMediaObject ────────────────────────────────────────────────────────────

describe("putMediaObject", () => {
  it("sends a PutObjectCommand with the correct bucket, key, body and content-type", async () => {
    s3SendMock.mockResolvedValueOnce({});

    const buf = Buffer.from("video-data");
    await putMediaObject("pages/pg-1/out.mp4", buf, "video/mp4");

    expect(s3SendMock).toHaveBeenCalledOnce();
    const cmd = s3SendMock.mock.calls[0]?.[0] as {
      Bucket?: string;
      Key?: string;
      ContentType?: string;
      ContentLength?: number;
    };
    expect(cmd.Bucket).toBe("test-bucket");
    expect(cmd.Key).toBe("pages/pg-1/out.mp4");
    expect(cmd.ContentType).toBe("video/mp4");
    expect(cmd.ContentLength).toBe(buf.length);
  });
});

// ── getMediaObjectStream ──────────────────────────────────────────────────────

describe("getMediaObjectStream", () => {
  it("returns the body as a Node Readable plus content-type and length", async () => {
    const webStream = Readable.toWeb(Readable.from([Buffer.from("abc")]));
    s3SendMock.mockResolvedValueOnce({
      Body: { transformToWebStream: () => webStream },
      ContentType: "video/mp4",
      ContentLength: 3,
    });

    const { body, contentType, contentLength } =
      await getMediaObjectStream("pages/pg-1/vid.mp4");

    expect(body).toBeInstanceOf(Readable);
    expect(contentType).toBe("video/mp4");
    expect(contentLength).toBe(3);
    const cmd = s3SendMock.mock.calls[0]?.[0] as { Bucket?: string; Key?: string };
    expect(cmd.Bucket).toBe("test-bucket");
    expect(cmd.Key).toBe("pages/pg-1/vid.mp4");
  });

  it("throws when the response Body is absent", async () => {
    s3SendMock.mockResolvedValueOnce({ Body: null });

    await expect(
      getMediaObjectStream("pages/pg-1/missing.mp4"),
    ).rejects.toThrow("R2 object has no body");
  });
});

// ── putMediaObjectStream ──────────────────────────────────────────────────────

describe("putMediaObjectStream", () => {
  it("sends a PutObjectCommand with the stream body and explicit content length", async () => {
    s3SendMock.mockResolvedValueOnce({});

    const stream = Readable.from([Buffer.from("video-data")]);
    await putMediaObjectStream("pages/pg-1/out.mp4", stream, "video/mp4", 4242);

    expect(s3SendMock).toHaveBeenCalledOnce();
    const cmd = s3SendMock.mock.calls[0]?.[0] as {
      Bucket?: string;
      Key?: string;
      Body?: unknown;
      ContentType?: string;
      ContentLength?: number;
      CacheControl?: string;
    };
    expect(cmd.Bucket).toBe("test-bucket");
    expect(cmd.Key).toBe("pages/pg-1/out.mp4");
    expect(cmd.Body).toBe(stream);
    expect(cmd.ContentType).toBe("video/mp4");
    expect(cmd.ContentLength).toBe(4242);
    expect(cmd.CacheControl).toBe("public, max-age=31536000, immutable");
  });
});

// ── purgeMediaCdnCache ────────────────────────────────────────────────────────

describe("purgeMediaCdnCache: no-op for empty array", () => {
  it("returns without calling fetch when urls is empty", async () => {
    await purgeMediaCdnCache([]);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe("purgeMediaCdnCache: credentials present", () => {
  it("calls the Cloudflare purge API with the supplied URLs", async () => {
    mockFetch.mockResolvedValueOnce({ ok: true });

    await purgeMediaCdnCache(["https://cdn.example.com/vid.mp4"]);

    expect(mockFetch).toHaveBeenCalledOnce();
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("cf-zone");
    expect(url).toContain("purge_cache");
    expect((init.headers as Record<string, string>)["Authorization"]).toBe(
      "Bearer cf-token",
    );
    const body = JSON.parse(init.body as string) as { files: string[] };
    expect(body.files).toContain("https://cdn.example.com/vid.mp4");
  });

  it("splits more than 30 URLs into Cloudflare-sized batches", async () => {
    mockFetch.mockResolvedValue({ ok: true });
    const urls = Array.from({ length: 31 }, (_, i) => `https://cdn.example.com/${String(i)}.webp`);

    await purgeMediaCdnCache(urls);

    expect(mockFetch).toHaveBeenCalledTimes(2);
    const sizes = mockFetch.mock.calls.map((c) => (JSON.parse((c[1] as RequestInit).body as string) as { files: string[] }).files.length);
    expect(sizes).toEqual([30, 1]);
  });

  it("does not throw when the Cloudflare API returns a non-ok status", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 403,
      text: () => Promise.resolve("Forbidden"),
    });

    // Must not throw — purge failure is non-fatal
    await expect(
      purgeMediaCdnCache(["https://cdn.example.com/vid.mp4"]),
    ).resolves.toBeUndefined();
  });

  it("does not throw when fetch itself rejects", async () => {
    mockFetch.mockRejectedValueOnce(new Error("Network error"));

    await expect(
      purgeMediaCdnCache(["https://cdn.example.com/vid.mp4"]),
    ).resolves.toBeUndefined();
  });

  it("aborts a hung Cloudflare call after the per-batch timeout and carries on (SEC-PUB-4)", async () => {
    // AbortSignal.timeout is not driven by vitest's fake timers, so hand out
    // controllable signals and record the requested budget.
    const controllers: AbortController[] = [];
    const timeoutSpy = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => {
      const controller = new AbortController();
      controllers.push(controller);
      return controller.signal;
    });
    try {
      // A fetch that never settles on its own: only the abort signal can end it.
      mockFetch.mockImplementation(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => { reject(new Error("aborted")); });
          }),
      );
      const urls = Array.from({ length: 31 }, (_, i) => `https://cdn.example.com/${String(i)}.webp`);
      const done = purgeMediaCdnCache(urls);

      await vi.waitFor(() => { expect(mockFetch).toHaveBeenCalledTimes(1); });
      expect(timeoutSpy).toHaveBeenCalledWith(10_000);
      controllers[0]?.abort(new Error("timed out")); // first batch times out...
      await vi.waitFor(() => { expect(mockFetch).toHaveBeenCalledTimes(2); }); // ...the next still runs
      controllers[1]?.abort(new Error("timed out"));
      await expect(done).resolves.toBeUndefined();
      expect(warnSpy).toHaveBeenCalledWith(expect.objectContaining({ err: expect.anything() }), "CDN purge failed");
    } finally {
      timeoutSpy.mockRestore();
      mockFetch.mockReset();
    }
  });

  it("truncates a huge error body in the log", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: () => Promise.resolve("x".repeat(100_000)),
    });
    await purgeMediaCdnCache(["https://cdn.example.com/vid.mp4"]);
    const call = warnSpy.mock.calls.find((c) => c[1] === "CDN purge returned non-OK response");
    expect(call).toBeDefined();
    expect((call?.[0] as { body: string }).body).toHaveLength(500);
  });
});

// ── migrateUrlsToR2: SSRF guard ───────────────────────────────────────────────

describe("migrateUrlsToR2: SSRF block", () => {
  it("records an error for http:// URLs (non-https)", async () => {
    const { urlMapping, errors } = await migrateUrlsToR2("pg-ssrf", [
      { originalUrl: "http://example.com/img.jpg", filename: "img.jpg" },
    ]);
    expect(Object.keys(urlMapping)).toHaveLength(0);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/only https/i);
  });

  it("records an error for localhost URLs", async () => {
    const { errors } = await migrateUrlsToR2("pg-ssrf", [
      { originalUrl: "https://localhost/secret", filename: "secret" },
    ]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/not publicly routable/i);
  });

  it("records an error for 127.x.x.x addresses", async () => {
    const { errors } = await migrateUrlsToR2("pg-ssrf", [
      { originalUrl: "https://127.0.0.1/admin", filename: "admin" },
    ]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/not publicly routable/i);
  });

  it("records an error for 10.x.x.x private addresses", async () => {
    const { errors } = await migrateUrlsToR2("pg-ssrf", [
      { originalUrl: "https://10.0.0.1/internal", filename: "internal" },
    ]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/not publicly routable/i);
  });

  it("records an error for 192.168.x.x addresses", async () => {
    const { errors } = await migrateUrlsToR2("pg-ssrf", [
      { originalUrl: "https://192.168.1.1/router", filename: "router" },
    ]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/not publicly routable/i);
  });

  it("records an error for an invalid (unparseable) URL", async () => {
    const { errors } = await migrateUrlsToR2("pg-ssrf", [
      { originalUrl: "not a url at all", filename: "file" },
    ]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/invalid URL/i);
  });
});

// ── migrateUrlsToR2: content-type guard ──────────────────────────────────────

describe("migrateUrlsToR2: content-type rejection", () => {
  it("records an error when the server returns text/html", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)),
      headers: { get: (h: string) => (h === "content-type" ? "text/html" : null) },
    });

    const { errors } = await migrateUrlsToR2("pg-ct", [
      { originalUrl: "https://example.com/img.jpg", filename: "img.jpg" },
    ]);

    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/Unsupported content-type/i);
  });

  it("allows application/pdf content-type", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(100)),
      headers: { get: (h: string) => (h === "content-type" ? "application/pdf" : null) },
    });
    s3SendMock.mockResolvedValueOnce({});

    const { errors } = await migrateUrlsToR2("pg-pdf", [
      { originalUrl: "https://example.com/doc.pdf", filename: "doc.pdf" },
    ]);

    expect(errors).toHaveLength(0);
  });

  it("allows video/* content-type", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(200)),
      headers: { get: (h: string) => (h === "content-type" ? "video/mp4" : null) },
    });
    s3SendMock.mockResolvedValueOnce({});

    const { errors } = await migrateUrlsToR2("pg-video", [
      { originalUrl: "https://example.com/vid.mp4", filename: "vid.mp4" },
    ]);

    expect(errors).toHaveLength(0);
  });
});

// ── migrateUrlsToR2: size cap ─────────────────────────────────────────────────

describe("migrateUrlsToR2: size cap", () => {
  it("records an error when content-length header exceeds 25 MB", async () => {
    const over25MB = 26 * 1024 * 1024;
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)),
      headers: {
        get: (h: string) => {
          if (h === "content-type") return "image/jpeg";
          if (h === "content-length") return String(over25MB);
          return null;
        },
      },
    });

    const { errors } = await migrateUrlsToR2("pg-size", [
      { originalUrl: "https://example.com/huge.jpg", filename: "huge.jpg" },
    ]);

    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/too large/i);
  });

  it("records an error when the downloaded buffer exceeds 25 MB", async () => {
    const over25MB = 26 * 1024 * 1024;
    const bigBuffer = new ArrayBuffer(over25MB);
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(bigBuffer),
      headers: {
        get: (h: string) => (h === "content-type" ? "image/jpeg" : null),
      },
    });

    const { errors } = await migrateUrlsToR2("pg-size2", [
      { originalUrl: "https://example.com/huge2.jpg", filename: "huge2.jpg" },
    ]);

    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/too large/i);
  });
});

// ── migrateUrlsToR2: S3 upload failure ───────────────────────────────────────

describe("migrateUrlsToR2: S3 upload failure", () => {
  it("records an error when S3 send rejects and does not abort other items", async () => {
    // First item: S3 fails
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(10)),
      headers: { get: (h: string) => (h === "content-type" ? "image/jpeg" : null) },
    });
    s3SendMock.mockRejectedValueOnce(new Error("AccessDenied"));

    // Second item: succeeds
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(10)),
      headers: { get: (h: string) => (h === "content-type" ? "image/png" : null) },
    });
    s3SendMock.mockResolvedValueOnce({});

    const { urlMapping, errors } = await migrateUrlsToR2("pg-s3fail", [
      { originalUrl: "https://example.com/a.jpg", filename: "a.jpg" },
      { originalUrl: "https://example.com/b.png", filename: "b.png" },
    ]);

    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/AccessDenied/);
    expect(Object.keys(urlMapping)).toHaveLength(1);
  });
});

describe("migration batch bounds", () => {
  it("rejects more than 200 entries before downloading", async () => {
    await expect(migrateUrlsToR2("page", Array.from({ length: 201 }, () => ({ originalUrl: "https://example.com/a.jpg", filename: "a.jpg" })))).rejects.toThrow("200 items");
    expect(mockFetch).not.toHaveBeenCalled();
  });
  it("reports remaining URLs without opening connections after the batch deadline", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValueOnce(1000).mockReturnValue(61_001);
    try {
      const result = await migrateUrlsToR2("page", [{ originalUrl: "https://example.com/a.jpg", filename: "a.jpg" }]);
      expect(result.errors[0]).toContain("batch timed out");
      expect(mockFetch).not.toHaveBeenCalled();
    } finally { now.mockRestore(); }
  });
});
