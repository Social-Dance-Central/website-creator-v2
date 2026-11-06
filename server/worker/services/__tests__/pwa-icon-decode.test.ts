// @vitest-environment node
/**
 * SEC-PUB-7: the PWA icon builder decodes the owner's image ONCE (into a bounded working
 * copy every icon is cut from) and refuses an image above PWA_ICON_MAX_INPUT_PIXELS before
 * decoding it. sharp is wrapped (pass-through) to count how often the original bytes reach it.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { crc32, deflateSync } from "node:zlib";

const sharpCalls = vi.hoisted(() => ({ inputs: [] as Array<{ input: unknown; options: unknown }> }));

vi.mock("sharp", async (importOriginal) => {
  const real = (await importOriginal<{ default: (...args: unknown[]) => unknown }>()).default;
  const wrapped = (...args: unknown[]) => {
    sharpCalls.inputs.push({ input: args[0], options: args[1] });
    return real(...args);
  };
  return { default: Object.assign(wrapped, real) };
});

const { default: sharp } = await import("sharp");
const { PWA_ICON_MAX_INPUT_PIXELS, buildPwaFiles, iconMasterSize } = await import("../pwa-assets.js");

const ctx = { projectRoot: process.cwd(), exportDir: "/tmp/does-not-matter", mediaFiles: [] };

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/** A tiny PNG whose header claims width × height (a decompression bomb's shape): only one row of data. */
function pngClaiming(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(Buffer.alloc(1 + width * 4))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("PWA icon decoding (SEC-PUB-7)", () => {
  beforeEach(() => {
    sharpCalls.inputs.length = 0;
  });

  it("decodes the owner's image once, with a pixel limit, and still emits every icon", async () => {
    const original = await sharp({ create: { width: 1600, height: 1200, channels: 4, background: "#ff6a29" } }).png().toBuffer();
    sharpCalls.inputs.length = 0;
    const result = await buildPwaFiles({
      ...ctx,
      pageData: { app_mode: true, title: "BB26", app_icon: `data:image/png;base64,${original.toString("base64")}` },
    });
    const calls = [...sharpCalls.inputs];
    expect(result.error).toBeUndefined();
    expect(result.files.filter((f) => f.path.endsWith(".png"))).toHaveLength(5);
    const decodesOfOriginal = calls.filter((c) => Buffer.isBuffer(c.input) && c.input.equals(original));
    expect(decodesOfOriginal).toHaveLength(1);
    expect(decodesOfOriginal[0]?.options).toEqual({ limitInputPixels: PWA_ICON_MAX_INPUT_PIXELS });
    // Every other pipeline reads the bounded working copy (short side 1024, long side ≤ 4096).
    for (const call of calls) {
      if (!Buffer.isBuffer(call.input) || call.input.equals(original)) continue;
      const meta = await sharp(call.input).metadata();
      expect(Math.min(meta.width ?? 0, meta.height ?? 0)).toBeLessThanOrEqual(1024);
      expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBeLessThanOrEqual(4096);
    }
  });

  it("never upscales the square icons of a wide logo: the working copy keeps a 512+ px short side (SEC-PUB-6)", async () => {
    const wide = await sharp({ create: { width: 4000, height: 1000, channels: 4, background: "#ff6a29" } }).png().toBuffer();
    sharpCalls.inputs.length = 0;
    const result = await buildPwaFiles({
      ...ctx,
      pageData: { app_mode: true, title: "BB26", app_icon: `data:image/png;base64,${wide.toString("base64")}` },
    });
    expect(result.error).toBeUndefined();
    // The first buffer handed to sharp is the original (decoded once); every later one is the
    // working copy the icons are cut from. Unchanged size here: its short side is already 1000.
    const [decode, ...copies] = sharpCalls.inputs.filter((c) => Buffer.isBuffer(c.input));
    expect((decode?.input as Buffer).equals(wide)).toBe(true);
    expect(copies.length).toBeGreaterThan(0);
    for (const call of copies) {
      const meta = await sharp(call.input as Buffer).metadata();
      expect([meta.width, meta.height]).toEqual([4000, 1000]);
    }
  });

  it("sizes the working copy by its short side and caps the long side", () => {
    expect(iconMasterSize(1600, 1200)).toEqual({ width: 1365, height: 1024 });
    expect(iconMasterSize(4000, 1000)).toEqual({ width: 4000, height: 1000 });
    expect(iconMasterSize(8000, 2000)).toEqual({ width: 4096, height: 1024 });
    expect(iconMasterSize(1000, 8000)).toEqual({ width: 512, height: 4096 });
    expect(iconMasterSize(64, 32)).toEqual({ width: 64, height: 32 });
    expect(iconMasterSize(20_000, 500)).toEqual({ width: 4096, height: 102 });
  });

  it("refuses an image above the pixel limit and ships the app without icons", async () => {
    const bomb = pngClaiming(10_000, 10_000); // 100 MP: under sharp's default, over ours
    expect(10_000 * 10_000).toBeGreaterThan(PWA_ICON_MAX_INPUT_PIXELS);
    const result = await buildPwaFiles({
      ...ctx,
      pageData: { app_mode: true, title: "BB26", app_icon: `data:image/png;base64,${bomb.toString("base64")}` },
    });
    expect(result.error).toMatch(/App icon could not be used: .*pixel limit/i);
    expect(result.files.map((f) => f.path)).toEqual(["public/manifest.webmanifest", "public/sw.js", "public/version.json"]);
  });

  it("keeps a small icon sharp: the working copy is never enlarged", async () => {
    const small = await sharp({ create: { width: 64, height: 32, channels: 4, background: "#00ff00" } }).png().toBuffer();
    const result = await buildPwaFiles({
      ...ctx,
      pageData: { app_mode: true, title: "BB26", app_icon: `data:image/png;base64,${small.toString("base64")}` },
    });
    const icon = result.files.find((f) => f.path.endsWith("icon-192.png"));
    const meta = await sharp(Buffer.from(icon?.content ?? "", "base64")).metadata();
    expect([meta.width, meta.height]).toEqual([192, 192]);
  });
});
