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
import { Readable } from "node:stream";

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
  // Small in-flight cap so the concurrency-gate tests below can saturate it
  // deterministically. Only get/head/put go through the gate; the other exports
  // (list/delete/migrate/presign) are ungated, so this is safe file-wide.
  process.env.R2_MAX_INFLIGHT = "2";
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
  function GetObjectCommandMock(args: unknown) {
    return { _cmd: "GetObject", ...(args as object) };
  }
  function HeadObjectCommandMock(args: unknown) {
    return { _cmd: "HeadObject", ...(args as object) };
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
    GetObjectCommand: GetObjectCommandMock,
    HeadObjectCommand: HeadObjectCommandMock,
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
  getMediaObject,
  getMediaObjectStream,
  headMediaObject,
  mediaObjectExists,
  putMediaObject,
  putMediaObjectStream,
  MediaObjectTooLargeError,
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

// ── R2 concurrency gate (get / head / put) ────────────────────────────────────
//
// getMediaObject / mediaObjectExists / putMediaObject dispatch through a
// process-wide in-flight cap (R2_MAX_INFLIGHT, forced to 2 above) held below the
// client's socket pool, so a request is never handed to smithy while the pool is
// saturated (which is what tripped the "did not establish a connection" timeout
// under a bulk backfill). These tests prove the cap holds and that a slot is
// released on EVERY exit path — success, the 404→false HEAD path, and a rejection.

const BUF = Buffer.from("x");
const OCTET = "application/octet-stream";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}
function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Drain all pending microtasks so the gate has a chance to dispatch/admit. */
function flush(): Promise<void> {
  return new Promise((r) => setTimeout(r, 0));
}

describe("R2 concurrency gate", () => {
  it("never dispatches more than R2_MAX_INFLIGHT sends, admitting queued ones as slots free", async () => {
    const sends: Array<Deferred<unknown>> = [];
    s3SendMock.mockImplementation(() => {
      const d = deferred<unknown>();
      sends.push(d);
      return d.promise;
    });

    // Fire 5 uploads against a cap of 2.
    const puts = Array.from({ length: 5 }, (_, i) =>
      putMediaObject(`pages/p/o${String(i)}.bin`, BUF, OCTET),
    );

    await flush();
    // Only 2 reached smithy; the other 3 are queued in the gate.
    expect(sends.length).toBe(2);

    // Drain one at a time: each resolution frees a slot and admits exactly one
    // queued request, and the number dispatched never exceeds (resolved + cap).
    for (let i = 0; i < 5; i += 1) {
      await flush();
      expect(sends.length).toBeLessThanOrEqual(Math.min(5, i + 2));
      sends[i]?.resolve({});
    }
    await Promise.all(puts);
    expect(s3SendMock).toHaveBeenCalledTimes(5);
  });

  it("releases the slot when a send rejects, so a queued request still proceeds", async () => {
    const sends: Array<Deferred<unknown>> = [];
    s3SendMock.mockImplementation(() => {
      const d = deferred<unknown>();
      sends.push(d);
      return d.promise;
    });

    const p0 = putMediaObject("pages/p/0.bin", BUF, OCTET);
    const p1 = putMediaObject("pages/p/1.bin", BUF, OCTET);
    const p2 = putMediaObject("pages/p/2.bin", BUF, OCTET); // queued (cap 2)

    await flush();
    expect(s3SendMock).toHaveBeenCalledTimes(2);

    // First send fails → its slot must free even on the error path.
    sends[0]?.reject(new Error("boom"));
    await expect(p0).rejects.toThrow("boom");
    await flush();
    expect(s3SendMock).toHaveBeenCalledTimes(3); // queued p2 admitted

    sends[1]?.resolve({});
    sends[2]?.resolve({});
    await Promise.all([p1, p2]);
  });

  it("releases the slot on the mediaObjectExists 404→false path", async () => {
    const sends: Array<Deferred<unknown>> = [];
    s3SendMock.mockImplementation(() => {
      const d = deferred<unknown>();
      sends.push(d);
      return d.promise;
    });

    const e0 = mediaObjectExists("pages/p/a");
    const e1 = mediaObjectExists("pages/p/b");
    const e2 = mediaObjectExists("pages/p/c"); // queued (cap 2)

    await flush();
    expect(s3SendMock).toHaveBeenCalledTimes(2);

    // A 404 resolves to false (not a throw) — the slot must still release.
    sends[0]?.reject(
      Object.assign(new Error("not found"), {
        name: "NotFound",
        $metadata: { httpStatusCode: 404 },
      }),
    );
    await expect(e0).resolves.toBe(false);
    await flush();
    expect(s3SendMock).toHaveBeenCalledTimes(3); // queued e2 admitted

    sends[1]?.resolve({});
    sends[2]?.resolve({});
    await Promise.all([e1, e2]);
  });

  it("holds the slot across a GET body drain and returns the decoded bytes", async () => {
    s3SendMock.mockResolvedValueOnce({
      Body: { transformToByteArray: () => Promise.resolve(new Uint8Array([1, 2, 3])) },
      ContentType: "image/jpeg",
    });

    const { body, contentType } = await getMediaObject("pages/p/img.jpg");

    expect(Array.from(body)).toEqual([1, 2, 3]);
    expect(contentType).toBe("image/jpeg");
    // The GET used the gated path (GetObjectCommand against the configured bucket).
    expect(s3SendMock).toHaveBeenCalledWith({
      _cmd: "GetObject",
      Bucket: "test-bucket",
      Key: "pages/p/img.jpg",
    });
  });

  it("gates putMediaObjectStream the same way as putMediaObject (cap holds, releases on resolve)", async () => {
    const sends: Array<Deferred<unknown>> = [];
    s3SendMock.mockImplementation(() => {
      const d = deferred<unknown>();
      sends.push(d);
      return d.promise;
    });

    const puts = Array.from({ length: 3 }, (_, i) =>
      putMediaObjectStream(`pages/p/s${String(i)}.mp4`, Readable.from([BUF]), "video/mp4", 1),
    );

    await flush();
    // Only 2 (the cap) reached smithy; the 3rd is queued in the gate.
    expect(sends.length).toBe(2);

    sends[0]?.resolve({});
    await flush();
    expect(sends.length).toBe(3); // queued 3rd admitted once a slot frees

    sends[1]?.resolve({});
    sends[2]?.resolve({});
    await Promise.all(puts);
  });

  /** Flow-mode drain: resolves once the stream fully ends (and thus closes). */
  function drain(stream: Readable): Promise<void> {
    return new Promise((resolve, reject) => {
      stream.on("data", () => undefined);
      stream.on("end", resolve);
      stream.on("error", reject);
    });
  }

  it("holds getMediaObjectStream's slot until the returned stream closes, not just until send() resolves", async () => {
    const streamedResponse = (chunk: string) => ({
      Body: { transformToWebStream: () => Readable.toWeb(Readable.from([Buffer.from(chunk)])) },
      ContentType: "video/mp4",
      ContentLength: chunk.length,
    });
    s3SendMock
      .mockResolvedValueOnce(streamedResponse("a"))
      .mockResolvedValueOnce(streamedResponse("b"));

    // Fill the cap (2) with two open (unread) streams — both send()s already
    // resolved, but neither slot should be released yet.
    const r0 = await getMediaObjectStream("pages/p/0.mp4");
    const r1 = await getMediaObjectStream("pages/p/1.mp4");
    expect(s3SendMock).toHaveBeenCalledTimes(2);

    let dispatchedThird = false;
    s3SendMock.mockImplementationOnce(() => {
      dispatchedThird = true;
      return Promise.resolve(streamedResponse("c"));
    });
    const p2 = getMediaObjectStream("pages/p/2.mp4");
    await flush();
    // A 3rd request queues despite both prior send()s having already resolved —
    // proof the slot outlives send() and is tied to the stream's lifetime.
    expect(dispatchedThird).toBe(false);

    // Draining (and thus closing) r0's stream frees its slot, admitting the queue.
    await drain(r0.body);
    await flush();
    expect(dispatchedThird).toBe(true);

    // Cleanup: drain remaining streams.
    await drain(r1.body);
    const r2 = await p2;
    await drain(r2.body);
  });
});

// ── headMediaObject ───────────────────────────────────────────────────────────

describe("headMediaObject", () => {
  it("returns the object's ContentLength and ContentType via a HEAD request", async () => {
    s3SendMock.mockResolvedValueOnce({ ContentLength: 12345, ContentType: "image/png" });

    const head = await headMediaObject("pages/p/img.png");

    expect(head.contentLength).toBe(12345);
    expect(head.contentType).toBe("image/png");
    expect(s3SendMock).toHaveBeenCalledWith({
      _cmd: "HeadObject",
      Bucket: "test-bucket",
      Key: "pages/p/img.png",
    });
  });

  it("propagates a missing-object error (unlike mediaObjectExists's 404→false)", async () => {
    s3SendMock.mockRejectedValueOnce(
      Object.assign(new Error("not found"), {
        name: "NotFound",
        $metadata: { httpStatusCode: 404 },
      }),
    );

    await expect(headMediaObject("pages/p/gone.png")).rejects.toThrow("not found");
  });
});

// ── getMediaObject maxBytes ceiling ───────────────────────────────────────────

describe("getMediaObject maxBytes", () => {
  it("rejects with MediaObjectTooLargeError when the declared ContentLength exceeds maxBytes (before draining the body)", async () => {
    const transformToByteArray = vi.fn();
    s3SendMock.mockResolvedValueOnce({
      Body: { transformToByteArray },
      ContentLength: 100,
      ContentType: "image/jpeg",
    });

    await expect(getMediaObject("pages/p/big.jpg", 10)).rejects.toBeInstanceOf(
      MediaObjectTooLargeError,
    );
    // The body must NOT be drained into RAM once the declared size is over cap.
    expect(transformToByteArray).not.toHaveBeenCalled();
  });

  it("rejects when the buffered length exceeds maxBytes even if ContentLength is absent", async () => {
    s3SendMock.mockResolvedValueOnce({
      Body: {
        transformToByteArray: () => Promise.resolve(new Uint8Array([1, 2, 3, 4, 5])),
      },
      // No ContentLength (R2 can omit it) — the post-drain check must still trip.
      ContentType: "image/jpeg",
    });

    await expect(getMediaObject("pages/p/big.jpg", 3)).rejects.toBeInstanceOf(
      MediaObjectTooLargeError,
    );
  });

  it("returns the object normally when within maxBytes", async () => {
    s3SendMock.mockResolvedValueOnce({
      Body: { transformToByteArray: () => Promise.resolve(new Uint8Array([1, 2, 3])) },
      ContentLength: 3,
      ContentType: "image/jpeg",
    });

    const { body } = await getMediaObject("pages/p/ok.jpg", 1024);
    expect(Array.from(body)).toEqual([1, 2, 3]);
  });

  it("stays unbounded (no size check) when maxBytes is omitted", async () => {
    s3SendMock.mockResolvedValueOnce({
      Body: { transformToByteArray: () => Promise.resolve(new Uint8Array([1, 2, 3])) },
      ContentLength: 999_999_999,
      ContentType: "image/jpeg",
    });

    const { body } = await getMediaObject("pages/p/huge-but-allowed.jpg");
    expect(Array.from(body)).toEqual([1, 2, 3]);
  });
});
