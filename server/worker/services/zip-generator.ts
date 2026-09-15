/**
 * @file server/worker/services/zip-generator.ts
 * @description Pack the generated export (in-memory text files + on-disk media)
 *   into a single `site.zip` and upload it to R2 under
 *   `exports/{jobId}/site.zip`. Used by the generate-export job to provide a
 *   downloadable backup bundle of the published site.
 *
 *   Reuses the same S3 client construction as `generate-export.ts`. The zip is
 *   written to the PUBLIC media bucket (`R2_MEDIA_BUCKET`, default `sdc-media`) —
 *   not the staging `R2_EXPORTS_BUCKET` — so the `R2_MEDIA_BUCKET_PUBLIC_URL`
 *   download link resolves. No new env names are introduced.
 */

import { readFileSync, statSync } from "node:fs";
import JSZip from "jszip";
import { env } from "../config/env.js";
import { getR2Client } from "../../shared/r2-client.js";
import { getLogger } from "../../shared/logger.js";
import { safePath } from "./export-artifact.js";
import type { InMemoryFile, DiskFile } from "../../shared/types.js";

/**
 * Build a ZIP from the export's files and upload it to R2.
 *
 * @param jobId      Export job id; used as the R2 key prefix.
 * @param files      In-memory text/small files (`encoding: utf8 | base64`).
 * @param mediaFiles Disk-backed media files (read from `diskPath`).
 * @returns The R2 object key (`exports/{jobId}/site.zip`), or `null` when the
 *   inputs exceed the in-memory size cap (the zip is built in memory, so a
 *   huge site would risk an OOM — we skip rather than crash the worker).
 */
const MAX_ZIP_INPUT_BYTES = 200 * 1024 * 1024; // 200 MB

export async function createZipFromFiles(
  jobId: string,
  files: InMemoryFile[],
  mediaFiles: DiskFile[],
): Promise<string | null> {
  // JSZip holds the whole archive in memory; guard against OOM on large sites.
  let totalBytes = 0;
  for (const file of files) {
    totalBytes +=
      file.encoding === "base64"
        ? Math.floor((file.content.length * 3) / 4)
        : Buffer.byteLength(file.content, "utf8");
  }
  for (const media of mediaFiles) {
    try {
      totalBytes += statSync(media.diskPath).size;
    } catch {
      // Missing/unreadable media file — ignore for the size estimate.
    }
  }
  if (totalBytes > MAX_ZIP_INPUT_BYTES) {
    getLogger().warn(
      {
        jobId,
        totalMb: Math.round(totalBytes / 1048576),
        capMb: MAX_ZIP_INPUT_BYTES / 1048576,
      },
      "skipping site.zip: inputs exceed cap",
    );
    return null;
  }

  const { PutObjectCommand } = await import("@aws-sdk/client-s3");

  const zip = new JSZip();

  // Defensive hardening: these paths are currently internal (the export
  // pipeline generates `files`/`mediaFiles` itself, no live traversal today),
  // but zip.file() would otherwise place an unchecked path straight into the
  // archive. Reuse the same safePath guard export-artifact.ts's writers
  // already assert with, rather than inventing a second check.
  for (const file of files) {
    if (!safePath(file.path)) throw new Error("Unsafe zip entry path");
    if (file.encoding === "base64") {
      zip.file(file.path, file.content, { base64: true });
    } else {
      zip.file(file.path, file.content);
    }
  }

  for (const media of mediaFiles) {
    if (!safePath(media.path)) throw new Error("Unsafe zip entry path");
    zip.file(media.path, readFileSync(media.diskPath));
  }

  const body = await zip.generateAsync({ type: "nodebuffer" });

  const client = getR2Client(env.R2_ENDPOINT, env.R2_ACCESS_KEY, env.R2_SECRET_KEY);

  const key = `exports/${jobId}/site.zip`;

  await client.send(
    new PutObjectCommand({
      // Public media bucket so the R2_MEDIA_BUCKET_PUBLIC_URL download link
      // resolves (the exports bucket is a private GitHub-push staging area).
      Bucket: env.R2_MEDIA_BUCKET,
      Key: key,
      Body: body,
      ContentType: "application/zip",
    }),
  );

  return key;
}
