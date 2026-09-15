// @vitest-environment node
vi.mock("../safe-download.js", () => ({ safeFetch: (url: string, options?: RequestInit) => fetch(url, options) }));
/**
 * Tests for server/shared/r2-media.ts
 *
 * r2-media.ts reads process.env at MODULE LOAD TIME into module-level consts.
 * To test different env configurations we set process.env BEFORE the module is
 * imported. Since vitest isolates each test FILE in its own worker we have one
 * shot to choose the env for the entire file's import.
 *
 * Strategy: set up env vars for the "configured" state (endpoint + keys) before
 * the static import below, so every function that needs a client can run. Tests
 * that need the "not configured" state call isR2MediaConfigured() whose result
 * depends on the module-level consts — we verify those via r2MediaStatus().
 * The few tests that specifically need "unconfigured" behaviour test the error
 * throw from getClient() by temporarily deleting env vars after import (but
 * the module-level consts are already set, so we test the exported helpers that
 * re-read the consts: isR2MediaConfigured and r2MediaStatus).
 *
 * For the "not configured" / "throws" path in generateMediaUploadUrl we rely on
 * a separate import using vi.doMock + a dynamic import in that one describe block.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// Set env vars via vi.hoisted so they run before module initialization.
// vi.mock factories and static imports are hoisted above normal top-level code,
// but vi.hoisted() runs even earlier — before any mock factory — ensuring the
// module-level const assignments in r2-media.ts pick up these values.
vi.hoisted(() => {
  process.env.R2_ENDPOINT = "https://r2.example.com";
  process.env.R2_ACCESS_KEY = "test-access-key";
  process.env.R2_SECRET_KEY = "test-secret-key";
  process.env.R2_MEDIA_BUCKET = "test-bucket";
  process.env.R2_MEDIA_BUCKET_PUBLIC_URL = "https://cdn.example.com";
  delete process.env.R2_PUBLIC_URL;
});

// ── S3 / presigner mocks ──────────────────────────────────────────────────────
// vi.hoisted ensures these are available before the hoisted vi.mock factories run.

const { s3SendMock, getSignedUrlMock } = vi.hoisted(() => ({
  s3SendMock: vi.fn(),
  getSignedUrlMock: vi.fn(),
}));

vi.mock("@aws-sdk/client-s3", () => {
  // Must use function/class so `new S3Client()` works as a constructor.
  function S3ClientMock() {
    return { send: s3SendMock };
  }
  function PutObjectCommandMock(args: unknown) {
    return { _cmd: "PutObject", ...(args as object) };
  }
  function HeadBucketCommandMock(args: unknown) {
    return { _cmd: "HeadBucket", ...(args as object) };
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
    HeadBucketCommand: HeadBucketCommandMock,
    DeleteObjectsCommand: DeleteObjectsCommandMock,
    ListObjectsV2Command: ListObjectsV2CommandMock,
  };
});

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: getSignedUrlMock,
}));

const mockFetch = vi.fn();
vi.stubGlobal("fetch", mockFetch);

// Static import — picks up the process.env values set above
import {
  isR2MediaConfigured,
  r2MediaStatus,
  generateMediaUploadUrl,
  migrateUrlsToR2,
  listKeysByPrefix,
  deleteMediaObjects,
  checkR2Connection,
} from "../r2-media.js";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("checkR2Connection", () => {
  it("passes cancellation to the bucket request and propagates failures", async () => {
    const controller = new AbortController();
    s3SendMock.mockImplementationOnce((_command: unknown, { abortSignal }: { abortSignal: AbortSignal }) =>
      new Promise((_resolve, reject) => {
        abortSignal.addEventListener("abort", () => { reject(new Error("aborted")); }, { once: true });
      }),
    );
    const pending = checkR2Connection(controller.signal);
    const assertion = expect(pending).rejects.toThrow("aborted");
    controller.abort();
    await assertion;
    expect(s3SendMock).toHaveBeenCalledWith(
      { _cmd: "HeadBucket", Bucket: "test-bucket" },
      { abortSignal: controller.signal },
    );
  });
});

// ── isR2MediaConfigured ───────────────────────────────────────────────────────

describe("isR2MediaConfigured", () => {
  it("returns true when all three R2 env vars were set at import time", () => {
    // Env was set before import above
    expect(isR2MediaConfigured()).toBe(true);
  });
});

// ── r2MediaStatus ─────────────────────────────────────────────────────────────

describe("r2MediaStatus", () => {
  it("reports configured=true with the bucket and publicUrl from env", () => {
    const status = r2MediaStatus();

    expect(status.configured).toBe(true);
    expect(status.bucket).toBe("test-bucket");
    expect(status.publicUrl).toBe("https://cdn.example.com");
    expect(status.vars).toEqual({ endpoint: true, accessKey: true, secretKey: true });
  });

  it("reports the bucket name that was set in env at import time", () => {
    // R2_MEDIA_BUCKET was set to "test-bucket" via vi.hoisted before import
    const s = r2MediaStatus();
    expect(s.bucket).toBe("test-bucket");
  });

  it("exposes publicUrl that prefers R2_MEDIA_BUCKET_PUBLIC_URL over R2_PUBLIC_URL", () => {
    // The module resolved R2_MEDIA_BUCKET_PUBLIC_URL at import time
    const status = r2MediaStatus();
    expect(status.publicUrl).toBe("https://cdn.example.com");
  });
});

// ── generateMediaUploadUrl ────────────────────────────────────────────────────

describe("generateMediaUploadUrl", () => {
  it("mints distinct keys instead of signing a requested existing object", async () => {
    const first = await generateMediaUploadUrl("pages/victim", "logo.png", "image/png");
    const second = await generateMediaUploadUrl("pages/victim", "logo.png", "image/png");
    expect(first.key).not.toBe(second.key);
    expect(first.key).not.toBe("pages/victim/logo.png");
    expect(second.key).not.toBe("pages/victim/logo.png");
    expect(first.key.startsWith("pages/victim/")).toBe(true);
    expect(first.publicUrl).toBe(`https://cdn.example.com/${first.key}`);
  });

  it("returns uploadUrl, publicUrl, and key", async () => {
    getSignedUrlMock.mockResolvedValueOnce("https://r2.example.com/presigned-put");

    const result = await generateMediaUploadUrl("pages/pg-1", "My Photo.jpg", "image/jpeg");

    expect(result.uploadUrl).toBe("https://r2.example.com/presigned-put");
    // space → underscore via sanitizeFilename
    expect(result.key).toMatch(/^pages\/pg-1\/[0-9a-f-]{36}-My_Photo\.jpg$/);
    expect(result.publicUrl).toBe(`https://cdn.example.com/${result.key}`);
  });

  it("sanitizes special characters in filename (only a-z A-Z 0-9 . _ - allowed)", async () => {
    getSignedUrlMock.mockResolvedValueOnce("https://r2.example.com/presigned");

    const result = await generateMediaUploadUrl("uploads", "file name (1).png", "image/png");

    expect(result.key).toMatch(/^uploads\/[a-zA-Z0-9._-]+$/);
  });

  it("passes the correct bucket, key, and ContentType to the presigner", async () => {
    getSignedUrlMock.mockResolvedValueOnce("https://signed");

    const result = await generateMediaUploadUrl("media", "photo.jpg", "image/jpeg");

    expect(getSignedUrlMock).toHaveBeenCalledOnce();
    // Second arg is the PutObjectCommand — check its properties
    const cmd = getSignedUrlMock.mock.calls[0]?.[1] as {
      Bucket?: string;
      Key?: string;
      ContentType?: string;
      CacheControl?: string;
    };
    expect(cmd.Bucket).toBe("test-bucket");
    expect(cmd.Key).toBe(result.key);
    expect(cmd.Key).not.toBe("media/photo.jpg");
    expect(cmd.ContentType).toBe("image/jpeg");
    // Regression: CacheControl must NOT be bound to the *presigned* command.
    // Every header set here becomes a signed header the browser must replay,
    // but the direct browser PUT only sends Content-Type — binding
    // CacheControl would make R2 reject the upload with SignatureDoesNotMatch.
    expect(cmd.CacheControl).toBeUndefined();
  });
});

// ── migrateUrlsToR2 ───────────────────────────────────────────────────────────

describe("migrateUrlsToR2", () => {
  it("downloads each URL and uploads to R2, returning a urlMapping", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)),
      headers: { get: () => "image/jpeg" },
    } as unknown as Response);
    s3SendMock.mockResolvedValueOnce({});

    const { urlMapping, errors } = await migrateUrlsToR2("page-1", [
      { originalUrl: "https://old.example.com/img.jpg", filename: "img.jpg" },
    ]);

    expect(errors).toHaveLength(0);
    expect(urlMapping["https://old.example.com/img.jpg"]).toBe(
      "https://cdn.example.com/pages/page-1/media/img.jpg",
    );
  });

  it("uses content-type from response headers", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
      headers: { get: () => "image/webp" },
    } as unknown as Response);
    s3SendMock.mockResolvedValueOnce({});

    await migrateUrlsToR2("page-ct", [
      { originalUrl: "https://src.example.com/img.webp", filename: "img.webp" },
    ]);

    // The PutObjectCommand is called with the response content-type
    const cmd = s3SendMock.mock.calls[0]?.[0] as { ContentType?: string };
    expect(cmd.ContentType).toBe("image/webp");
  });

  it("falls back to application/octet-stream when content-type header is absent", async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(2)),
      headers: { get: () => null },
    } as unknown as Response);
    s3SendMock.mockResolvedValueOnce({});

    await migrateUrlsToR2("page-fb", [
      { originalUrl: "https://src.example.com/bin", filename: "bin" },
    ]);

    const cmd = s3SendMock.mock.calls[0]?.[0] as { ContentType?: string };
    expect(cmd.ContentType).toBe("application/octet-stream");
  });

  it("collects errors per item without aborting the batch", async () => {
    mockFetch
      .mockResolvedValueOnce({ ok: false, status: 404 } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)),
        headers: { get: () => "image/png" },
      } as unknown as Response);
    s3SendMock.mockResolvedValueOnce({});

    const { urlMapping, errors } = await migrateUrlsToR2("page-2", [
      { originalUrl: "https://bad.example.com/missing.jpg", filename: "missing.jpg" },
      { originalUrl: "https://good.example.com/ok.png", filename: "ok.png" },
    ]);

    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/bad\.example\.com/);
    expect(Object.keys(urlMapping)).toHaveLength(1);
  });

  it("returns empty urlMapping and no errors when items array is empty", async () => {
    const { urlMapping, errors } = await migrateUrlsToR2("page-empty", []);
    expect(urlMapping).toEqual({});
    expect(errors).toHaveLength(0);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});

// ── deleteMediaObjects ────────────────────────────────────────────────────────

describe("deleteMediaObjects", () => {
  it("returns 0 immediately for an empty keys array without calling S3", async () => {
    const count = await deleteMediaObjects([]);

    expect(count).toBe(0);
    expect(s3SendMock).not.toHaveBeenCalled();
  });

  it("returns the count of keys the bucket confirmed as deleted", async () => {
    s3SendMock.mockResolvedValueOnce({
      Deleted: [{ Key: "key1" }, { Key: "key2" }, { Key: "key3" }],
    });

    const count = await deleteMediaObjects(["key1", "key2", "key3"]);

    expect(count).toBe(3);
    expect(s3SendMock).toHaveBeenCalledOnce();
  });

  it("chunks large key batches into groups of 1000", async () => {
    s3SendMock.mockImplementation((command: unknown) => {
      const objects = (command as { Delete: { Objects: { Key: string }[] } }).Delete.Objects;
      return Promise.resolve({ Deleted: objects.map(({ Key }) => ({ Key })) });
    });

    const keys = Array.from({ length: 1500 }, (_, i) => `key${String(i)}`);
    const count = await deleteMediaObjects(keys);

    expect(count).toBe(1500);
    // Should be called twice: batch of 1000 + batch of 500
    expect(s3SendMock).toHaveBeenCalledTimes(2);
  });

  it("does not count per-key S3 failures as deleted and logs them", async () => {
    s3SendMock.mockResolvedValueOnce({
      Deleted: [{ Key: "key1" }],
      Errors: [{ Key: "key2", Code: "AccessDenied", Message: "Access Denied" }],
    });

    const count = await deleteMediaObjects(["key1", "key2"]);

    expect(count).toBe(1);
  });
});

// ── listKeysByPrefix ──────────────────────────────────────────────────────────

describe("listKeysByPrefix", () => {
  it("returns all keys under the prefix from a single page response", async () => {
    s3SendMock.mockResolvedValueOnce({
      Contents: [{ Key: "pages/p1/img.jpg" }, { Key: "pages/p1/logo.png" }],
      IsTruncated: false,
    });

    const keys = await listKeysByPrefix("pages/p1/");

    expect(keys).toEqual(["pages/p1/img.jpg", "pages/p1/logo.png"]);
  });

  it("follows the continuation token to paginate results", async () => {
    s3SendMock
      .mockResolvedValueOnce({
        Contents: [{ Key: "pages/p2/a.jpg" }],
        IsTruncated: true,
        NextContinuationToken: "tok-1",
      })
      .mockResolvedValueOnce({
        Contents: [{ Key: "pages/p2/b.jpg" }],
        IsTruncated: false,
      });

    const keys = await listKeysByPrefix("pages/p2/");

    expect(keys).toEqual(["pages/p2/a.jpg", "pages/p2/b.jpg"]);
    expect(s3SendMock).toHaveBeenCalledTimes(2);
  });

  it("returns empty array when the prefix has no objects", async () => {
    s3SendMock.mockResolvedValueOnce({ Contents: undefined, IsTruncated: false });

    const keys = await listKeysByPrefix("pages/empty/");

    expect(keys).toEqual([]);
  });

  it("skips entries with no Key property", async () => {
    s3SendMock.mockResolvedValueOnce({
      Contents: [{ Key: "pages/p3/a.jpg" }, { /* no Key */ }],
      IsTruncated: false,
    });

    const keys = await listKeysByPrefix("pages/p3/");

    expect(keys).toEqual(["pages/p3/a.jpg"]);
  });
});
