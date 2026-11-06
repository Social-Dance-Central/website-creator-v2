// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import sharp from "sharp";
import { crc32, deflateSync } from "node:zlib";

// r2-media: mock at the path relative to THIS test file
// (../../../shared/r2-media.js → server/shared/r2-media.js)
const {
  getMediaObjectMock,
  putMediaObjectMock,
  mediaObjectExistsMock,
  headMediaObjectMock,
  purgeMediaCdnCacheMock,
  MediaObjectTooLargeErrorMock,
} = vi.hoisted(() => {
  // A real error class the mock exports so `err instanceof
  // MediaObjectTooLargeError` in the job resolves against the same constructor
  // the job imports. Defined inside vi.hoisted so it exists before the (hoisted)
  // vi.mock factory below references it.
  class MediaObjectTooLargeError extends Error {
    readonly key: string;
    readonly size: number;
    readonly maxBytes: number;
    constructor(key: string, size: number, maxBytes: number) {
      super(`R2 object ${key} too large (${String(size)} > ${String(maxBytes)})`);
      this.name = "MediaObjectTooLargeError";
      this.key = key;
      this.size = size;
      this.maxBytes = maxBytes;
    }
  }
  return {
    getMediaObjectMock: vi.fn(),
    putMediaObjectMock: vi.fn(),
    mediaObjectExistsMock: vi.fn(),
    headMediaObjectMock: vi.fn(),
    purgeMediaCdnCacheMock: vi.fn(),
    MediaObjectTooLargeErrorMock: MediaObjectTooLargeError,
  };
});

vi.mock("../../../shared/r2-media.js", () => ({
  getMediaObject: getMediaObjectMock,
  putMediaObject: putMediaObjectMock,
  mediaObjectExists: mediaObjectExistsMock,
  headMediaObject: headMediaObjectMock,
  purgeMediaCdnCache: purgeMediaCdnCacheMock,
  mediaPublicUrlForKey: (key: string) => `https://media.test/${key}`,
  MediaObjectTooLargeError: MediaObjectTooLargeErrorMock,
}));

import { VARIANT_MAX_INPUT_PIXELS, handleGenerateImageVariants } from "../generate-image-variants.js";

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A tiny PNG whose header claims width x height (a decompression bomb's shape): one row of data. */
function pngClaiming(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(Buffer.alloc(1 + width * 4))),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

/** A real raster image of the given size (sharp reads its metadata for real). */
async function makeImage(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: "#888888" },
  })
    .jpeg()
    .toBuffer();
}

const FULL_LADDER = [400, 600, 900, 1200, 1600, 2048, 2560];
const NL_WIDTHS = [400, 800];

/** The lossy `__w{n}.v2.webp` rung widths passed to putMediaObject, ascending. */
function writtenWidths(): number[] {
  return putMediaObjectMock.mock.calls
    .map((c) => {
      const key = c[0] as string;
      const m = /__w(\d+)\.v2\.webp$/.exec(key);
      return m ? Number(m[1]) : NaN;
    })
    .filter((n) => !Number.isNaN(n))
    .sort((a, b) => a - b);
}

/** The lossy `__w{n}.v2.avif` rung widths passed to putMediaObject, ascending. */
function writtenAvifWidths(): number[] {
  return putMediaObjectMock.mock.calls
    .map((c) => {
      const key = c[0] as string;
      const m = /__w(\d+)\.v2\.avif$/.exec(key);
      return m ? Number(m[1]) : NaN;
    })
    .filter((n) => !Number.isNaN(n))
    .sort((a, b) => a - b);
}

/** The near-lossless `__w{n}.v2.nl.webp` rung widths passed to putMediaObject. */
function writtenNlWidths(): number[] {
  return putMediaObjectMock.mock.calls
    .map((c) => {
      const key = c[0] as string;
      const m = /__w(\d+)\.v2\.nl\.webp$/.exec(key);
      return m ? Number(m[1]) : NaN;
    })
    .filter((n) => !Number.isNaN(n))
    .sort((a, b) => a - b);
}

/** Decoded pixel widths of every written buffer (WebP + AVIF). */
async function writtenPixelWidths(): Promise<number[]> {
  return Promise.all(
    putMediaObjectMock.mock.calls.map(async (c) => {
      const meta = await sharp(c[1] as Buffer).metadata();
      return meta.width ?? 0;
    }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mediaObjectExistsMock.mockResolvedValue(false);
  putMediaObjectMock.mockResolvedValue(undefined);
  // Default: HEAD reports a small, in-bounds object so the size guard is a no-op.
  headMediaObjectMock.mockResolvedValue({ contentLength: 1024, contentType: "image/jpeg" });
});

describe("handleGenerateImageVariants", () => {
  it("writes a key for EVERY ladder rung (never 404), extension retained", async () => {
    const body = await makeImage(1200, 800);
    getMediaObjectMock.mockResolvedValue({ body, contentType: "image/jpeg" });

    await handleGenerateImageVariants("pages/abc/DSC05094.jpg");

    // Each lossy rung emits BOTH a WebP and an AVIF key.
    expect(writtenWidths()).toEqual(FULL_LADDER);
    expect(writtenAvifWidths()).toEqual(FULL_LADDER);
    // Near-lossless is opt-in (logo publish path only) — the default call here
    // writes none.
    expect(writtenNlWidths()).toEqual([]);
    // Every write targets an append-form v2 variant key (extension kept), in the
    // lossy WebP (`.v2.webp`), lossy AVIF (`.v2.avif`), or near-lossless
    // (`.v2.nl.webp`) form, with the matching content type.
    for (const call of putMediaObjectMock.mock.calls) {
      const key = call[0] as string;
      expect(key).toMatch(/^pages\/abc\/DSC05094\.jpg__w\d+\.v2(?:\.nl)?\.(?:webp|avif)$/);
      expect(call[2]).toBe(key.endsWith(".avif") ? "image/avif" : "image/webp");
    }
  });

  it("produces real AVIF bytes for the lossy rungs", async () => {
    const body = await makeImage(600, 400);
    getMediaObjectMock.mockResolvedValue({ body, contentType: "image/jpeg" });

    await handleGenerateImageVariants("pages/abc/DSC05094.jpg");

    const avifCall = putMediaObjectMock.mock.calls.find((c) =>
      (c[0] as string).endsWith(".v2.avif"),
    );
    expect(avifCall).toBeDefined();
    const meta = await sharp(avifCall?.[1] as Buffer).metadata();
    // sharp reports heif for the AVIF container; compression is av1.
    expect(meta.format).toBe("heif");
    expect(avifCall?.[2]).toBe("image/avif");
  });

  it("also writes near-lossless `.nl.webp` variants at the small logo widths when requested", async () => {
    const body = await makeImage(1200, 800);
    getMediaObjectMock.mockResolvedValue({ body, contentType: "image/jpeg" });

    await handleGenerateImageVariants("uploads/logo.png", { nearLossless: true });

    expect(writtenNlWidths()).toEqual(NL_WIDTHS);
    for (const w of NL_WIDTHS) {
      const keys = putMediaObjectMock.mock.calls.map((c) => c[0] as string);
      expect(keys).toContain(`uploads/logo.png__w${String(w)}.v2.nl.webp`);
    }
    // Near-lossless pixels are still capped at the original (no upscaling).
    for (const w of await writtenPixelWidths()) {
      expect(w).toBeLessThanOrEqual(1200);
    }
  });

  it("writes the 2560 hero rung (never 404 for a large hero)", async () => {
    const body = await makeImage(4000, 2600);
    getMediaObjectMock.mockResolvedValue({ body, contentType: "image/jpeg" });

    await handleGenerateImageVariants("pages/abc/hero.jpg");

    const keys = putMediaObjectMock.mock.calls.map((c) => c[0] as string);
    expect(keys).toContain("pages/abc/hero.jpg__w2560.v2.webp");
    expect(keys).toContain("pages/abc/hero.jpg__w2560.v2.avif");
    expect(writtenWidths()).toEqual(FULL_LADDER);
    // The only 4000×2600 case: encoding the 2560 AVIF rung is single-threaded
    // (sharp.concurrency(1), see generate-image-variants.ts) and CPU-starved under
    // the full parallel suite, so it can exceed the default 5s. ~2.6s solo; 30s of
    // headroom keeps it green under load while still catching a genuine hang.
  }, 30000);

  it("never upscales pixels: all rung keys written but decoded widths ≤ origWidth", async () => {
    const body = await makeImage(1200, 800);
    getMediaObjectMock.mockResolvedValue({ body, contentType: "image/jpeg" });

    await handleGenerateImageVariants("pages/abc/DSC05094.jpg");

    expect(writtenWidths()).toEqual(FULL_LADDER);
    for (const w of await writtenPixelWidths()) {
      expect(w).toBeLessThanOrEqual(1200);
    }
  });

  it("a sub-2048 original still writes a __w2048.webp key (the hero guarantee)", async () => {
    const body = await makeImage(1000, 700);
    getMediaObjectMock.mockResolvedValue({ body, contentType: "image/jpeg" });

    await handleGenerateImageVariants("pages/abc/hero.jpg");

    const keys = putMediaObjectMock.mock.calls.map((c) => c[0] as string);
    expect(keys).toContain("pages/abc/hero.jpg__w2048.v2.webp");
    expect(writtenWidths()).toEqual(FULL_LADDER);
    // The __w1600 / __w2048 rungs reuse the 1000px buffer — no upscaling.
    for (const w of await writtenPixelWidths()) {
      expect(w).toBeLessThanOrEqual(1000);
    }
  });

  it("produces real WebP bytes (sharp re-encode)", async () => {
    const body = await makeImage(600, 400);
    getMediaObjectMock.mockResolvedValue({ body, contentType: "image/jpeg" });

    await handleGenerateImageVariants("uploads/pic.png");

    const firstOut = putMediaObjectMock.mock.calls[0]?.[1] as Buffer;
    expect(Buffer.isBuffer(firstOut)).toBe(true);
    const meta = await sharp(firstOut).metadata();
    expect(meta.format).toBe("webp");
  });

  it("a tiny image writes all rung KEYS but pixel widths stay ≤ the original", async () => {
    const body = await makeImage(120, 90);
    getMediaObjectMock.mockResolvedValue({ body, contentType: "image/jpeg" });

    await handleGenerateImageVariants("uploads/tiny.jpg");

    // All rung keys exist so the renderer never 404s…
    expect(writtenWidths()).toEqual(FULL_LADDER);
    // …but no rung is upscaled beyond the 120px original.
    for (const w of await writtenPixelWidths()) {
      expect(w).toBeLessThanOrEqual(120);
    }
  });

  it("skips existing variants per-format independently (idempotent, full ladder)", async () => {
    const body = await makeImage(1200, 800);
    getMediaObjectMock.mockResolvedValue({ body, contentType: "image/jpeg" });
    // Only the WebP 600 rung already present → its WebP write is skipped, but the
    // AVIF 600 rung (a distinct key) is still written, as are all other rungs.
    mediaObjectExistsMock.mockImplementation((key: string) =>
      Promise.resolve(key.endsWith("__w600.v2.webp")),
    );

    await handleGenerateImageVariants("pages/abc/DSC05094.jpg");

    expect(writtenWidths()).toEqual([400, 900, 1200, 1600, 2048, 2560]);
    expect(writtenAvifWidths()).toEqual(FULL_LADDER);
  });

  it("purges the written variant URLs only when asked (self-heal: their 404s may be cached)", async () => {
    const body = await makeImage(1200, 800);
    getMediaObjectMock.mockResolvedValue({ body, contentType: "image/jpeg" });
    mediaObjectExistsMock.mockImplementation((key: string) => Promise.resolve(key.endsWith("__w600.v2.webp")));

    await handleGenerateImageVariants("pages/abc/DSC05094.jpg");
    expect(purgeMediaCdnCacheMock).not.toHaveBeenCalled();

    await handleGenerateImageVariants("pages/abc/DSC05094.jpg", { purgeCdn: true });
    expect(purgeMediaCdnCacheMock).toHaveBeenCalledTimes(1);
    const urls = purgeMediaCdnCacheMock.mock.calls[0]?.[0] as string[];
    expect(urls).toHaveLength(13); // 14 lossy rungs minus the existing 600 WebP
    expect(urls).toContain("https://media.test/pages/abc/DSC05094.jpg__w2560.v2.avif");
    expect(urls).not.toContain("https://media.test/pages/abc/DSC05094.jpg__w600.v2.webp");
  });

  it("no-ops for non-raster keys (never downloads)", async () => {
    await handleGenerateImageVariants("pages/abc/logo.svg");
    expect(getMediaObjectMock).not.toHaveBeenCalled();
    expect(putMediaObjectMock).not.toHaveBeenCalled();
  });

  it("no-ops for a variant key (v1, v2 webp, or v2 avif — never a variant-of-a-variant)", async () => {
    for (const variant of [
      "pages/abc/DSC05094.jpg__w600.webp", // legacy v1
      "pages/abc/DSC05094.jpg__w600.v2.webp",
      "pages/abc/DSC05094.jpg__w600.v2.avif",
    ]) {
      vi.clearAllMocks();
      await handleGenerateImageVariants(variant);
      expect(getMediaObjectMock).not.toHaveBeenCalled();
      expect(putMediaObjectMock).not.toHaveBeenCalled();
    }
  });

  it("skips svg/gif content types after download", async () => {
    getMediaObjectMock.mockResolvedValue({
      body: Buffer.from("<svg/>"),
      contentType: "image/svg+xml",
    });
    // A .png key that R2 reports as svg content — still skipped.
    await handleGenerateImageVariants("uploads/weird.png");
    expect(putMediaObjectMock).not.toHaveBeenCalled();
  });

  it("treats an unreadable/corrupt image as permanent (returns, does NOT throw)", async () => {
    getMediaObjectMock.mockResolvedValue({
      body: Buffer.from("this is not a valid image"),
      contentType: "image/jpeg",
    });

    // Must resolve (no throw → pg-boss won't retry a hopeless job) and write nothing.
    await expect(
      handleGenerateImageVariants("uploads/corrupt.jpg"),
    ).resolves.toBeUndefined();
    expect(putMediaObjectMock).not.toHaveBeenCalled();
  });

  it("permanently skips an image above the pixel limit without decoding a pixel (SEC-PUB-7)", async () => {
    const bomb = pngClaiming(12_000, 10_000); // 120 MP: under sharp's default, over ours
    expect(12_000 * 10_000).toBeGreaterThan(VARIANT_MAX_INPUT_PIXELS);
    getMediaObjectMock.mockResolvedValue({ body: bomb, contentType: "image/png" });
    const toBuffer = vi.spyOn(sharp.prototype, "toBuffer");

    await expect(handleGenerateImageVariants("pages/abc/bomb.png")).resolves.toBeUndefined();
    expect(toBuffer).not.toHaveBeenCalled();
    expect(putMediaObjectMock).not.toHaveBeenCalled();

    toBuffer.mockRestore();
  });

  it("propagates R2 errors so transient failures still retry", async () => {
    getMediaObjectMock.mockRejectedValue(new Error("R2 down"));
    await expect(
      handleGenerateImageVariants("uploads/pic.jpg"),
    ).rejects.toThrow("R2 down");
  });

  // W-R2: sharp types `metadata.width` as a required number, but it can come
  // back `undefined` at runtime for some inputs. The old guard was
  // `origWidth <= 0`, and `undefined <= 0` is `false`, so it slipped through
  // to `Math.min(width, undefined)` → `NaN` → a throwing `resize({width: NaN})`
  // — a "corrupt" image that decodes fine but reports no width used to burn
  // all 3 pg-boss retries and dead-letter instead of being skipped gracefully.
  it("skips gracefully (does NOT throw) when sharp metadata reports no width", async () => {
    const body = await makeImage(600, 400);
    getMediaObjectMock.mockResolvedValue({ body, contentType: "image/jpeg" });
    const metadataSpy = vi
      .spyOn(sharp.prototype, "metadata")
      .mockResolvedValueOnce({} as Awaited<ReturnType<typeof sharp.prototype.metadata>>);

    await expect(
      handleGenerateImageVariants("pages/abc/no-width.jpg"),
    ).resolves.toBeUndefined();
    expect(putMediaObjectMock).not.toHaveBeenCalled();

    metadataSpy.mockRestore();
  });

  // The per-image plan is up to 16 writes (7 lossy widths × webp+avif + 2
  // near-lossless); firing them all at once saturated the R2 socket pool and
  // produced the "@smithy/node-http-handler … did not establish a connection"
  // TimeoutError under a bulk backfill. Uploads are now batched to IO_BATCH_SIZE
  // (6) so the concurrent PutObject fan-out is bounded (and r2-media adds a
  // process-wide gate beneath that for cross-poller aggregate demand). Pass
  // `nearLossless: true` here to exercise the largest possible plan (16 writes)
  // — that's what this test is bounding concurrency against.
  it("bounds the concurrent upload fan-out (never more than 6 in flight)", async () => {
    const body = await makeImage(4000, 2600); // full ladder → 16 writes
    getMediaObjectMock.mockResolvedValue({ body, contentType: "image/jpeg" });

    let inFlight = 0;
    let maxInFlight = 0;
    putMediaObjectMock.mockImplementation(async () => {
      inFlight += 1;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight -= 1;
    });

    await handleGenerateImageVariants("pages/abc/hero.jpg", { nearLossless: true });

    // All 16 rungs were uploaded, but never more than a batch's worth at once.
    expect(putMediaObjectMock.mock.calls.length).toBe(16);
    expect(maxInFlight).toBeLessThanOrEqual(6);
  }, 30000);

  it("propagates a mid-batch upload rejection so pg-boss retries the job", async () => {
    const body = await makeImage(1200, 800);
    getMediaObjectMock.mockResolvedValue({ body, contentType: "image/jpeg" });
    putMediaObjectMock.mockImplementation((key: string) =>
      key.endsWith("__w900.v2.avif")
        ? Promise.reject(new Error("R2 write failed"))
        : Promise.resolve(undefined),
    );

    await expect(
      handleGenerateImageVariants("pages/abc/DSC05094.jpg"),
    ).rejects.toThrow("R2 write failed");
  });

  it("skips (does NOT retry) when the source object is missing (NoSuchKey)", async () => {
    const err = Object.assign(new Error("The specified key does not exist."), {
      name: "NoSuchKey",
      $metadata: { httpStatusCode: 404 },
    });
    getMediaObjectMock.mockRejectedValue(err);
    // Deleted / re-homed source → permanent → resolve without throwing, write nothing.
    await expect(
      handleGenerateImageVariants("pages/old/gone.jpg"),
    ).resolves.toBeUndefined();
    expect(putMediaObjectMock).not.toHaveBeenCalled();
  });

  // H1 (worker OOM DoS): the presigned PUT binds no ContentLength, so the 10 MB
  // client cap is not server-enforced — an editor can upload a multi-GB object to
  // their own page prefix and trigger this job. HEAD the key first; an oversized
  // object is a PERMANENT skip (no throw → pg-boss won't retry a poison job 3×),
  // and the buffering getMediaObject + sharp decode are NEVER reached.
  it("permanently skips (no throw, never downloads) an object over the size limit", async () => {
    headMediaObjectMock.mockResolvedValue({
      contentLength: 2 * 1024 * 1024 * 1024, // 2 GB
      contentType: "image/jpeg",
    });

    await expect(
      handleGenerateImageVariants("pages/attacker/huge.jpg"),
    ).resolves.toBeUndefined();

    expect(headMediaObjectMock).toHaveBeenCalledWith("pages/attacker/huge.jpg");
    expect(getMediaObjectMock).not.toHaveBeenCalled();
    expect(putMediaObjectMock).not.toHaveBeenCalled();
  });

  it("passes maxBytes to getMediaObject as belt-and-suspenders", async () => {
    const body = await makeImage(600, 400);
    getMediaObjectMock.mockResolvedValue({ body, contentType: "image/jpeg" });

    await handleGenerateImageVariants("pages/abc/pic.jpg");

    expect(getMediaObjectMock).toHaveBeenCalledWith(
      "pages/abc/pic.jpg",
      expect.any(Number),
    );
  });

  it("permanently skips when getMediaObject rejects with MediaObjectTooLargeError (HEAD reported no size)", async () => {
    headMediaObjectMock.mockResolvedValue({ contentLength: undefined });
    getMediaObjectMock.mockRejectedValue(
      new MediaObjectTooLargeErrorMock("pages/attacker/huge.jpg", 2 ** 31, 25 * 1024 * 1024),
    );

    await expect(
      handleGenerateImageVariants("pages/attacker/huge.jpg"),
    ).resolves.toBeUndefined();
    expect(putMediaObjectMock).not.toHaveBeenCalled();
  });

  it("permanently skips (no retry) when HEAD reports the object is missing (404)", async () => {
    headMediaObjectMock.mockRejectedValue(Object.assign(new Error("not found"), { name: "NoSuchKey" }));

    await expect(
      handleGenerateImageVariants("pages/abc/pic.jpg"),
    ).resolves.toBeUndefined();
    expect(getMediaObjectMock).not.toHaveBeenCalled();
    expect(putMediaObjectMock).not.toHaveBeenCalled();
  });

  it("rethrows a TRANSIENT HEAD failure so pg-boss retries (does not permanently skip)", async () => {
    headMediaObjectMock.mockRejectedValue(new Error("R2 HEAD failed"));

    await expect(
      handleGenerateImageVariants("pages/abc/pic.jpg"),
    ).rejects.toThrow("R2 HEAD failed");
    expect(getMediaObjectMock).not.toHaveBeenCalled();
    expect(putMediaObjectMock).not.toHaveBeenCalled();
  });
});
