/**
 * @file server/worker/jobs/transcode-video.ts
 * @description Re-encode an uploaded hero/background video to a web-safe form.
 *
 * iPhones record in HEVC (H.265) "High Efficiency" by default, often with the
 * `moov` atom at the end of the file. Such clips play in Safari but fail on
 * Chrome/Android (no HEVC decode) and stall on muted-autoplay (no faststart).
 * This job downloads the just-uploaded object from R2, transcodes it to
 * H.264 / yuv420p / AAC with `+faststart`, overwrites the SAME key in place
 * (keeping the persisted public URL valid), then purges the CDN cache.
 *
 * Files that are already H.264 + yuv420p get a cheap stream-copy remux that only
 * relocates the `moov` atom to the front (no quality loss, near-instant).
 */

import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import * as Sentry from "@sentry/node";
import { getLogger } from "../../shared/logger.js";
import {
  getMediaObject,
  putMediaObject,
  mediaPublicUrlForKey,
  purgeMediaCdnCache,
} from "../../shared/r2-media.js";

// ffmpeg-static / ffprobe-static are CommonJS and ship awkward/absent ESM type
// shapes; load them via require to get the raw values (a path string and a
// `{ path }` object) without fighting the default-export typings.
const require = createRequire(import.meta.url);
const ffmpegPath = require("ffmpeg-static") as string | null;
const ffprobePath = (require("ffprobe-static") as { path: string }).path;

const execFileAsync = promisify(execFile);

interface ProbeResult {
  codec?: string;
  pixFmt?: string;
}

/** Inspect the first video stream's codec + pixel format. */
async function probeVideo(inputPath: string): Promise<ProbeResult> {
  const { stdout } = await execFileAsync(ffprobePath, [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=codec_name,pix_fmt",
    "-of",
    "json",
    inputPath,
  ], { timeout: 30_000, killSignal: "SIGKILL" });
  try {
    const parsed = JSON.parse(stdout) as {
      streams?: { codec_name?: string; pix_fmt?: string }[];
    };
    const stream = parsed.streams?.[0];
    return { codec: stream?.codec_name, pixFmt: stream?.pix_fmt };
  } catch {
    return {};
  }
}

/**
 * Transcode (or remux) `key`'s object in place to web-safe H.264 + faststart.
 * Throws on failure so pg-boss can record/retry the job.
 */
export async function handleTranscodeVideo(key: string): Promise<void> {
  if (!ffmpegPath) {
    throw new Error("ffmpeg binary not available (ffmpeg-static returned null)");
  }

  const workDir = mkdtempSync(join(tmpdir(), "transcode-"));
  const inputPath = join(workDir, "input");
  const outputPath = join(workDir, "output.mp4");

  try {
    getLogger().info({ key }, "downloading video");
    // DEFERRED (audit LOW): getMediaObject/putMediaObject (server/shared/r2-media.ts)
    // buffer the whole object in memory, and this Buffer is written whole to disk here
    // (and read back whole at the putMediaObject call below) rather than streamed. A
    // streaming swap isn't clean from this file alone: it needs shared r2-media.ts
    // (Buffer-typed API, not owned by this change) to expose a stream-based
    // get/put, AND execFileAsync's buffered spawn to become a stdin/stdout-piped
    // ffmpeg process. Left as-is rather than risk transcode correctness for a LOW.
    const { body } = await getMediaObject(key);
    writeFileSync(inputPath, body);

    const { codec, pixFmt } = await probeVideo(inputPath);
    const alreadyWebSafe = codec === "h264" && pixFmt === "yuv420p";
    getLogger().info(
      {
        key,
        codec: codec ?? "?",
        pixFmt: pixFmt ?? "?",
        mode: alreadyWebSafe ? "remux (faststart only)" : "full re-encode",
      },
      "probed video",
    );

    const args = alreadyWebSafe
      ? // Cheap path: keep streams, only move moov to the front.
        ["-i", inputPath, "-c", "copy", "-movflags", "+faststart", "-y", outputPath]
      : // Re-encode to broadly-decodable H.264 8-bit 4:2:0 + AAC, faststart.
        [
          "-i",
          inputPath,
          "-c:v",
          "libx264",
          "-profile:v",
          "high",
          "-pix_fmt",
          "yuv420p",
          "-vf",
          // Cap at 1920 wide and force BOTH dimensions even (libx264 + yuv420p
          // rejects odd sizes; `min(1920,iw)` alone passes odd widths through).
          "scale='trunc(min(1920,iw)/2)*2':-2",
          "-c:a",
          "aac",
          "-b:a",
          "128k",
          "-preset",
          "veryfast",
          "-crf",
          "23",
          "-movflags",
          "+faststart",
          "-y",
          outputPath,
        ];

    await execFileAsync(ffmpegPath, args, { maxBuffer: 1024 * 1024 * 16, timeout: 10 * 60_000, killSignal: "SIGKILL" });

    const out = readFileSync(outputPath);
    await putMediaObject(key, out, "video/mp4");
    getLogger().info({ key, bytes: out.length }, "overwrote video object");

    // Purge failure must NOT fail the job: the transcoded object is already persisted
    // on R2 at this point, so re-throwing here would make pg-boss re-run the whole
    // download + re-encode (expensive, and pointless — the output is already correct)
    // just to retry a CDN-cache purge. Report it non-fatally instead; the CDN edge
    // cache will still expire on its own TTL, just later than intended.
    try {
      await purgeMediaCdnCache([mediaPublicUrlForKey(key)]);
    } catch (purgeErr) {
      getLogger().error({ err: purgeErr, key }, "CDN cache purge failed (non-fatal)");
      Sentry.captureException(purgeErr, { tags: { job: "transcode-video-purge", key } });
    }
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}
