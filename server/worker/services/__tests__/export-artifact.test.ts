// @vitest-environment node
/**
 * loadExportArtifact: the guard rails on the publish hand-off (identity binding, manifest and
 * object size caps, unsafe paths) plus both read paths — the local sink (real temp directory)
 * and R2 (a fake S3 client that records the keys it is asked for).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { send } = vi.hoisted(() => ({ send: vi.fn() }));
vi.mock("../../config/env.js", () => ({
  env: { R2_ENDPOINT: "https://r2.test", R2_ACCESS_KEY: "k", R2_SECRET_KEY: "s", R2_EXPORTS_BUCKET: "exports-bucket" },
}));
vi.mock("../../../shared/r2-client.js", () => ({ getR2Client: () => ({ send }) }));

import { loadExportArtifact, safePath } from "../export-artifact.js";

const JOB = "job_123-abc";
const KEY = `exports/${JOB}/manifest.json`;
const dirs: string[] = [];

/** A fake S3 GetObject response: body streamed in the given chunks. */
function body(chunks: Buffer[], contentLength?: number) {
  return { Body: Readable.from(chunks), ContentLength: contentLength };
}

type Stored = string | Buffer | { chunks: Buffer[]; length?: number };

/** Back the fake bucket with a key -> payload map; unknown keys come back without a body. */
function bucket(objects: Record<string, Stored>) {
  send.mockImplementation((command: { input: { Bucket: string; Key: string } }) => {
    expect(command.input.Bucket).toBe("exports-bucket");
    const found = objects[command.input.Key];
    if (found === undefined) return Promise.resolve({});
    if (typeof found === "string") return Promise.resolve(body([Buffer.from(found)]));
    if (Buffer.isBuffer(found)) return Promise.resolve(body([found]));
    return Promise.resolve(body(found.chunks, found.length));
  });
}

beforeEach(() => {
  send.mockReset();
  vi.stubEnv("EXPORT_LOCAL_DIR", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("safePath", () => {
  it.each(["index.html", "assets/app.js", "a/b/c.txt"])("accepts %s", (p) => {
    expect(safePath(p)).toBe(true);
  });
  it.each(["/etc/passwd", "../x", "a/../b", "a/./b", "a//b", "a\\b", "a\u0000b", "", "a/"])("rejects %j", (p) => {
    expect(safePath(p)).toBe(false);
  });
});

describe("loadExportArtifact: identity", () => {
  it("rejects a malformed job id before touching storage", async () => {
    await expect(loadExportArtifact("bad/../id", "exports/bad/../id/manifest.json")).rejects.toThrow("Invalid artifact identity");
    expect(send).not.toHaveBeenCalled();
  });
  it("rejects a key that belongs to another export", async () => {
    await expect(loadExportArtifact(JOB, "exports/other/manifest.json")).rejects.toThrow("belongs to another export");
    expect(send).not.toHaveBeenCalled();
  });
});

describe("loadExportArtifact: R2", () => {
  it("reads the manifest then every body, decoding by declared encoding and keeping order", async () => {
    bucket({
      [KEY]: JSON.stringify([
        { path: "index.html", encoding: "utf-8" },
        { path: "img/logo.png", encoding: "base64" },
      ]),
      [`exports/${JOB}/index.html`]: "<h1>hi</h1>",
      [`exports/${JOB}/img/logo.png`]: { chunks: [Buffer.from([1, 2]), Buffer.from([3])] },
    });
    const files = await loadExportArtifact(JOB, KEY);
    expect(files).toEqual([
      { path: "index.html", encoding: "utf-8", content: "<h1>hi</h1>" },
      { path: "img/logo.png", encoding: "base64", content: Buffer.from([1, 2, 3]).toString("base64") },
    ]);
  });

  it("fetches every entry across several batches and preserves manifest order", async () => {
    const entries = Array.from({ length: 23 }, (_, i) => ({ path: `f${i.toString()}.txt`, encoding: "utf-8" as const }));
    const objects: Record<string, Stored> = { [KEY]: JSON.stringify(entries) };
    for (const e of entries) objects[`exports/${JOB}/${e.path}`] = e.path;
    bucket(objects);
    const files = await loadExportArtifact(JOB, KEY);
    expect(files.map((f) => f.path)).toEqual(entries.map((e) => e.path));
    expect(files.every((f) => f.content === f.path)).toBe(true);
    expect(send).toHaveBeenCalledTimes(24);
  });

  it("returns an empty list for an empty manifest", async () => {
    bucket({ [KEY]: "[]" });
    expect(await loadExportArtifact(JOB, KEY)).toEqual([]);
  });

  it("fails when the manifest object is missing", async () => {
    bucket({});
    await expect(loadExportArtifact(JOB, KEY)).rejects.toThrow("missing or too large");
  });

  it("fails when the declared content length exceeds the cap", async () => {
    bucket({ [KEY]: { chunks: [Buffer.from("[]")], length: 2 * 1024 * 1024 + 1 } });
    await expect(loadExportArtifact(JOB, KEY)).rejects.toThrow("missing or too large");
  });

  it("limits actual streamed bytes even when the header understates them", async () => {
    const big = Buffer.alloc(1024 * 1024, "a");
    bucket({ [KEY]: { chunks: [big, big, Buffer.from("x")], length: 10 } });
    await expect(loadExportArtifact(JOB, KEY)).rejects.toThrow("exceeds byte limit");
  });

  it("rejects a manifest that is not valid JSON or fails the schema", async () => {
    bucket({ [KEY]: "not json" });
    await expect(loadExportArtifact(JOB, KEY)).rejects.toThrow();
    bucket({ [KEY]: JSON.stringify([{ path: "a.txt", encoding: "latin1" }]) });
    await expect(loadExportArtifact(JOB, KEY)).rejects.toThrow();
    bucket({ [KEY]: JSON.stringify([{ path: "", encoding: "utf-8" }]) });
    await expect(loadExportArtifact(JOB, KEY)).rejects.toThrow();
  });

  it("refuses an unsafe entry path without reading any body", async () => {
    bucket({ [KEY]: JSON.stringify([{ path: "../escape.txt", encoding: "utf-8" }]) });
    await expect(loadExportArtifact(JOB, KEY)).rejects.toThrow("Unsafe artifact path");
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("fails when a listed body is missing", async () => {
    bucket({ [KEY]: JSON.stringify([{ path: "gone.txt", encoding: "utf-8" }]) });
    await expect(loadExportArtifact(JOB, KEY)).rejects.toThrow("missing or too large");
  });
});

describe("loadExportArtifact: local sink", () => {
  function sink(manifest: unknown, files: Record<string, string | Buffer> = {}): void {
    const root = mkdtempSync(join(tmpdir(), "export-artifact-"));
    dirs.push(root);
    mkdirSync(join(root, JOB), { recursive: true });
    writeFileSync(join(root, JOB, "manifest.json"), typeof manifest === "string" ? manifest : JSON.stringify(manifest));
    for (const [name, content] of Object.entries(files)) {
      const file = join(root, JOB, "site", name);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, content);
    }
    vi.stubEnv("EXPORT_LOCAL_DIR", root);
  }

  it("reads manifest and bodies from disk and never calls R2", async () => {
    sink(
      [{ path: "index.html", encoding: "utf-8" }, { path: "a/b.bin", encoding: "base64" }],
      { "index.html": "<p>local</p>", "a/b.bin": Buffer.from([9, 8, 7]) },
    );
    const files = await loadExportArtifact(JOB, KEY);
    expect(files).toEqual([
      { path: "index.html", encoding: "utf-8", content: "<p>local</p>" },
      { path: "a/b.bin", encoding: "base64", content: Buffer.from([9, 8, 7]).toString("base64") },
    ]);
    expect(send).not.toHaveBeenCalled();
  });

  it("rejects an oversized manifest", async () => {
    sink(JSON.stringify([{ path: "x", encoding: "utf-8" }]) + " ".repeat(2 * 1024 * 1024));
    await expect(loadExportArtifact(JOB, KEY)).rejects.toThrow("manifest too large");
  });

  it("rejects an unsafe path and a missing body file", async () => {
    sink([{ path: "a/../../x", encoding: "utf-8" }]);
    await expect(loadExportArtifact(JOB, KEY)).rejects.toThrow("Unsafe artifact path");
    sink([{ path: "missing.txt", encoding: "utf-8" }]);
    await expect(loadExportArtifact(JOB, KEY)).rejects.toThrow(/ENOENT/);
  });
});
