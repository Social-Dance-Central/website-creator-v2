// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const { envMock } = vi.hoisted(() => ({
  envMock: {
    R2_ENDPOINT: "https://r2",
    R2_ACCESS_KEY: "a",
    R2_SECRET_KEY: "b",
    R2_MEDIA_BUCKET: "sdc-media",
  } as Record<string, string | undefined>,
}));

vi.mock("../../config/env.js", () => ({ env: envMock }));

const { sendMock, putObjectCommandMock } = vi.hoisted(() => ({
  sendMock: vi.fn(),
  putObjectCommandMock: vi.fn(),
}));

vi.mock("@aws-sdk/client-s3", () => ({
  S3Client: vi.fn(function S3Client() {
    return { send: sendMock };
  }),
  PutObjectCommand: vi.fn(function PutObjectCommand(input: unknown) {
    putObjectCommandMock(input);
    return { input };
  }),
}));

import { createZipFromFiles } from "../zip-generator.js";
import type { InMemoryFile, DiskFile } from "../../../shared/types.js";

let tmpDir: string;
let mediaPath: string;

beforeEach(() => {
  vi.clearAllMocks();
  sendMock.mockResolvedValue(undefined);
  envMock.R2_MEDIA_BUCKET = "sdc-media";
  tmpDir = mkdtempSync(join(tmpdir(), "zip-gen-"));
  mediaPath = join(tmpDir, "a.png");
  writeFileSync(mediaPath, Buffer.from("abc"));
});

afterEach(() => {
  rmSync(tmpDir, { recursive: true, force: true });
  envMock.R2_MEDIA_BUCKET = "sdc-media";
});

describe("createZipFromFiles", () => {
  it("zips files + media and uploads with the default bucket", async () => {
    const files: InMemoryFile[] = [
      { path: "index.html", content: "<h1>hi</h1>", encoding: "utf8" },
      { path: "img.b64", content: Buffer.from("abc").toString("base64"), encoding: "base64" },
    ];
    const mediaFiles: DiskFile[] = [
      { path: "public/media/a.png", diskPath: mediaPath, encoding: "binary", size: 3 },
    ];

    const key = await createZipFromFiles("job-1", files, mediaFiles);

    expect(key).toBe("exports/job-1/site.zip");
    expect(sendMock).toHaveBeenCalledOnce();
    expect(putObjectCommandMock).toHaveBeenCalledOnce();
    const input = putObjectCommandMock.mock.calls[0]![0] as Record<string, unknown>;
    expect(input.Key).toBe("exports/job-1/site.zip");
    expect(input.Bucket).toBe("sdc-media");
  });

  it("uses the R2_MEDIA_BUCKET override for the bucket", async () => {
    envMock.R2_MEDIA_BUCKET = "custom";
    const files: InMemoryFile[] = [
      { path: "index.html", content: "<h1>hi</h1>", encoding: "utf8" },
    ];

    const key = await createZipFromFiles("job-1", files, []);

    expect(key).toBe("exports/job-1/site.zip");
    const input = putObjectCommandMock.mock.calls[0]![0] as Record<string, unknown>;
    expect(input.Key).toBe("exports/job-1/site.zip");
    expect(input.Bucket).toBe("custom");
  });

  it("returns null and skips upload when inputs exceed the size cap", async () => {
    const files: InMemoryFile[] = [
      { path: "big.txt", content: "x".repeat(200 * 1024 * 1024 + 1), encoding: "utf8" },
    ];

    const key = await createZipFromFiles("job-1", files, []);

    expect(key).toBeNull();
    expect(sendMock).not.toHaveBeenCalled();
  });
});
