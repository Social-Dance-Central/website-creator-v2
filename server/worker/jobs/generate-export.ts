import { createClient } from "@supabase/supabase-js";
import { mkdirSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DATA_PLANE_TIMEOUT_MS } from "../../shared/deadline.js";
import { getLogger } from "../../shared/logger.js";
import { exportPageRepositorySchema, githubRepositoryNameSchema } from "../../shared/github-repository.js";
import { env } from "../config/env.js";
import { updateJobStatus } from "../services/job-status.js";
import { NonRetryableJobError, isNonRetryableJobError, userFacingJobError } from "../../shared/job-errors.js";
import { generateWebapp } from "../services/webapp-generator.js";
import { getLocalSinkDir, writeGeneratedFilesToLocalDir } from "../services/local-fs-sink.js";
import { handlePushToGitHub } from "./push-to-github.js";
import { publishedBlogRowsNewestFirst } from "../../shared/blog-order.js";
import type { ExportFile } from "../services/export-file.js";
import { isR2Configured } from "../services/webapp-generator.js";
import { selfHealImageVariants } from "../services/variant-self-heal.js";
import type { MediaJob } from "../services/media-job-access.js";
import {
  rpcResponseToAppPage,
  serializeFullPageExport,
  type RpcFullPage,
} from "../../shared/page-adapter.js";

// ── Supabase service client ───────────────────────────────────────────────────

function getSupabaseServiceClient() {
  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");
  return createClient(url, key);
}

// 30s ceiling per Supabase call — mirrors server/collab/document-persistence.ts's
// (and projection.ts's) DATA_PLANE_TIMEOUT_MS (shared: server/shared/deadline.ts). Without it a stalled call never
// resolves; pg-boss's expireInSeconds (3600s) would then dispatch a SECOND
// concurrent generate-export for the same jobId (push is inline now, no
// singleton), flapping export_jobs.status. A timeout here throws a plain
// Error/AbortError, not NonRetryableJobError, so the catch below still treats
// it as transient and requeues rather than dead-lettering.

// The full-page assembly (get_full_page_service) is heavier than the small
// job-row/authz/blog reads above, and export is a background job (pg-boss
// expireInSeconds is 3600s), so it gets a longer ceiling. The RPC itself carries a
// server-side statement_timeout of 85s (see
// 20260929000000_full_page_service_skip_blog.sql) — kept just under this — so a
// genuinely slow assembly returns a clean server error before this AbortSignal
// fires, rather than orphaning a query on the DB.
const PAGE_ASSEMBLY_TIMEOUT_MS = 90_000;

// ── Media handling ────────────────────────────────────────────────────────────
// The R2/media single source of truth lives in webapp-generator.ts
// (isR2Configured / shouldEmbedMedia): when R2 is configured the generator does
// NOT embed media and the exported site keeps pointing at existing R2/CDN URLs,
// so `result.mediaFiles` is empty in production and only non-R2/local runs embed
// binary media into the pushed repo.

// ── Main handler ──────────────────────────────────────────────────────────────

export interface GenerateExportDeps {
  /**
   * Enqueues `generate-image-variants` jobs (wired to the worker's pg-boss in
   * index.ts). Unset → no variant self-heal (tests, scripts).
   */
  enqueueImageVariants?: (jobs: MediaJob[]) => Promise<void>;
}

export async function handleGenerateExport(
  jobId: string,
  deps: GenerateExportDeps = {},
): Promise<void> {
  getLogger().info("starting generate-export job");

  const exportDir = join(tmpdir(), `export-${jobId}`);

  // 1. Update status → generating
  await updateJobStatus(jobId, "generating");

  // Hoisted so the inline push (below, after the temp dir is cleaned) can see the
  // generation result. `pushFiles` is fully materialised in memory INSIDE the try
  // — including media bytes read off disk — so cleaning `exportDir` in `finally`
  // never races the push.
  let targetRepo: string | null = null;
  let pushFiles: ExportFile[] | null = null;
  // Started once generation succeeds, awaited after the push (never fails the job).
  let variantSelfHeal: Promise<unknown> = Promise.resolve();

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
      .abortSignal(AbortSignal.timeout(DATA_PLANE_TIMEOUT_MS))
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
    targetRepo = parsedTargetRepo ? parsedTargetRepo.data : null;
    if (!userId) {
      throw new NonRetryableJobError(`Export job ${jobId} is missing user_id`);
    }

    const { data: canEdit, error: authzError } = (await supabase.rpc("user_can_edit_page", {
      p_page_id: pageId,
      p_user_id: userId,
    }).abortSignal(AbortSignal.timeout(DATA_PLANE_TIMEOUT_MS))) as { data: boolean | null; error: { message: string } | null };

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
    }).abortSignal(AbortSignal.timeout(PAGE_ASSEMBLY_TIMEOUT_MS))) as { data: unknown; error: { message: string } | null };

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
      .select("*").eq("page_id", pageId).abortSignal(AbortSignal.timeout(DATA_PLANE_TIMEOUT_MS));
    if (blogError) throw new Error("Could not load blog posts");
    const allBlogData = blogRows as Array<Record<string, unknown>>;
    // Only published posts reach the public site, newest first (the listing, routes,
    // sitemap and llms.txt all follow this order).
    const blogData = publishedBlogRowsNewestFirst(allBlogData);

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

    // Images the published site will request variants of, but that never got
    // them (imported / scripted / a failed upload-time request): queue the
    // variant job now so they exist by the time the deploy is live.
    const { enqueueImageVariants } = deps;
    if (enqueueImageVariants && isR2Configured()) {
      variantSelfHeal = selfHealImageVariants({
        data: { pageData, blogData },
        pageId,
        userId,
        enqueue: enqueueImageVariants,
      }).catch((err: unknown) => {
        getLogger().warn({ err }, "variant self-heal failed (non-fatal)");
      });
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

    // 7. Optional local sink (EXPORT_LOCAL_DIR) writes the whole site to disk for
    //    dev inspection. Production keeps the files in memory and hands them
    //    straight to the inline push below — no R2 staging round-trip.
    const localSinkDir = getLocalSinkDir();
    let localSiteDir: string | undefined;
    if (localSinkDir) {
      localSiteDir = join(localSinkDir, jobId, "site");
      const written = writeGeneratedFilesToLocalDir(localSiteDir, repositoryFiles, result.mediaFiles);
      getLogger().info({ fileCount: written, dir: localSiteDir }, "local sink: wrote files");
    }

    if (targetRepo) {
      // Materialise the full push payload in memory NOW, while exportDir still
      // exists: text files (mapping InMemoryFile's "utf8" tag to ExportFile's
      // "utf-8") plus any embedded media read off disk as base64. In production
      // mediaFiles is empty (R2 keeps the URLs); it is only non-empty for
      // local/no-R2 runs that embed binary media into the repo.
      pushFiles = [
        ...repositoryFiles.map((f): ExportFile => ({
          path: f.path,
          content: f.content,
          encoding: f.encoding === "base64" ? "base64" : "utf-8",
        })),
        ...result.mediaFiles.map((m): ExportFile => ({
          path: m.path,
          content: readFileSync(m.diskPath).toString("base64"),
          encoding: "base64",
        })),
      ];
      getLogger().info({ fileCount: pushFiles.length }, "generated files ready for push");
    } else {
      // No target repo → `generated` is the terminal success state.
      const manifest: Record<string, unknown> = {
        fileCount: result.files.length,
        mediaFileCount: result.mediaFiles.length,
        errors: result.errors ?? [],
        ...(localSiteDir ? { localSiteDir } : {}),
      };
      await updateJobStatus(jobId, "generated", { result: manifest });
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

  // 8. Generation succeeded. When a repo is targeted, push in-process — the files
  //    never round-trip through R2. handlePushToGitHub owns the pushing→done and
  //    failure status transitions plus its own user-safe error messages (e.g. the
  //    public-repo block), so it runs OUTSIDE the try above to avoid the
  //    generation catch clobbering them. A push failure propagates so pg-boss
  //    retries the whole job — regenerating from the DB is cheap and idempotent.
  if (targetRepo && pushFiles) {
    await handlePushToGitHub(jobId, targetRepo, pushFiles);
  }
  await variantSelfHeal;
}
