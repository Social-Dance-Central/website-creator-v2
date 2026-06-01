import { createClient } from "@supabase/supabase-js";
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { env } from "../config/env.js";
import { updateJobStatus } from "../services/job-status.js";
import { generateWebapp } from "../services/webapp-generator.js";
import {
  rpcResponseToAppPage,
  type DbSection,
  type RpcFullPage,
  type RpcPageRow,
  type RpcSectionEntry,
  type RpcSettingsRow,
  type RpcTranslationRow,
} from "../../shared/page-adapter.js";
import type { InMemoryFile, DiskFile } from "../../shared/types.js";
import type { ExportFile } from "../services/github-push.js";

// ── Supabase service client ───────────────────────────────────────────────────

function getSupabaseServiceClient() {
  const url = env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase service client not configured");
  return createClient(url, key);
}

// ── R2 availability check ─────────────────────────────────────────────────────

function isR2Available(): boolean {
  return !!(env.R2_ENDPOINT && env.R2_ACCESS_KEY && env.R2_SECRET_KEY);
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

export async function handleGenerateExport(jobId: string): Promise<void> {
  console.log(`[generate-export] Starting job: ${jobId}`);

  // 1. Update status → generating
  await updateJobStatus(jobId, "generating");

  try {
    const supabase = getSupabaseServiceClient();

    // 2. Fetch the export job row to get page_id
    const { data: jobRow, error: jobErr } = await supabase
      .from("export_jobs")
      .select("page_id, target_repo")
      .eq("id", jobId)
      .single();

    if (!jobRow) {
      throw new Error(`Export job not found: ${jobId}: ${jobErr.message}`);
    }

    const pageId = jobRow.page_id as string;
    const targetRepo = (jobRow.target_repo as string | null) ?? null;
    console.log(`[generate-export] Fetching page data for page: ${pageId}`);

    // 3. Assemble the full page (the same shape the editor's get_full_page RPC
    //    returns), then run it through the shared adapter (rpcResponseToAppPage).
    //    Primary path: the ungated, service-role-only `get_full_page_service`
    //    RPC, which single-sources the assembly SQL with `get_full_page`.
    //    Fallback: query the tables directly (used only if that RPC isn't
    //    deployed yet — the migration is applied manually). Either way the
    //    worker's service-role client bypasses RLS, so it gets all the data.
    type QueryResult<T> = { data: T | null; error: { message: string } | null };
    type SectionWithTranslations = DbSection & {
      section_translations?: RpcSectionEntry["translations"] | null;
    };

    let rpc: RpcFullPage;

    const svc = (await supabase.rpc("get_full_page_service", {
      p_page_id: pageId,
    })) as { data: unknown; error: { message: string } | null };

    if (!svc.error && svc.data) {
      // The RPC returns the full RpcFullPage shape directly. Blog data files are
      // generated from the separate published-blog fetch below, so keep
      // blog_posts empty here to match the fallback path's behaviour.
      rpc = { ...(svc.data as RpcFullPage), blog_posts: [] };
    } else {
      if (svc.error) {
        console.warn(
          `[generate-export] get_full_page_service unavailable (${svc.error.message}); falling back to direct table queries`,
        );
      }

      const [pageResult, settingsResult, sectionsResult, translationsResult] = await Promise.all([
        supabase.from("pages_v2").select("*").eq("id", pageId).single() as unknown as Promise<
          QueryResult<RpcPageRow>
        >,
        supabase
          .from("page_settings")
          .select("*")
          .eq("page_id", pageId)
          .maybeSingle() as unknown as Promise<QueryResult<Record<string, unknown>>>,
        supabase
          .from("sections")
          .select("*, section_translations(*)")
          .eq("page_id", pageId)
          .order("sort_order", { ascending: true }) as unknown as Promise<
          QueryResult<SectionWithTranslations[]>
        >,
        supabase
          .from("page_translations")
          .select("*")
          .eq("page_id", pageId) as unknown as Promise<QueryResult<RpcTranslationRow[]>>,
      ]);

      if (!pageResult.data) {
        const errMsg = pageResult.error ? `: ${pageResult.error.message}` : "";
        throw new Error(`Page not found: ${pageId}${errMsg}`);
      }

      // settings: drop password_hash, matching get_full_page's `- 'password_hash'`.
      let settings: RpcSettingsRow | null = null;
      if (settingsResult.data) {
        const rest = Object.fromEntries(
          Object.entries(settingsResult.data).filter(([k]) => k !== "password_hash"),
        );
        settings = rest as unknown as RpcSettingsRow;
      }

      // sections: split the nested section_translations off each row to match the
      // get_full_page shape `{ section: <row>, translations: [...] }`.
      const sections: RpcSectionEntry[] = (sectionsResult.data ?? []).map((row) => {
        const { section_translations, ...section } = row;
        return {
          section: section as unknown as DbSection,
          translations: section_translations ?? [],
        };
      });

      rpc = {
        page: pageResult.data,
        settings,
        sections,
        translations: translationsResult.data ?? [],
        blog_posts: [],
      };
    }

    const pageData: Record<string, unknown> = rpcResponseToAppPage(rpc);
    const sectionCount = (pageData.sections as unknown[] | undefined)?.length ?? 0;
    console.log(`[generate-export] Assembled page with ${sectionCount.toString()} sections`);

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
      console.warn(`[generate-export] Could not fetch blog posts for page ${pageId}`);
    }

    // 5. Create a temp export directory for media files
    const exportDir = join(tmpdir(), `export-${jobId}`);
    mkdirSync(exportDir, { recursive: true });

    // 6. Generate all webapp files
    console.log(`[generate-export] Generating webapp for job ${jobId}...`);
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

    console.log(
      `[generate-export] Generated ${result.files.length.toString()} files, ${result.mediaFiles.length.toString()} media files`,
    );

    // 7. Stream files to R2 (or log as /tmp fallback)
    const uploadedKeys: string[] = [];

    if (isR2Available()) {
      console.log(`[generate-export] Uploading ${result.files.length.toString()} files to R2...`);

      const BATCH_SIZE = 10;
      for (let i = 0; i < result.files.length; i += BATCH_SIZE) {
        const batch = result.files.slice(i, i + BATCH_SIZE);
        await Promise.all(
          batch.map(async (file) => {
            try {
              const key = await uploadFileToR2(jobId, file);
              uploadedKeys.push(key);
            } catch (err) {
              console.error(`[generate-export] Failed to upload ${file.path}:`, err);
            }
          }),
        );
      }

      if (result.mediaFiles.length > 0) {
        console.log(
          `[generate-export] Uploading ${result.mediaFiles.length.toString()} media files to R2...`,
        );
        await Promise.all(
          result.mediaFiles.map(async (file) => {
            try {
              const key = await uploadDiskFileToR2(jobId, file);
              uploadedKeys.push(key);
            } catch (err) {
              console.error(`[generate-export] Failed to upload media ${file.path}:`, err);
            }
          }),
        );
      }

      console.log(`[generate-export] Uploaded ${uploadedKeys.length.toString()} files to R2`);
    } else {
      console.log(
        `[generate-export] R2 not configured — files generated in memory (${result.files.length.toString()} files)`,
      );
      uploadedKeys.push(...result.files.map((f) => f.path));
    }

    // 8. Update status → generated with manifest
    const manifest: Record<string, unknown> = {
      fileCount: result.files.length,
      mediaFileCount: result.mediaFiles.length,
      uploadedKeys,
      errors: result.errors ?? [],
    };

    await updateJobStatus(jobId, "generated", { result: manifest });
    console.log(`[generate-export] Job ${jobId} generated successfully`);

    // 9. If a target repo is set, hand off to the push-to-github job.
    //    Otherwise `generated` is the terminal success state.
    if (targetRepo) {
      const files = toExportFiles(result.files, result.mediaFiles);
      const PgBoss = (await import("pg-boss")).default;
      const boss = new PgBoss({ connectionString: env.DATABASE_URL });
      await boss.start();
      // pg-boss v10 no longer auto-creates queues on send() (idempotent).
      await boss.createQueue("push-to-github");
      await boss.send("push-to-github", { jobId, targetRepo, files });
      await boss.stop();
      console.log(
        `[generate-export] Job ${jobId} enqueued push-to-github → ${targetRepo} (${files.length.toString()} files)`,
      );
    } else {
      console.log(`[generate-export] Job ${jobId} has no target repo — done at "generated"`);
    }
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    console.error(`[generate-export] Job ${jobId} failed:`, errMsg);
    await updateJobStatus(jobId, "failed", { error: errMsg });
  }
}
