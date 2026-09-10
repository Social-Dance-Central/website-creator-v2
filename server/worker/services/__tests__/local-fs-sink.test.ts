// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  getLocalSinkDir,
  isLocalSinkEnabled,
  writeGeneratedFilesToLocalDir,
  writeExportFilesToLocalDir,
} from "../local-fs-sink.js";

describe("local-fs-sink", () => {
  let tmp: string;
  const prevEnv = process.env.EXPORT_LOCAL_DIR;

  beforeEach(() => {
    tmp = mkdtempSync(join(tmpdir(), "sink-test-"));
  });
  afterEach(() => {
    rmSync(tmp, { recursive: true, force: true });
    if (prevEnv === undefined) delete process.env.EXPORT_LOCAL_DIR;
    else process.env.EXPORT_LOCAL_DIR = prevEnv;
  });

  describe("gating via EXPORT_LOCAL_DIR", () => {
    it("is disabled when the env var is unset or blank", () => {
      delete process.env.EXPORT_LOCAL_DIR;
      expect(getLocalSinkDir()).toBeNull();
      expect(isLocalSinkEnabled()).toBe(false);
      process.env.EXPORT_LOCAL_DIR = "   ";
      expect(getLocalSinkDir()).toBeNull();
    });

    it("resolves to an absolute path when set", () => {
      process.env.EXPORT_LOCAL_DIR = "./local-exports";
      expect(getLocalSinkDir()).toMatch(/local-exports$/);
      expect(getLocalSinkDir()?.startsWith("/")).toBe(true);
      expect(isLocalSinkEnabled()).toBe(true);
    });
  });

  it("writes in-memory text + base64 files and copies disk media", () => {
    const media = join(tmp, "src.png");
    writeFileSync(media, Buffer.from("PNGDATA"));

    const count = writeGeneratedFilesToLocalDir(
      join(tmp, "site"),
      [
        { path: "index.html", content: "<h1>hi</h1>", encoding: "utf8" },
        { path: "public/robots.txt", content: Buffer.from("User-agent: *").toString("base64"), encoding: "base64" },
      ],
      [{ path: "media/logo.png", diskPath: media, encoding: "binary", size: 7 }],
    );

    expect(count).toBe(3);
    expect(readFileSync(join(tmp, "site/index.html"), "utf8")).toBe("<h1>hi</h1>");
    expect(readFileSync(join(tmp, "site/public/robots.txt"), "utf8")).toBe("User-agent: *");
    expect(readFileSync(join(tmp, "site/media/logo.png"), "utf8")).toBe("PNGDATA");
  });

  it("writes ExportFile[] (github mock), honoring the utf-8/base64 encodings", () => {
    const count = writeExportFilesToLocalDir(join(tmp, "repo"), [
      { path: "index.html", content: "<main/>", encoding: "utf-8" },
      { path: "favicon.ico", content: Buffer.from("ICO").toString("base64"), encoding: "base64" },
    ]);
    expect(count).toBe(2);
    expect(readFileSync(join(tmp, "repo/index.html"), "utf8")).toBe("<main/>");
    expect(readFileSync(join(tmp, "repo/favicon.ico"), "utf8")).toBe("ICO");
  });

  it("refuses to write outside the sink dir (path traversal guard)", () => {
    expect(() =>
      writeGeneratedFilesToLocalDir(join(tmp, "site"), [
        { path: "../escape.txt", content: "nope", encoding: "utf8" },
      ]),
    ).toThrow(/outside sink dir/);
    expect(existsSync(join(tmp, "escape.txt"))).toBe(false);
  });
});
