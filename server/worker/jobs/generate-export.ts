import { createClient } from "@supabase/supabase-js";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { getLogger } from "../../shared/logger.js";
import { exportPageRepositorySchema, githubRepositoryNameSchema } from "../../shared/github-repository.js";
import { env } from "../config/env.js";
import { updateJobStatus } from "../services/job-status.js";
import { NonRetryableJobError, isNonRetryableJobError } from "../../shared/job-errors.js";
import { generateWebapp } from "../services/webapp-generator.js";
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

/** Retry context handed in by the worker (pg-boss job metadata). */
export interface JobAttempt {
  /**
   * True when pg-boss will NOT retry after this attempt (retryCount >= retryLimit).
   * Decides whether a retryable failure is recorded as terminal `failed` or as
   * `queued` (will retry) so the editor keeps polling. Defaults to true for
   * direct callers (scripts/tests) that have no retry loop.
   */
  finalAttempt: boolean;
}

// ── Supabase service client ───────────────────────────────────────────────────

function getSupabaseServiceClient() {
  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new NonRetryableJobError("Supabase service client not configured");
  return createClient(url, key);
}

// ── R2 availability check ─────────────────────────────────────────────────────

function isR2Available(): boolean {
  return !!(env.R2_ENDPOINT && env.R2_ACCESS_KEY && env.R2_SECRET_KEY);
}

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

/**
 * Stream a single InMemoryFile to R2 (or log path if R2 unavailable).
 * Returns the R2 key on success.
 */
async function uploadFileToR2(
  jobId: string,
  file: InMemoryFile,
): Promise<string> {
  const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");

  const client = new S3Client({
    region: "auto",
    endpoint: env.R2_ENDPOINT,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY ?? "",
      secretAccessKey: env.R2_SECRET_KEY ?? "",
    },
  });

  const key = `exports/${jobId}/${file.path}`;
  const body =
    file.encoding === "base64"
      ? Buffer.from(file.content, "base64")
      : Buffer.from(file.content, "utf8");

  const contentType = file.path.endsWith(".html")
    ? "text/html"
    : file.path.endsWith(".css")
      ? "text/css"
      : file.path.endsWith(".js") || file.path.endsWith(".mjs")
        ? "application/javascript"
        : file.path.endsWith(".ts") || file.path.endsWith(".tsx")
          ? "text/plain"
          : file.path.endsWith(".json")
            ? "application/json"
            : file.path.endsWith(".xml")
              ? "application/xml"
              : file.path.endsWith(".txt")
                ? "text/plain"
                : file.path.match(/\.(png|jpg|jpeg|gif|webp|ico)$/)
                  ? `image/${file.path.split(".").pop() ?? "png"}`
                  : "application/octet-stream";

  await client.send(
    new PutObjectCommand({
      Bucket: env.R2_EXPORTS_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
    }),
  );

  return key;
}

/**
 * Upload a DiskFile (binary media) to R2.
 */
async function uploadDiskFileToR2(
  jobId: string,
  file: DiskFile,
): Promise<string> {
  const { S3Client, PutObjectCommand } = await import("@aws-sdk/client-s3");
  const { readFileSync } = await import("node:fs");

  const client = new S3Client({
    region: "auto",
    endpoint: env.R2_ENDPOINT,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY ?? "",
      secretAccessKey: env.R2_SECRET_KEY ?? "",
    },
  });

  const key = `exports/${jobId}/${file.path}`;
  const body = readFileSync(file.diskPath);
  const ext = file.diskPath.split(".").pop() ?? "";
  const contentType = ["jpg", "jpeg"].includes(ext)
    ? "image/jpeg"
    : ext === "png"
      ? "image/png"
      : ext === "webp"
        ? "image/webp"
        : ext === "gif"
          ? "image/gif"
          : "application/octet-stream";

  await client.send(
    new PutObjectCommand({
      Bucket: env.R2_EXPORTS_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentType,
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
  attempt: JobAttempt = { finalAttempt: true },
): Promise<void> {
  getLogger().info("starting generate-export job");

  // 1. Update status → generating
  await updateJobStatus(jobId, "generating");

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
      throw new NonRetryableJobError(
        `Export job not found: ${jobId}: ${jobErr.message}`,
      );
    }

    const pageId = jobRow.page_id as string;
    const userId = jobRow.user_id as string;
    const parsedTargetRepo = jobRow.target_repo == null
      ? null
      : githubRepositoryNameSchema.safeParse(jobRow.target_repo);
    if (parsedTargetRepo && !parsedTargetRepo.success) {
      throw new NonRetryableJobError(
        `Export job ${jobId} has an invalid target repository: ${parsedTargetRepo.error.message}`,
      );
    }
    const targetRepo = parsedTargetRepo ? parsedTargetRepo.data : null;
    if (!userId) {
      throw new NonRetryableJobError(`Export job ${jobId} is missing user_id`);
    }

    const { data: canEdit, error: authzError } = (await supabase.rpc("user_can_edit_page", {
      p_page_id: pageId,
      p_user_id: userId,
    })) as { data: boolean | null; error: { message: string } | null };

    if (authzError) {
      throw new Error(`user_can_edit_page failed for ${pageId}: ${authzError.message}`);
    }
    if (!canEdit) {
      throw new NonRetryableJobError(`Export authorization denied for page ${pageId}`);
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
      throw new NonRetryableJobError(`Page not found: ${pageId}`);
    }

    // Queued rows are client-writable. Recheck the protected DB column, never
    // settings JSONB or the adapted page, before handing work to the App token.
    if (targetRepo) {
      const repositoryConfig = exportPageRepositorySchema.safeParse(fullPage);
      if (!repositoryConfig.success ||
        repositoryConfig.data.page.github_repo_name !== targetRepo) {
        throw new NonRetryableJobError("Repository is not configured for this page");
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

    // 5. Create a temp export directory for media files
    const exportDir = join(tmpdir(), `export-${jobId}`);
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
      // Same code + same data → same result; a retry cannot fix a generation error.
      const errMsg = result.errors?.join("; ") ?? "Unknown generation error";
      throw new NonRetryableJobError(errMsg);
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
    } else if (isR2Available()) {
      getLogger().info({ fileCount: result.files.length }, "uploading files to R2");

      const BATCH_SIZE = 10;
      for (let i = 0; i < result.files.length; i += BATCH_SIZE) {
        const batch = result.files.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (file) => {
            try {
              const key = await uploadFileToR2(jobId, file);
              uploadedKeys.push(key);
            } catch (err) {
              getLogger().error({ err, path: file.path }, "failed to upload file");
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
              const key = await uploadDiskFileToR2(jobId, file);
              uploadedKeys.push(key);
            } catch (err) {
              getLogger().error({ err, path: file.path }, "failed to upload media file");
            }
          }),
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
    if (isR2Available() && result.files.length > 0) {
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
    const terminal = isNonRetryableJobError(error) || attempt.finalAttempt;
    getLogger().error({ err: error, terminal }, "job failed");
    // Terminal → `failed` (the editor stops polling). Retryable and pg-boss will
    // retry → back to `queued` so the editor keeps polling instead of showing a
    // permanent "Export failed" for an attempt that succeeds 30 s later. The
    // status write must never mask the original error (DB-down IS the
    // transient case), so its own failure is only logged.
    await updateJobStatus(jobId, terminal ? "failed" : "queued", { error: errMsg }).catch(
      (statusErr: unknown) => {
        getLogger().error({ err: statusErr }, "failed to record job failure");
      },
    );
    // Rethrow so pg-boss records the failure and applies the retry policy.
    // Without this the export_jobs row said "failed" while pg-boss marked the
    // job completed, and a transient RPC/R2 error was never retried.
    // NonRetryableJobError (authz denied, page/job gone, repo not configured,
    // generation error) is completed without retry by the worker's handler.
    throw error;
  }
}
