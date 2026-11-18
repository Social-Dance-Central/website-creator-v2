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
import {
  createReadStream,
  createWriteStream,
  mkdtempSync,
  rmSync,
  statSync,
} from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import * as Sentry from "@sentry/node";
import { getLogger } from "../../shared/logger.js";
import { NonRetryableJobError } from "../../shared/job-errors.js";
import {
  getMediaObjectStream,
  putMediaObjectStream,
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

// Disk-exhaustion backstop for the R2 → temp-file download. The uploaded object's
// size is only enforced client-side (MAX_VIDEO_UPLOAD_SIZE = 50 MB in
// src/constants/limits.ts) and the presigned PUT binds no ContentLength, so the
// worker can't trust the object to be within that bound. 200 MB gives generous
// headroom over the client cap while still bounding how much a rogue/oversized
// upload can write to the worker's tempdir. (server/ can't import from src/.)
const MAX_TRANSCODE_INPUT_BYTES = 200 * 1024 * 1024;

/**
 * A Transform that aborts the pipeline once more than `maxBytes` have flowed
 * through it. Mirrors the byte-cap Transform in media-embedder.ts; used as a
 * belt-and-suspenders guard alongside the ContentLength pre-check (a lying or
 * absent ContentLength still can't overrun the tempdir).
 */
function byteCap(maxBytes: number): Transform {
  let seen = 0;
  return new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      seen += chunk.byteLength;
      if (seen > maxBytes) {
        callback(
          new Error(`video exceeds the ${String(maxBytes)}-byte transcode input limit`),
        );
        return;
      }
      callback(null, chunk);
    },
  });
}

/**
 * ffprobe/ffmpeg signatures that mean the UPLOADED bytes are not a decodable
 * video — a truncated/aborted upload (the `moov` atom never arrived), a non-video
 * file renamed to .mp4, or otherwise corrupt input. These fail identically on
 * every attempt, so retrying only retry-storms the queue (~20 ffprobe failures)
 * and then dead-letters ("Background job exhausted retries"). Classify them as
 * permanent so the handler completes the job without a retry and without paging
 * Sentry — nothing the worker can do fixes a corrupt source.
 */
const UNDECODABLE_INPUT_SIGNATURES = [
  "moov atom not found",
  "invalid data found when processing input",
  "does not contain any stream",
  "could not find codec parameters",
  "end of file",
] as const;

function isUndecodableInputError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  // execFile (promisified) surfaces the child's stderr both on `.stderr` and
  // appended to `.message`; check both so the classification is robust.
  const stderr = (err as { stderr?: unknown }).stderr;
  const haystack = `${err.message}\n${typeof stderr === "string" ? stderr : ""}`.toLowerCase();
  return UNDECODABLE_INPUT_SIGNATURES.some((sig) => haystack.includes(sig));
}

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
    const { body, contentLength } = await getMediaObjectStream(key);
    if (contentLength !== undefined && contentLength > MAX_TRANSCODE_INPUT_BYTES) {
      throw new Error(
        `video too large to transcode: ${String(contentLength)} bytes > ${String(MAX_TRANSCODE_INPUT_BYTES)} limit`,
      );
    }
    await pipeline(body, byteCap(MAX_TRANSCODE_INPUT_BYTES), createWriteStream(inputPath));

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

    // -nostats -loglevel error (right after the input, both branches): a verbose
    // encode's progress/stats spam on stderr can exceed the 16MB maxBuffer below
    // (ENOBUFS → job fails + retries); this trims stderr to just errors without
    // touching the actual encode/filter args.
    const args = alreadyWebSafe
      ? // Cheap path: keep streams, only move moov to the front.
        ["-i", inputPath, "-nostats", "-loglevel", "error", "-c", "copy", "-movflags", "+faststart", "-y", outputPath]
      : // Re-encode to broadly-decodable H.264 8-bit 4:2:0 + AAC, faststart.
        [
          "-i",
          inputPath,
          "-nostats",
          "-loglevel",
          "error",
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

    const { size } = statSync(outputPath);
    await putMediaObjectStream(
      key,
      createReadStream(outputPath),
      "video/mp4",
      size,
    );
    getLogger().info({ key, bytes: size }, "overwrote video object");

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
  } catch (err) {
    // A corrupt/undecodable upload fails identically on every retry. Convert it
    // to a permanent failure so the worker completes the job (no retry storm, no
    // dead-letter) and leaves the original bytes in place — the user uploaded an
    // unplayable file and no re-encode can rescue it.
    if (isUndecodableInputError(err)) {
      getLogger().warn(
        { key, err },
        "transcode input is not a decodable video — skipping (permanent, no retry)",
      );
      throw new NonRetryableJobError(
        "Uploaded video could not be decoded (corrupt or truncated file)",
        { cause: err },
      );
    }
    throw err;
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}
