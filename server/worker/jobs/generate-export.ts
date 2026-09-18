import { createClient } from "@supabase/supabase-js";
import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { getR2Client } from "../../shared/r2-client.js";
import { getLogger } from "../../shared/logger.js";
import { exportPageRepositorySchema, githubRepositoryNameSchema } from "../../shared/github-repository.js";
import { env } from "../config/env.js";
import { updateJobStatus } from "../services/job-status.js";
import { NonRetryableJobError, isNonRetryableJobError, userFacingJobError } from "../../shared/job-errors.js";
import { generateWebapp, isR2Configured } from "../services/webapp-generator.js";
import { createExportArtifact } from "../services/export-artifact.js";
import { createZipFromFiles } from "../services/zip-generator.js";
import { getLocalSinkDir, writeGeneratedFilesToLocalDir } from "../services/local-fs-sink.js";
import {
  rpcResponseToAppPage,
  serializeFullPageExport,
  type RpcFullPage,
} from "../../shared/page-adapter.js";
import { insertPageSnapshot } from "../../shared/page-snapshot.js";
import type { InMemoryFile, DiskFile } from "../../shared/types.js";

/** Payload handed to the push-to-github queue when a target repo is set. */
export interface PushToGitHubPayload {
  jobId: string;
  targetRepo: string;
  artifactKey: string;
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
    env.R2_MEDIA_BUCKET_PUBLIC_URL ??
    env.R2_PUBLIC_URL ??
    "https://media.socialdancecentral.com"
  );
}

// ── File streaming ────────────────────────────────────────────────────────────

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

/**
 * Stream a single InMemoryFile to R2 (or log path if R2 unavailable).
 * Returns the R2 key on success.
 */
async function uploadFileToR2(
  jobId: string,
  file: InMemoryFile,
): Promise<string> {
  const { PutObjectCommand } = await import("@aws-sdk/client-s3");

  const client = getR2Client(env.R2_ENDPOINT, env.R2_ACCESS_KEY, env.R2_SECRET_KEY);

  const key = `exports/${jobId}/${file.path}`;
  const body =
    file.encoding === "base64"
      ? Buffer.from(file.content, "base64")
      : Buffer.from(file.content, "utf8");

  await client.send(
    new PutObjectCommand({
      Bucket: env.R2_EXPORTS_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentTypeForPath(file.path),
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
  const { PutObjectCommand } = await import("@aws-sdk/client-s3");
  const { readFileSync } = await import("node:fs");

  const client = getR2Client(env.R2_ENDPOINT, env.R2_ACCESS_KEY, env.R2_SECRET_KEY);

  const key = `exports/${jobId}/${file.path}`;
  const body = readFileSync(file.diskPath);
  await client.send(
    new PutObjectCommand({
      Bucket: env.R2_EXPORTS_BUCKET,
      Key: key,
      Body: body,
      ContentType: contentTypeForPath(file.path),
    }),
  );

  return key;
}

// ── Main handler ──────────────────────────────────────────────────────────────

export async function handleGenerateExport(
  jobId: string,
  enqueuePushToGitHub?: EnqueuePushToGitHub,
): Promise<void> {
  getLogger().info("starting generate-export job");

  const exportDir = join(tmpdir(), `export-${jobId}`);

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
      // The Postgrest discriminated-union type says `jobErr` is non-null whenever
      // `jobRow` is null, but that is a type-level guarantee, not a runtime one —
      // a mocked/unusual client can resolve both as null. Guard defensively so a
      // missing row always throws NonRetryableJobError instead of a bare
      // TypeError (which `isNonRetryableJobError` would treat as retryable,
      // burning all 3 pg-boss attempts before dead-lettering).
      throw new NonRetryableJobError(
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
        `Export job not found: ${jobId}: ${jobErr?.message ?? "no row returned"}`,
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

    // A failed blog read must not publish a site with missing customer content.
    // Load every post once: the generated public site receives published rows,
    // while the GitHub recovery JSON includes drafts too, matching the Admin
    // tab's full-page download/import contract.
    const { data: blogRows, error: blogError } = await supabase.from("blog_posts")
      .select("*").eq("page_id", pageId);
    if (blogError) throw new Error("Could not load blog posts");
    const allBlogData = blogRows as Array<Record<string, unknown>>;
    const blogData = allBlogData.filter((post) => post.published === true);

    // 5. Create a temp export directory for media files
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

    const repositoryFiles = targetRepo
      ? [
          ...result.files,
          {
            path: "full-page.json",
            content: serializeFullPageExport(pageData, allBlogData),
            encoding: "utf8" as const,
          },
        ]
      : result.files;

    getLogger().info(
      { fileCount: result.files.length, mediaFileCount: result.mediaFiles.length },
      "generated files",
    );

    // 7. Sink the generated files.
    //    Precedence: local filesystem mock (EXPORT_LOCAL_DIR) → R2. Missing durable storage is an error.
    const uploadedKeys: string[] = [];
    const localSinkDir = getLocalSinkDir();
    let localSiteDir: string | undefined;

    if (localSinkDir) {
      // Local sink: mock R2 by writing the whole site to disk for inspection.
      localSiteDir = join(localSinkDir, jobId, "site");
      const written = writeGeneratedFilesToLocalDir(localSiteDir, repositoryFiles, result.mediaFiles);
      uploadedKeys.push(...repositoryFiles.map((f) => f.path));
      getLogger().info(
        { fileCount: written, dir: localSiteDir },
        "local sink: wrote files",
      );
    } else if (isR2Configured()) {
      getLogger().info({ fileCount: repositoryFiles.length }, "uploading files to R2");

      const BATCH_SIZE = 10;
      for (let i = 0; i < repositoryFiles.length; i += BATCH_SIZE) {
        const batch = repositoryFiles.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (file) => {
            try {
              const key = await uploadFileToR2(jobId, file);
              uploadedKeys.push(key);
            } catch (err) {
              getLogger().error({ err, path: file.path }, "failed to upload file");
              throw err;
            }
          }),
        );
      }

      if (result.mediaFiles.length > 0) {
        getLogger().info(
          { fileCount: result.mediaFiles.length },
          "uploading media files to R2",
        );
        for (let offset = 0; offset < result.mediaFiles.length; offset += BATCH_SIZE) {
          await Promise.all(result.mediaFiles.slice(offset, offset + BATCH_SIZE).map(async file => {
            const key = await uploadDiskFileToR2(jobId, file);
            uploadedKeys.push(key);
          }));
        }
      }

      getLogger().info({ fileCount: uploadedKeys.length }, "uploaded files to R2");
    } else {
      throw new Error("Export storage is not configured");
    }

    // 7b. Bundle the generated files into a downloadable site.zip on R2.
    //     Skipped silently when R2 is not configured (no public URL to serve).
    //     A zip failure does NOT fail the job (the site itself already uploaded
    //     successfully) but must not be swallowed either — record it in the
    //     manifest's errors so the missing download link is explainable instead
    //     of silently absent.
    let downloadUrl: string | undefined;
    const zipErrors: string[] = [];
    if (isR2Configured() && result.files.length > 0) {
      try {
        const zipKey = await createZipFromFiles(jobId, result.files, result.mediaFiles);
        if (zipKey) {
          downloadUrl = `${getR2PublicUrl()}/${zipKey}`;
          getLogger().info({ zipKey }, "created downloadable zip");
        } else {
          getLogger().info("skipped site.zip (inputs too large)");
          // Not a failure (the site itself already uploaded), but a silent skip here
          // leaves the owner with no download link and no explanation — record it.
          zipErrors.push(
            "Downloadable site.zip was skipped: export exceeds the in-memory zip size cap",
          );
        }
      } catch (err) {
        const zipErrMsg = err instanceof Error ? err.message : String(err);
        getLogger().error({ err }, "failed to create site.zip");
        zipErrors.push(`Failed to create downloadable site.zip: ${zipErrMsg}`);
      }
    }

    // 8. Update status → generated with manifest
    const manifest: Record<string, unknown> = {
      fileCount: result.files.length,
      mediaFileCount: result.mediaFiles.length,
      uploadedKeys,
      errors: [...(result.errors ?? []), ...zipErrors],
      ...(downloadUrl ? { downloadUrl } : {}),
      ...(localSiteDir ? { localSiteDir } : {}),
    };

    await updateJobStatus(jobId, "generated", { result: manifest });
    getLogger().info("job generated successfully");

    // 9. If a target repo is set, hand off to the push-to-github job.
    //    Otherwise `generated` is the terminal success state.
    if (targetRepo) {
      const artifactKey = await createExportArtifact(
        jobId,
        repositoryFiles,
        result.mediaFiles,
      );
      if (enqueuePushToGitHub) {
        // Reuse the worker's shared pg-boss pool (no per-job connection).
        await enqueuePushToGitHub({ jobId, targetRepo, artifactKey });
        getLogger().info(
          { targetRepo, artifactKey },
          "enqueued push-to-github",
        );
      } else {
        // No enqueue function injected (shouldn't happen in the worker runtime).
        // Fail loudly rather than silently dropping the repo hand-off.
        getLogger().error(
          { targetRepo },
          "job has target repo but no enqueue function was provided — push-to-github not enqueued",
        );
        throw new Error("Publish queue handoff is unavailable");
      }
    } else {
      // No repo: `generated` is the terminal SUCCESS state (the site is served
      // from R2). Snapshot exactly what shipped — the same assembled page fed to
      // the generator — into the published-version history (Phase 3, B1). A
      // snapshot failure must NOT fail an already-successful publish.
      try {
        const version = typeof pageData.version === "number" ? pageData.version : null;
        await insertPageSnapshot(supabase, {
          pageId,
          createdBy: userId,
          version,
          content: pageData,
        });
        getLogger().info({ pageId, version }, "recorded published-version snapshot");
      } catch (snapshotErr) {
        getLogger().error(
          { err: snapshotErr, pageId },
          "failed to record published-version snapshot (publish already succeeded)",
        );
      }
      getLogger().info("job has no target repo — done at generated");
    }
  } catch (error) {
    const permanent = isNonRetryableJobError(error);
    // Full detail goes to the logs and Sentry only; the persisted status carries
    // a generic, user-safe message (see userFacingJobError) so raw GitHub or
    // internal errors — repo names, page/job IDs, stack traces — never surface
    // to the site owner via GET /exports/:id.
    getLogger().error({ err: error, permanent }, "job failed");
    // Permanent (NonRetryableJobError: authz denied, page/job gone, repo not
    // configured, generation error) → `failed` now; the worker completes the
    // job without retry. Anything else → back to `queued` so the editor keeps
    // polling while pg-boss retries per queuePolicy; the dead-letter handler
    // writes the terminal `failed` once retries are exhausted. The status write
    // must never mask the original error (DB-down IS the transient case), so
    // its own failure is only logged.
    await updateJobStatus(jobId, permanent ? "failed" : "queued", { error: userFacingJobError(permanent) }).catch(
      (statusErr: unknown) => {
        getLogger().error({ err: statusErr }, "failed to record job failure");
      },
    );
    throw error;
  } finally {
    rmSync(exportDir, { recursive: true, force: true });
  }
}
