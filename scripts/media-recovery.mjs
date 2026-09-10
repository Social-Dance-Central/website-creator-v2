/** Stream media snapshots to a separate S3-compatible backup bucket. */
import { S3Client, ListObjectsV2Command, GetObjectCommand, PutObjectCommand, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [command, snapshot] = process.argv.slice(2);
function storage(prefix) {
  const endpoint = process.env[`${prefix}_ENDPOINT`];
  const bucket = process.env[`${prefix}_BUCKET`];
  const accessKeyId = process.env[`${prefix}_ACCESS_KEY`];
  const secretAccessKey = process.env[`${prefix}_SECRET_KEY`];
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) throw new Error(`Missing ${prefix} storage configuration`);
  return { endpoint, bucket, client: new S3Client({ endpoint, region: "auto", forcePathStyle: true,
    credentials: { accessKeyId, secretAccessKey }, maxAttempts: 3,
    requestHandler: { connectionTimeout: 5000, requestTimeout: 120_000, throwOnRequestTimeout: true } }) };
}
async function* list(store, prefix) {
  let token;
  do {
    const result = await store.client.send(new ListObjectsV2Command({ Bucket: store.bucket, Prefix: prefix, ContinuationToken: token }));
    for (const object of result.Contents ?? []) if (object.Key) yield object;
    token = result.IsTruncated ? result.NextContinuationToken : undefined;
  } while (token);
}
async function copy(from, to, source, destination, expectedHash) {
  const dir = await mkdtemp(join(tmpdir(), "media-backup-"));
  const file = join(dir, "object");
  try {
    const object = await from.client.send(new GetObjectCommand({ Bucket: from.bucket, Key: source }));
    if (!object.Body) throw new Error(`Missing object: ${source}`);
    const hash = createHash("sha256");
    let bytes = 0;
    await pipeline(object.Body, new Transform({ transform(chunk, _encoding, callback) {
      bytes += chunk.length;
      if (bytes > 1024 * 1024 * 1024) { callback(new Error("Object exceeds 1 GB snapshot limit")); return; }
      hash.update(chunk); callback(null, chunk);
    } }), createWriteStream(file, { mode: 0o600 }));
    const sha256 = hash.digest("hex");
    if (expectedHash && expectedHash !== sha256) throw new Error(`Backup checksum mismatch: ${source}`);
    await to.client.send(new PutObjectCommand({ Bucket: to.bucket, Key: destination, Body: createReadStream(file),
      ContentLength: bytes, ContentType: object.ContentType, CacheControl: object.CacheControl,
      Metadata: { sha256 } }));
    return { key: source, sha256, bytes };
  } finally { await rm(dir, { recursive: true, force: true }); }
}
const backup = storage("BACKUP_MEDIA");
if (command === "backup") {
  const source = storage("SOURCE_MEDIA");
  if (source.endpoint === backup.endpoint && source.bucket === backup.bucket) throw new Error("Backup bucket must differ from source");
  const id = new Date().toISOString().replaceAll(":", "-");
  const entries = [];
  for await (const object of list(source, "")) {
    entries.push(await copy(source, backup, object.Key, `snapshots/${id}/objects/${object.Key}`));
  }
  await backup.client.send(new PutObjectCommand({ Bucket: backup.bucket, Key: `snapshots/${id}/manifest.json`,
    ContentType: "application/json", Body: JSON.stringify({ id, createdAt: new Date().toISOString(), entries }) }));
  console.log(`Media snapshot ${id}: ${entries.length} objects`);
  if (process.argv.includes("--prune")) {
    let keys = [];
    for await (const object of list(backup, "snapshots/")) {
      const date = object.Key.split("/")[1];
      const created = date?.replace(/T(\d\d)-(\d\d)-(\d\d)/, "T$1:$2:$3");
      if (!created || Date.now() - Date.parse(created) <= 30 * 86400_000 || !Number.isFinite(Date.parse(created))) continue;
      keys.push({ Key: object.Key });
      if (keys.length === 200) { await backup.client.send(new DeleteObjectsCommand({ Bucket: backup.bucket, Delete: { Objects: keys } })); keys = []; }
    }
    if (keys.length) await backup.client.send(new DeleteObjectsCommand({ Bucket: backup.bucket, Delete: { Objects: keys } }));
  }
} else if (command === "restore") {
  if (!snapshot || !/^[\dTZ.-]+$/.test(snapshot)) throw new Error("Supply a snapshot ID");
  const destination = storage("RESTORE_MEDIA");
  if (destination.endpoint === backup.endpoint && destination.bucket === backup.bucket) throw new Error("Restore destination must differ from backup");
  const object = await backup.client.send(new GetObjectCommand({ Bucket: backup.bucket, Key: `snapshots/${snapshot}/manifest.json` }));
  if (!object.Body || (object.ContentLength ?? Infinity) > 20 * 1024 * 1024) throw new Error("Invalid snapshot manifest");
  const manifest = JSON.parse(await object.Body.transformToString());
  if (!Array.isArray(manifest.entries) || manifest.entries.length > 1_000_000 || manifest.entries.some(entry =>
    typeof entry.key !== "string" || !entry.key || !/^[a-f0-9]{64}$/.test(entry.sha256))) throw new Error("Invalid snapshot entries");
  for (const entry of manifest.entries) await copy(backup, destination, `snapshots/${snapshot}/objects/${entry.key}`, entry.key, entry.sha256);
  console.log(`Restored and checksum-verified ${manifest.entries.length} objects`);
} else throw new Error("Usage: media-recovery.mjs backup [--prune] | restore <snapshot-id>");
