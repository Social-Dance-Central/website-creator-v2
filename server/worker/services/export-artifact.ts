import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { z } from "zod";
import { getR2Client } from "../../shared/r2-client.js";
import { env } from "../config/env.js";
import { getLocalSinkDir } from "./local-fs-sink.js";
import type { InMemoryFile, DiskFile } from "../../shared/types.js";
import type { ExportFile } from "./github-push.js";

const entrySchema = z.object({ path: z.string().min(1).max(1024), encoding: z.enum(["utf-8","base64"]) });
const manifestSchema = z.array(entrySchema).max(10000);
// Exported so sibling writers (e.g. zip-generator.ts) that also place
// caller-provided paths into an archive share this one path-traversal guard.
// eslint-disable-next-line no-control-regex -- Reject null bytes in artifact paths.
export function safePath(path: string): boolean { return !path.startsWith("/") && !/[\\\u0000]/.test(path) && path.split("/").every(p => p && p !== "." && p !== ".."); }
function artifactKey(jobId: string): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(jobId)) throw new Error("Invalid artifact identity");
  return `exports/${jobId}/manifest.json`;
}
function client() { return getR2Client(env.R2_ENDPOINT, env.R2_ACCESS_KEY, env.R2_SECRET_KEY); }

/** Persist only an ordered file manifest: the actual files are already in the durable sink. */
export async function createExportArtifact(jobId: string, files: InMemoryFile[], media: DiskFile[]): Promise<string> {
  const key = artifactKey(jobId);
  const entries = [
    ...files.map(f => ({ path: f.path, encoding: f.encoding === "base64" ? "base64" : "utf-8" })),
    ...media.map(f => ({ path: f.path, encoding: "base64" })),
  ];
  const manifest = JSON.stringify(manifestSchema.parse(entries));
  if (entries.some(entry => !safePath(entry.path))) throw new Error("Unsafe artifact path");
  const local = getLocalSinkDir();
  if (local) await writeFile(join(local, jobId, "manifest.json"), manifest);
  else await client().send(new PutObjectCommand({ Bucket: env.R2_EXPORTS_BUCKET, Key: key, Body: manifest, ContentType: "application/json" }));
  return key;
}

async function readObject(key: string, maxBytes: number): Promise<Buffer> {
  const response = await client().send(new GetObjectCommand({ Bucket: env.R2_EXPORTS_BUCKET, Key: key }));
  if (!response.Body || (response.ContentLength ?? 0) > maxBytes) throw new Error("Artifact object missing or too large");
  const chunks: Uint8Array[] = []; let size = 0;
  // Node S3 responses are async-readable streams. Limit actual bytes, not only headers.
  for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
    size += chunk.length;
    if (size > maxBytes) throw new Error("Artifact object exceeds byte limit");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** Load the referenced artifact at execution time, retaining compatibility with old inline jobs at the caller. */
export async function loadExportArtifact(jobId: string, key: string): Promise<ExportFile[]> {
  if (key !== artifactKey(jobId)) throw new Error("Artifact belongs to another export");
  const local = getLocalSinkDir();
  const manifest = local ? await readFile(join(local, jobId, "manifest.json")) : await readObject(key, 2 * 1024 * 1024);
  if (manifest.length > 2 * 1024 * 1024) throw new Error("Artifact manifest too large");
  const entries = manifestSchema.parse(JSON.parse(manifest.toString()));
  // Fetch bodies in parallel batches. A serial per-file GET dominated publish
  // time (~200 files × one R2 round-trip ≈ 30s — the whole slow-publish stall);
  // BATCH_SIZE mirrors the concurrency the upload side already uses in
  // generate-export.ts. Batches run in order and Promise.all preserves order, so
  // the returned file list is unchanged from the old serial loop. The 256MB
  // total accumulates and is checked as each body resolves (inside the mapper
  // below), not after the whole batch settles — JS's single-threaded execution
  // makes `total` updates between awaits atomic, so a batch of concurrent
  // ≤50MB-capped reads can't run the peak past the guard before it fires.
  const READ_BATCH_SIZE = 10;
  const files: ExportFile[] = []; let total = 0;
  for (let i = 0; i < entries.length; i += READ_BATCH_SIZE) {
    const loaded = await Promise.all(
      entries.slice(i, i + READ_BATCH_SIZE).map(async (entry) => {
        if (!safePath(entry.path)) throw new Error("Unsafe artifact path");
        const body = local ? await readFile(join(local, jobId, "site", entry.path)) : await readObject(`exports/${jobId}/${entry.path}`, 50 * 1024 * 1024);
        total += body.length;
        if (total > 256 * 1024 * 1024) throw new Error("GitHub artifact exceeds the worker memory budget");
        return { entry, body };
      }),
    );
    for (const { entry, body } of loaded) {
      files.push({ path: entry.path, encoding: entry.encoding, content: body.toString(entry.encoding === "base64" ? "base64" : "utf8") });
    }
  }
  return files;
}
