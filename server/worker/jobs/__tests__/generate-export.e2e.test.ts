// @vitest-environment node
vi.mock("../../../shared/safe-download.js", () => ({ safeFetch: (url: string, options?: RequestInit) => fetch(url, options) }));
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { existsSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { makeSupabaseClient } from "../../../test/supabase-mock.js";
import type {
  RpcFullPage,
  RpcSectionEntry,
  DbSection,
} from "../../../shared/page-adapter.js";

/**
 * REAL end-to-end export test. Unlike generate-export.test.ts (which mocks
 * generateWebapp, the page-adapter, and the S3 client), this test runs the REAL
 * transform → serialize → sink chain and asserts on-disk output. The ONLY thing
 * mocked is the external Supabase boundary (plus job-status, to capture the final
 * manifest, and env, to inject fake Supabase creds while leaving R2 unset).
 *
 * With R2 unavailable AND EXPORT_LOCAL_DIR set, the sink writes the generated
 * site to disk, so the section-drop guard can read pageData.ts back off disk.
 */

// ── Hoisted mocks (vi.hoisted runs before imports) ───────────────────────────

// Env: real Supabase creds, R2 UNSET (so R2 is not "available"), no DATABASE_URL.
const { envMock } = vi.hoisted(() => ({
  envMock: {
    VITE_SUPABASE_URL: "https://test.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "svc-key",
    R2_ENDPOINT: undefined as string | undefined,
    R2_ACCESS_KEY: undefined as string | undefined,
    R2_SECRET_KEY: undefined as string | undefined,
    R2_EXPORTS_BUCKET: undefined as string | undefined,
    DATABASE_URL: undefined as string | undefined,
  } as Record<string, string | undefined>,
}));

const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));
const { updateJobStatusMock } = vi.hoisted(() => ({ updateJobStatusMock: vi.fn() }));

// Mock ONLY the external boundaries. Everything else (page-adapter,
// webapp-generator, file-collector, the sink, node:fs) runs REAL.
vi.mock("../../../worker/config/env.js", () => ({ env: envMock }));
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));
vi.mock("../../services/job-status.js", () => ({ updateJobStatus: updateJobStatusMock }));

import { handleGenerateExport } from "../generate-export.js";

// ── Fixture: a realistic RpcFullPage with several populated sections ──────────

const PAGE_ID = "11111111-1111-4111-8111-111111111111";
const OWNER_ID = "22222222-2222-4222-8222-222222222222";

/**
 * `makeSupabaseClient().rpc` resolves directly, but generate-export.ts chains
 * `.rpc(...).abortSignal(...)` (DATA_PLANE_TIMEOUT_MS). Wrap it so both shapes
 * work from one client (mirrors server/web/routes/__tests__/exports.test.ts's
 * `makeClient`).
 */
function withAbortableRpc(
  client: ReturnType<typeof makeSupabaseClient>,
  rpcResult: { data: unknown; error: unknown },
): ReturnType<typeof makeSupabaseClient> {
  client.rpc.mockReturnValue({ abortSignal: vi.fn().mockResolvedValue(rpcResult) });
  return client;
}

// Unique markers embedded in each section's content so we can prove — by reading
// the generated pageData.ts off disk — that every input section survived the
// real adapter → generator → sink round-trip.
const SECTION_MARKERS = [
  "E2E_MARKER_HERO_TEXT",
  "E2E_MARKER_FEATURES",
  "E2E_MARKER_TESTIMONIALS",
  "E2E_MARKER_CTA_BANNER",
] as const;

function makeSection(
  id: string,
  type: string,
  layout: string,
  sortOrder: number,
  marker: string,
): RpcSectionEntry {
  const section: DbSection = {
    id,
    page_id: PAGE_ID,
    type,
    layout,
    sort_order: sortOrder,
    visible: true,
    label: `Section ${sortOrder.toString()}`,
    description: null,
    bg_type: "default",
    bg_value: null,
    content: {
      title: `${marker} title`,
      subtitle: `${marker} subtitle`,
      body: `Body copy for ${marker}.`,
    },
    design: {},
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
  return { section, translations: [] };
}

function makeFullPage(): RpcFullPage {
  const sections: RpcSectionEntry[] = [
    makeSection("aaaaaaaa-0000-4000-8000-000000000001", "text", "full", 0, SECTION_MARKERS[0]),
    makeSection("bbbbbbbb-0000-4000-8000-000000000002", "features", "card-third", 1, SECTION_MARKERS[1]),
    makeSection("cccccccc-0000-4000-8000-000000000003", "testimonials", "full", 2, SECTION_MARKERS[2]),
    makeSection("dddddddd-0000-4000-8000-000000000004", "cta", "full", 3, SECTION_MARKERS[3]),
  ];

  return {
    page: {
      id: PAGE_ID,
      owner_id: OWNER_ID,
      slug: "e2e-test-site",
      status: "published",
      default_locale: "en",
      hero_layout: "centered",
      hero_content: {
        title: "E2E Export Test Site",
        tagline: "Proving the real export pipeline end-to-end",
        location_text: "Test City",
        show_hero_scroll_indicator: true,
      },
      nav_mode: "scroll",
      nav_links: [],
      social_links: [],
      custom_css: null,
      custom_head_html: null,
      published_at: "2026-01-01T00:00:00.000Z",
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
      theme_id: null,
    },
    settings: {
      meta_title: "E2E Export Test Site",
      meta_description: "A site generated by the real export pipeline in a test.",
      og_image_url: null,
      google_analytics_id: null,
      custom_domain: null,
      settings: {
        font_heading: "Inter",
        font_body: "Inter",
        canonical_url: "https://e2e-test-site.example.com",
        business_name: "E2E Test Business",
      },
    },
    sections,
    translations: [],
    blog_posts: [],
  };
}

// ── Local sink temp dir (per-test) ───────────────────────────────────────────

let sinkDir: string;

beforeEach(() => {
  vi.clearAllMocks();
  updateJobStatusMock.mockResolvedValue(undefined);

  // getLocalSinkDir() reads process.env.EXPORT_LOCAL_DIR directly.
  sinkDir = join(tmpdir(), `omc-export-e2e-${Date.now().toString()}-${Math.random().toString(36).slice(2)}`);
  process.env.EXPORT_LOCAL_DIR = sinkDir;
});

afterEach(() => {
  delete process.env.EXPORT_LOCAL_DIR;
  try {
    rmSync(sinkDir, { recursive: true, force: true });
  } catch {
    /* best-effort cleanup */
  }
});

/** Recursively find a file by its basename under `dir`. */
function findFile(dir: string, basename: string): string | null {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findFile(full, basename);
      if (found) return found;
    } else if (entry.name === basename) {
      return full;
    }
  }
  return null;
}

// ── Test ─────────────────────────────────────────────────────────────────────

describe("handleGenerateExport: REAL end-to-end (adapter → generator → local sink)", () => {
  it("runs the full pipeline and writes a site that preserves every section", async () => {
    const jobId = "e2e-real-job-1";
    const fullPage = makeFullPage();

    createClientMock.mockReturnValue(
      withAbortableRpc(
        makeSupabaseClient({
          tableResults: {
            // export_jobs row → page_id, owner user_id (tenant scope), no target
            // repo (so `generated` is terminal).
            export_jobs: {
              data: { page_id: PAGE_ID, target_repo: null, user_id: OWNER_ID },
              error: null,
            },
            // published blog fetch → none.
            blog_posts: { data: [], error: null },
          },
        }),
        // get_full_page_service RPC → the realistic full-page payload.
        { data: fullPage, error: null },
      ),
    );

    // target_repo is null → no enqueue callback needed; `generated` is terminal.
    await handleGenerateExport(jobId);

    // ── Assert: reached "generated" (surface the error if it failed) ──────────
    const calls = updateJobStatusMock.mock.calls;
    const lastCall = calls[calls.length - 1];
    const finalStatus = lastCall?.[1] as string | undefined;
    const finalPayload = lastCall?.[2] as
      | { error?: string; result?: Record<string, unknown> }
      | undefined;

    expect(
      finalStatus,
      `expected "generated" but got "${finalStatus ?? "undefined"}": ${finalPayload?.error ?? "(no error message)"}`,
    ).toBe("generated");

    // ── Assert: manifest shape ────────────────────────────────────────────────
    const manifest = finalPayload?.result;
    expect(manifest).toBeDefined();
    expect(manifest?.fileCount as number).toBeGreaterThan(0);
    expect(manifest?.localSiteDir).toBeDefined();

    const siteDir = manifest?.localSiteDir as string;
    expect(siteDir).toBe(join(sinkDir, jobId, "site"));

    // ── Assert: core on-disk artifacts exist (light smoke set) ────────────────
    expect(existsSync(join(siteDir, "index.html"))).toBe(true);
    expect(findFile(siteDir, "sitemap.xml")).not.toBeNull();

    // ── Assert: pageData.ts exists and preserved EVERY section (drop guard) ───
    const pageDataPath = findFile(siteDir, "pageData.ts");
    expect(pageDataPath, "generated pageData.ts not found under site dir").not.toBeNull();

    const pageDataContent = readFileSync(pageDataPath as string, "utf8");
    for (const entry of fullPage.sections) {
      expect(
        pageDataContent.includes(entry.section.id),
        `pageData.ts is missing section id ${entry.section.id}`,
      ).toBe(true);
    }
    for (const marker of SECTION_MARKERS) {
      expect(
        pageDataContent.includes(marker),
        `pageData.ts is missing section marker ${marker}`,
      ).toBe(true);
    }

    // A core data file (blogData.ts) also exists.
    expect(findFile(siteDir, "blogData.ts")).not.toBeNull();
  });
});


it("publishes a complete 1,000-image gallery through the real generator and local GitHub sink", async () => {
  const jobId = "gallery-1000";
  const images = Array.from({ length: 1000 }, (_, i) => ({
    url: `https://media.example.com/gallery/${String(i)}.jpg`, caption: `Photo ${String(i)}`, altText: `Alt ${String(i)}`,
  }));
  const fullPage = makeFullPage();
  const gallery = makeSection("aaaaaaaa-0000-4000-8000-000000000005", "enhanced_gallery", "full-width", 0, "gallery");
  gallery.section.content = { enhancedGalleryImages: images, enhancedGalleryLayout: "grid" };
  fullPage.sections = [gallery];
  Object.assign(fullPage.page, { github_repo_name: "gallery-site" });
  createClientMock.mockReturnValue(withAbortableRpc(
    makeSupabaseClient({
      tableResults: {
        export_jobs: { data: { page_id: PAGE_ID, target_repo: "gallery-site", user_id: OWNER_ID }, error: null },
        blog_posts: { data: [], error: null },
      },
    }),
    { data: fullPage, error: null },
  ));
  // Stub only the remote image transport; collection, download-to-disk,
  // URL rewriting, serialization, and both filesystem sinks are real.
  const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) =>
    new Response(init?.method === "HEAD" ? null : new Uint8Array([255, 216, 255, 217]), { headers: { "content-type": "image/jpeg" } }),
  );
  try {
    // generate-export now pushes in-process (no R2 round-trip): the real
    // handlePushToGitHub runs inline and, with EXPORT_LOCAL_DIR set, writes the
    // repo to disk. The single job drives the status all the way to "done".
    await handleGenerateExport(jobId);
    expect(updateJobStatusMock.mock.lastCall?.[1]).toBe("done");
    const repoDir = join(sinkDir, jobId, "github", "gallery-site");
    const fullPagePath = join(repoDir, "full-page.json");
    expect(existsSync(fullPagePath)).toBe(true);
    const fullPagePayload = JSON.parse(readFileSync(fullPagePath, "utf8")) as {
      kind: string;
      version: number;
      page: { sections: unknown[] };
      blogPosts: unknown[];
    };
    expect(fullPagePayload).toMatchObject({ kind: "full-page-v2", version: 1 });
    expect(fullPagePayload.page.sections).toHaveLength(1);
    expect(fullPagePayload.blogPosts).toEqual([]);
    const dataPath = findFile(repoDir, "pageData.ts");
    expect(dataPath).not.toBeNull();
    const dataText = readFileSync(dataPath!, "utf8");
    const json = dataText.slice(dataText.indexOf("= ") + 2, dataText.lastIndexOf(" as Page;"));
    const page = JSON.parse(json) as { sections: { content: { enhancedGalleryImages: typeof images } }[] };
    const published = page.sections[0]!.content.enhancedGalleryImages;
    expect(published).toHaveLength(1000);
    expect(published.map((image) => image.caption)).toEqual(images.map((image) => image.caption));
    expect(published.map((image) => image.altText)).toEqual(images.map((image) => image.altText));
    for (const image of published) {
      expect(image.url).toMatch(/^\/media\//);
      expect(existsSync(join(repoDir, "public", image.url))).toBe(true);
    }
    expect(readdirSync(join(repoDir, "public", "media")).filter((name) => name.endsWith(".jpg"))).toHaveLength(1000);
  } finally {
    fetchMock.mockRestore();
    rmSync(join(tmpdir(), `export-${jobId}`), { recursive: true, force: true });
  }
}, 20_000);
