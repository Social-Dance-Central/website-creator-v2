import { createClient } from "@supabase/supabase-js";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { getLogger } from "../../shared/logger.js";
import { exportPageRepositorySchema, githubRepositoryNameSchema } from "../../shared/github-repository.js";
import { env } from "../config/env.js";
import {
  updateJobStatus,
  recordJobRetry,
  isFinalAttempt,
  type JobAttempt,
} from "../services/job-status.js";
import { generateWebapp, isR2Configured } from "../services/webapp-generator.js";
import { createZipFromFiles } from "../services/zip-generator.js";
import { getLocalSinkDir, writeGeneratedFilesToLocalDir } from "../services/local-fs-sink.js";
import { rpcResponseToAppPage, type RpcFullPage } from "../../shared/page-adapter.js";
import type { InMemoryFile, DiskFile } from "../../shared/types.js";
import type { ExportFile } from "../services/github-push.js";

/** Payload handed to the push-to-github queue when a target repo is set. */
export interface PushToGitHubPayload {
  jobId: string;
  targetRepo: string;
  files: ExportFile[];
}

/**
 * Enqueue callback injected by the worker so this job reuses the worker's
 * already-open pg-boss pool rather than opening its own (which would stack a
 * second pool of Postgres connections on top of the worker's, against a small
 * session pooler — see server/worker/index.ts).
 */
export type EnqueuePushToGitHub = (payload: PushToGitHubPayload) => Promise<unknown>;

// ── Supabase service client ───────────────────────────────────────────────────

function getSupabaseServiceClient() {
  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");
  return createClient(url, key);
}

// ── R2 availability check ─────────────────────────────────────────────────────
// The single source of truth lives in webapp-generator.ts (isR2Configured /
// shouldEmbedMedia) so the sink decision here and the media-embedding decision
// there can never disagree: when R2 is configured the generator does NOT embed
// media and the exported site keeps pointing at R2 URLs, so the upload below is
// the only thing that makes those URLs resolve.

/**
 * Public base URL for download links. Mirrors the resolution in
 * server/shared/r2-media.ts (canonical R2_MEDIA_BUCKET_PUBLIC_URL, legacy
 * R2_PUBLIC_URL fallback, then the SDC media domain default).
 */
function getR2PublicUrl(): string {
  return (
    process.env.R2_MEDIA_BUCKET_PUBLIC_URL ??
    process.env.R2_PUBLIC_URL ??
    "https://media.socialdancecentral.com"
  );
}

// ── File streaming ────────────────────────────────────────────────────────────

/** Minimal surface of the lazily-imported S3 client we use for R2 uploads. */
type R2Client = { send: (command: unknown) => Promise<unknown> };

/**
 * Build ONE S3 client for the whole job. The AWS SDK client owns an HTTP agent
 * with a connection pool; constructing one per file (as this used to) threw
 * that pool away on every upload and re-did the TLS handshake for each of the
 * hundreds of files an export contains.
 */
async function createR2Client(): Promise<{
  client: R2Client;
  PutObjectCommand: new (input: Record<string, unknown>) => unknown;
}> {
  const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
  const client = new S3Client({
    region: "auto",
    endpoint: env.R2_ENDPOINT,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY ?? "",
      secretAccessKey: env.R2_SECRET_KEY ?? "",
    },
  }) as unknown as R2Client;
  return { client, PutObjectCommand: PutObjectCommand as unknown as new (input: Record<string, unknown>) => unknown };
}

/**
 * Content-Type for an exported object, keyed off its extension.
 *
 * ONE table for both the in-memory text files and the on-disk media files —
 * they used to have separate inline ladders that disagreed (the text ladder
 * emitted the invalid `image/jpg` for `.jpg`, which some CDNs pass through
 * verbatim). Anything unrecognized falls back to `application/octet-stream`.
 */
export function contentTypeForPath(path: string): string {
  const ext = path.toLowerCase().split(".").pop() ?? "";
  switch (ext) {
    case "html": return "text/html";
    case "css": return "text/css";
    case "js":
    case "mjs": return "application/javascript";
    case "json": return "application/json";
    case "xml": return "application/xml";
    case "ts":
    case "tsx":
    case "txt": return "text/plain";
    case "jpg":
    case "jpeg": return "image/jpeg";
    case "png": return "image/png";
    case "webp": return "image/webp";
    case "gif": return "image/gif";
    case "svg": return "image/svg+xml";
    case "ico": return "image/x-icon";
    case "mp4": return "video/mp4";
    case "webm": return "video/webm";
    default: return "application/octet-stream";
  }
}

/** Stream a single InMemoryFile to R2. Returns the R2 key. */
async function uploadFileToR2(
  r2: { client: R2Client; PutObjectCommand: new (input: Record<string, unknown>) => unknown },
  jobId: string,
  file: InMemoryFile,
): Promise<string> {
  const key = `exports/${jobId}/${file.path}`;
  const body =
    file.encoding === "base64"
      ? Buffer.from(file.content, "base64")
      : Buffer.from(file.content, "utf8");

  await r2.client.send(
    new r2.PutObjectCommand({
      Bucket: env.R2_EXPORTS_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentTypeForPath(file.path),
    }),
  );

  return key;
}

/** Upload a DiskFile (binary media) to R2. Returns the R2 key. */
async function uploadDiskFileToR2(
  r2: { client: R2Client; PutObjectCommand: new (input: Record<string, unknown>) => unknown },
  jobId: string,
  file: DiskFile,
): Promise<string> {
  const key = `exports/${jobId}/${file.path}`;
  const body = readFileSync(file.diskPath);

  await r2.client.send(
    new r2.PutObjectCommand({
      Bucket: env.R2_EXPORTS_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentTypeForPath(file.diskPath),
    }),
  );

  return key;
}

// ── Export-file conversion (for GitHub push) ───────────────────────────────────

/**
 * Convert generated webapp output into the `ExportFile[]` shape the GitHub
 * push expects. Text files are passed through (`utf8` → `utf-8`); media files
 * are read from disk and base64-encoded.
 */
function toExportFiles(files: InMemoryFile[], mediaFiles: DiskFile[]): ExportFile[] {
  const text: ExportFile[] = files.map((f) => ({
    path: f.path,
    content: f.content,
    encoding: f.encoding === "base64" ? "base64" : "utf-8",
  }));

  const media: ExportFile[] = mediaFiles.map((f) => ({
    path: f.path,
    content: readFileSync(f.diskPath).toString("base64"),
    encoding: "base64",
  }));

  return [...text, ...media];
}

// ── Main handler ──────────────────────────────────────────────────────────────

export async function handleGenerateExport(
  jobId: string,
  enqueuePushToGitHub?: EnqueuePushToGitHub,
  attempt?: JobAttempt,
): Promise<void> {
  getLogger().info("starting generate-export job");

  // 1. Update status → generating
  await updateJobStatus(jobId, "generating");

  // Temp scratch dir for downloaded media. Declared out here so the finally at
  // the bottom always removes it — it used to leak one directory per job under
  // the container's /tmp on every failure path (and on every success too).
  const exportDir = join(tmpdir(), `export-${jobId}`);

  try {
    const supabase = getSupabaseServiceClient();

    // 2. Fetch the export job row, including the user whose authorization must
    // be revalidated. Authenticated clients can update their own export_jobs
    // rows under RLS, so the route's enqueue-time check is not sufficient by
    // itself; authorize the exact page_id snapshot consumed by this worker.
    const { data: jobRow, error: jobErr } = await supabase
      .from("export_jobs")
      .select("page_id, target_repo, user_id")
      .eq("id", jobId)
      .single();

    if (!jobRow) {
      throw new Error(`Export job not found: ${jobId}: ${jobErr.message}`);
    }

    const pageId = jobRow.page_id as string;
    const userId = jobRow.user_id as string;
    const targetRepo = jobRow.target_repo == null
      ? null
      : githubRepositoryNameSchema.parse(jobRow.target_repo);
    if (!userId) {
      throw new Error(`Export job ${jobId} is missing user_id`);
    }

    const { data: canEdit, error: authzError } = (await supabase.rpc("user_can_edit_page", {
      p_page_id: pageId,
      p_user_id: userId,
    })) as { data: boolean | null; error: { message: string } | null };

    if (authzError) {
      throw new Error(`user_can_edit_page failed for ${pageId}: ${authzError.message}`);
    }
    if (!canEdit) {
      throw new Error(`Export authorization denied for page ${pageId}`);
    }

    getLogger().info({ pageId }, "fetching page data");

    // 3. Fetch the assembled full page via the ungated, service-role-only RPC
    //    (get_full_page_service → shared _build_full_page — the SAME assembly SQL
    //    the editor's get_full_page uses), then run it through the shared adapter
    //    (rpcResponseToAppPage). The service-role client bypasses RLS.
    const { data: fullPage, error: rpcError } = (await supabase.rpc("get_full_page_service", {
      p_page_id: pageId,
    })) as { data: unknown; error: { message: string } | null };

    if (rpcError) {
      throw new Error(`get_full_page_service failed for ${pageId}: ${rpcError.message}`);
    }
    if (!fullPage) {
      throw new Error(`Page not found: ${pageId}`);
    }

    // Queued rows are client-writable. Recheck the protected DB column, never
    // settings JSONB or the adapted page, before handing work to the App token.
    if (targetRepo) {
      const repositoryConfig = exportPageRepositorySchema.safeParse(fullPage);
      if (!repositoryConfig.success ||
        repositoryConfig.data.page.github_repo_name !== targetRepo) {
        throw new Error("Repository is not configured for this page");
      }
    }

    // Blog data files come from the separate published-blog fetch below, so keep
    // blog_posts empty here.
    const rpc: RpcFullPage = { ...(fullPage as RpcFullPage), blog_posts: [] };

    const pageData: Record<string, unknown> = rpcResponseToAppPage(rpc);
    const sectionCount = (pageData.sections as unknown[] | undefined)?.length ?? 0;
    getLogger().info({ sectionCount }, "assembled page");

    // 4. Fetch blog data (optional — empty if no blog table or no posts)
    let blogData: Array<Record<string, unknown>> = [];
    try {
      const { data: blogRows } = await supabase
        .from("blog_posts")
        .select("*")
        .eq("page_id", pageId)
        .eq("published", true);
      if (blogRows) blogData = blogRows as Array<Record<string, unknown>>;
    } catch {
      getLogger().warn({ pageId }, "could not fetch blog posts");
    }

    // 5. Create the temp export directory for media files (removed in `finally`)
    mkdirSync(exportDir, { recursive: true });

    // 6. Generate all webapp files
    getLogger().info("generating webapp");
    const result = await generateWebapp(
      {
        pageData,
        blogData,
        supabaseUrl: env.VITE_SUPABASE_URL ?? "",
        // Publishable/anon key — NEVER the service-role key (this can be embedded in the exported site).
        supabaseAnonKey: env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "",
      },
      exportDir,
    );

    if (!result.success) {
      const errMsg = result.errors?.join("; ") ?? "Unknown generation error";
      throw new Error(errMsg);
    }

    getLogger().info(
      { fileCount: result.files.length, mediaFileCount: result.mediaFiles.length },
      "generated files",
    );

    // 7. Sink the generated files.
    //    Precedence: local filesystem mock (EXPORT_LOCAL_DIR) → R2 → in-memory no-op.
    const uploadedKeys: string[] = [];
    const localSinkDir = getLocalSinkDir();
    let localSiteDir: string | undefined;

    if (localSinkDir) {
      // Local sink: mock R2 by writing the whole site to disk for inspection.
      localSiteDir = join(localSinkDir, jobId, "site");
      const written = writeGeneratedFilesToLocalDir(localSiteDir, result.files, result.mediaFiles);
      uploadedKeys.push(...result.files.map((f) => f.path));
      getLogger().info(
        { fileCount: written, dir: localSiteDir },
        "local sink: wrote files",
      );
    } else if (isR2Configured()) {
      getLogger().info({ fileCount: result.files.length }, "uploading files to R2");

      // Per-file upload errors used to be logged and dropped, after which the
      // job still recorded status "generated" with a manifest listing only the
      // files that happened to succeed — a half-published site reported as a
      // success. Collect every failure and throw below so pg-boss retries and
      // the row ends up `failed`, never `generated`-with-holes.
      const uploadFailures: { path: string; error: string }[] = [];
      const noteFailure = (path: string, err: unknown) => {
        uploadFailures.push({ path, error: err instanceof Error ? err.message : String(err) });
      };

      const r2 = await createR2Client();

      const BATCH_SIZE = 10;
      for (let i = 0; i < result.files.length; i += BATCH_SIZE) {
        const batch = result.files.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (file) => {
            try {
              const key = await uploadFileToR2(r2, jobId, file);
              uploadedKeys.push(key);
            } catch (err) {
              getLogger().error({ err, path: file.path }, "failed to upload file");
              noteFailure(file.path, err);
            }
          }),
        );
      }

      if (result.mediaFiles.length > 0) {
        getLogger().info(
          { fileCount: result.mediaFiles.length },
          "uploading media files to R2",
        );
        await Promise.all(
          result.mediaFiles.map(async (file) => {
            try {
              const key = await uploadDiskFileToR2(r2, jobId, file);
              uploadedKeys.push(key);
            } catch (err) {
              getLogger().error({ err, path: file.path }, "failed to upload media file");
              noteFailure(file.path, err);
            }
          }),
        );
      }

      if (uploadFailures.length > 0) {
        const detail = uploadFailures
          .slice(0, 5)
          .map((f) => `${f.path}: ${f.error}`)
          .join("; ");
        const more = uploadFailures.length > 5 ? ` (+${String(uploadFailures.length - 5)} more)` : "";
        throw new Error(
          `R2 upload failed for ${String(uploadFailures.length)} of ` +
          `${String(result.files.length + result.mediaFiles.length)} files — ${detail}${more}`,
        );
      }

      getLogger().info({ fileCount: uploadedKeys.length }, "uploaded files to R2");
    } else {
      getLogger().info(
        { fileCount: result.files.length },
        "R2 not configured — files generated in memory",
      );
      uploadedKeys.push(...result.files.map((f) => f.path));
    }

    // 7b. Bundle the generated files into a downloadable site.zip on R2.
    //     Skipped silently when R2 is not configured (no public URL to serve).
    let downloadUrl: string | undefined;
    if (isR2Configured() && result.files.length > 0) {
      try {
        const zipKey = await createZipFromFiles(jobId, result.files, result.mediaFiles);
        if (zipKey) {
          downloadUrl = `${getR2PublicUrl()}/${zipKey}`;
          getLogger().info({ zipKey }, "created downloadable zip");
        } else {
          getLogger().info("skipped site.zip (inputs too large)");
        }
      } catch (err) {
        getLogger().error({ err }, "failed to create site.zip");
      }
    }

    // 8. Update status → generated with manifest
    const manifest: Record<string, unknown> = {
      fileCount: result.files.length,
      mediaFileCount: result.mediaFiles.length,
      uploadedKeys,
      errors: result.errors ?? [],
      ...(downloadUrl ? { downloadUrl } : {}),
      ...(localSiteDir ? { localSiteDir } : {}),
    };

    await updateJobStatus(jobId, "generated", { result: manifest });
    getLogger().info("job generated successfully");

    // 9. If a target repo is set, hand off to the push-to-github job.
    //    Otherwise `generated` is the terminal success state.
    if (targetRepo) {
      const files = toExportFiles(result.files, result.mediaFiles);
      if (enqueuePushToGitHub) {
        // Reuse the worker's shared pg-boss pool (no per-job connection).
        await enqueuePushToGitHub({ jobId, targetRepo, files });
        getLogger().info(
          { targetRepo, fileCount: files.length },
          "enqueued push-to-github",
        );
      } else {
        // No enqueue function injected (shouldn't happen in the worker runtime).
        // Fail loudly rather than silently dropping the repo hand-off.
        getLogger().error(
          { targetRepo },
          "job has target repo but no enqueue function was provided — push-to-github not enqueued",
        );
      }
    } else {
      getLogger().info("job has no target repo — done at generated");
    }
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    getLogger().error({ err: error }, "job failed");
    // Only the LAST pg-boss attempt writes a terminal `failed` row. On an
    // earlier attempt the row keeps its in-progress status and just records the
    // error in metadata, so the UI never shows failed → generating flicker.
    try {
      if (attempt && !isFinalAttempt(attempt)) {
        await recordJobRetry(jobId, { ...attempt, error: errMsg });
      } else {
        await updateJobStatus(jobId, "failed", { error: errMsg });
      }
    } catch (statusError) {
      getLogger().error({ err: statusError }, "could not persist the failed job status");
    }
    // Rethrow: the worker turns this into a pg-boss failure so the job is
    // retried (and eventually dead-lettered) instead of silently completing.
    throw error;
  } finally {
    // A-25: the media scratch dir is per-job and never read again once the
    // files are uploaded/handed off, so drop it on every path.
    try {
      rmSync(exportDir, { recursive: true, force: true });
    } catch (cleanupError) {
      getLogger().warn({ err: cleanupError, exportDir }, "failed to remove temp export dir");
    }
  }
}
