// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Hoisted mocks ─────────────────────────────────────────────────────────────

// execFile is used via promisify inside transcode-video.ts
const { execFileMock } = vi.hoisted(() => ({
  execFileMock: vi.fn(),
}));

vi.mock("node:child_process", () => ({
  execFile: execFileMock,
}));

// fs: mkdtempSync, writeFileSync, readFileSync, rmSync
const { mkdtempSyncMock, writeFileSyncMock, readFileSyncMock, rmSyncMock } =
  vi.hoisted(() => ({
    mkdtempSyncMock: vi.fn(() => "/tmp/transcode-abc"),
    writeFileSyncMock: vi.fn(),
    readFileSyncMock: vi.fn(() => Buffer.from("mp4-bytes")),
    rmSyncMock: vi.fn(),
  }));

vi.mock("node:fs", () => ({
  mkdtempSync: mkdtempSyncMock,
  writeFileSync: writeFileSyncMock,
  readFileSync: readFileSyncMock,
  rmSync: rmSyncMock,
}));

// r2-media: mock at the path relative to THIS test file
// (../../../shared/r2-media.js  →  server/shared/r2-media.js)
const {
  getMediaObjectMock,
  putMediaObjectMock,
  mediaPublicUrlForKeyMock,
  purgeMediaCdnCacheMock,
} = vi.hoisted(() => ({
  getMediaObjectMock: vi.fn(),
  putMediaObjectMock: vi.fn(),
  mediaPublicUrlForKeyMock: vi.fn((key: string) => `https://cdn.test/${key}`),
  purgeMediaCdnCacheMock: vi.fn(),
}));

vi.mock("../../../shared/r2-media.js", () => ({
  getMediaObject: getMediaObjectMock,
  putMediaObject: putMediaObjectMock,
  mediaPublicUrlForKey: mediaPublicUrlForKeyMock,
  purgeMediaCdnCache: purgeMediaCdnCacheMock,
}));

// node:module — createRequire: intercept so the module-level require() calls
// for ffmpeg-static / ffprobe-static resolve to stub paths instead of the
// real binaries (which may not exist in CI).
vi.mock("node:module", () => ({
  createRequire: () => (id: string) => {
    if (id === "ffmpeg-static") return "/usr/bin/ffmpeg";
    if (id === "ffprobe-static") return { path: "/usr/bin/ffprobe" };
    throw new Error(`Unexpected require: ${id}`);
  },
}));

// ── Import after all mocks ────────────────────────────────────────────────────

import { handleTranscodeVideo } from "../transcode-video.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Wire execFileMock so that:
 *  - ffprobe calls yield ffprobeStdout
 *  - ffmpeg calls either succeed (ffmpegErr=null) or fail with ffmpegErr
 *
 * promisify(execFile) passes the callback as the last argument after the
 * optional options object, so we need to find it by type.
 */
function stubExecFile(ffprobeStdout: string, ffmpegErr: Error | null = null) {
  execFileMock.mockImplementation((...args: unknown[]) => {
    const bin = args[0] as string;
    // The callback is always the last argument (promisify convention)
    const callback = args[args.length - 1] as (
      err: Error | null,
      result: { stdout: string; stderr: string },
    ) => void;

    if (bin === "/usr/bin/ffprobe") {
      callback(null, { stdout: ffprobeStdout, stderr: "" });
    } else {
      // ffmpeg
      callback(ffmpegErr, { stdout: "", stderr: "" });
    }
  });
}

function makeProbeJson(codec: string, pixFmt: string): string {
  return JSON.stringify({ streams: [{ codec_name: codec, pix_fmt: pixFmt }] });
}

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  getMediaObjectMock.mockResolvedValue({ body: Buffer.from("input-bytes") });
  putMediaObjectMock.mockResolvedValue(undefined);
  purgeMediaCdnCacheMock.mockResolvedValue(undefined);
});

describe("handleTranscodeVideo: already web-safe (h264 + yuv420p)", () => {
  it("runs ffmpeg with stream-copy args and overwrites the R2 object", async () => {
    stubExecFile(makeProbeJson("h264", "yuv420p"));

    await handleTranscodeVideo("pages/pg-1/vid.mp4");

    // ffmpeg was called with -c copy (stream-copy remux)
    const ffmpegCall = execFileMock.mock.calls.find(
      (c: unknown[]) => (c[0] as string) === "/usr/bin/ffmpeg",
    );
    expect(ffmpegCall).toBeDefined();
    const args = ffmpegCall![1] as string[];
    expect(args).toContain("-c");
    expect(args).toContain("copy");
    expect(args).toContain("+faststart");
    // must NOT use libx264 for the cheap remux path
    expect(args).not.toContain("libx264");

    expect(putMediaObjectMock).toHaveBeenCalledOnce();
    expect(purgeMediaCdnCacheMock).toHaveBeenCalledOnce();
  });
});

describe("handleTranscodeVideo: needs re-encode (HEVC or non-420p)", () => {
  it("runs ffmpeg with libx264 re-encode args for hevc input", async () => {
    stubExecFile(makeProbeJson("hevc", "yuv420p10le"));

    await handleTranscodeVideo("pages/pg-1/hevc.mp4");

    const ffmpegCall = execFileMock.mock.calls.find(
      (c: unknown[]) => (c[0] as string) === "/usr/bin/ffmpeg",
    );
    const args = ffmpegCall![1] as string[];
    expect(args).toContain("libx264");
    expect(args).toContain("yuv420p");
    expect(args).toContain("+faststart");
    expect(args).not.toContain("copy");
  });

  it("runs full re-encode when codec is h264 but pixel format is not yuv420p", async () => {
    stubExecFile(makeProbeJson("h264", "yuv444p"));

    await handleTranscodeVideo("pages/pg-1/444p.mp4");

    const ffmpegCall = execFileMock.mock.calls.find(
      (c: unknown[]) => (c[0] as string) === "/usr/bin/ffmpeg",
    );
    const args = ffmpegCall![1] as string[];
    expect(args).toContain("libx264");
  });
});

describe("handleTranscodeVideo: malformed probe output", () => {
  it("still runs ffmpeg when ffprobe returns invalid JSON (treats as unknown codec)", async () => {
    stubExecFile("not json at all");

    await handleTranscodeVideo("pages/pg-1/unknown.mp4");

    // Should not throw — falls back to full re-encode path
    expect(putMediaObjectMock).toHaveBeenCalledOnce();
  });

  it("handles empty streams array from ffprobe without throwing", async () => {
    stubExecFile(JSON.stringify({ streams: [] }));

    await handleTranscodeVideo("pages/pg-1/empty.mp4");

    expect(putMediaObjectMock).toHaveBeenCalledOnce();
  });
});

describe("handleTranscodeVideo: R2 download failure", () => {
  it("throws when getMediaObject rejects, and still cleans up the temp dir", async () => {
    getMediaObjectMock.mockRejectedValue(new Error("R2 not found"));

    await expect(handleTranscodeVideo("pages/pg-1/missing.mp4")).rejects.toThrow(
      "R2 not found",
    );

    expect(rmSyncMock).toHaveBeenCalledOnce();
  });
});

describe("handleTranscodeVideo: ffmpeg failure", () => {
  it("throws when ffmpeg exits non-zero and still cleans up the temp dir", async () => {
    stubExecFile(makeProbeJson("hevc", "yuv420p10le"), new Error("ffmpeg error code 1"));

    await expect(handleTranscodeVideo("pages/pg-1/bad.mp4")).rejects.toThrow(
      "ffmpeg error",
    );

    expect(rmSyncMock).toHaveBeenCalledOnce();
    // putMediaObject must NOT have been called on failure
    expect(putMediaObjectMock).not.toHaveBeenCalled();
  });
});

describe("handleTranscodeVideo: CDN purge receives correct URL", () => {
  it("passes the mediaPublicUrlForKey result to purgeMediaCdnCache", async () => {
    stubExecFile(makeProbeJson("h264", "yuv420p"));

    await handleTranscodeVideo("pages/pg-1/vid.mp4");

    expect(mediaPublicUrlForKeyMock).toHaveBeenCalledWith("pages/pg-1/vid.mp4");
    expect(purgeMediaCdnCacheMock).toHaveBeenCalledWith([
      "https://cdn.test/pages/pg-1/vid.mp4",
    ]);
  });
});

describe("handleTranscodeVideo: temp dir cleanup", () => {
  it("always removes the temp dir even on success", async () => {
    stubExecFile(makeProbeJson("h264", "yuv420p"));

    await handleTranscodeVideo("pages/pg-1/ok.mp4");

    expect(rmSyncMock).toHaveBeenCalledWith("/tmp/transcode-abc", {
      recursive: true,
      force: true,
    });
  });
});
