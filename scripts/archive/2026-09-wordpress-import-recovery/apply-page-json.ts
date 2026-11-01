// ARCHIVED one-off recovery script for the Terra Livre WordPress import (see scripts/archive/README.md).
// Added 2026-09-24 (#524). Applied to the Terra Livre page; the importer itself stays in scripts/wordpress-import/.
// Safe to re-run: no (writes a page; dry-run by default, --apply writes). Excluded from lint, knip and tsconfig.
/**
 * @file scripts/archive/2026-09-wordpress-import-recovery/apply-page-json.ts
 * @description Save a `full-page-v2` export INTO an existing page via the authoritative
 * writer — for when the editor's interactive import wedged ("Not saved — retrying") on a
 * large page. Bypasses the collab Y.Doc/websocket: migrates media → R2, rewrites URLs,
 * writes sections via save_full_page_service, upserts blog posts, and resets the collab
 * doc so the editor re-hydrates the saved rows on next open.
 *
 *   railway run -s worker -- npx tsx scripts/archive/2026-09-wordpress-import-recovery/apply-page-json.ts <file.json> <pageId> [--apply]
 *
 * Dry-run by default (validates + reports). --apply writes. The target page row must
 * already exist (it does not create pages_v2).
 */
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { appPageToDbWrites } from "../../../server/shared/save-full-page-payload.js";
import { collectUploadUrls, migrateReferencedMedia, rewriteUrls, isR2MediaConfigured } from "../../wordpress-import/media-r2.js";

const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || process.env.API_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SERVICE_ROLE_KEY;
const file = process.argv[2];
const pageId = process.argv[3];
const APPLY = process.argv.includes("--apply");

if (!url || !key || !file || !pageId) {
  console.error("Usage: tsx apply-page-json.ts <file.json> <pageId> [--apply]");
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false } });

/** Coerce an exported blog post to the blog_posts NOT-NULL contract. */
function normBlogPost(p: Record<string, unknown>, pid: string) {
  return {
    id: p.id,
    page_id: pid,
    slug: p.slug,
    title: p.title ?? "",
    content: p.content ?? "",
    excerpt: p.excerpt ?? "",
    featured_image: p.featured_image ?? null,
    featured_image_alt: p.featured_image_alt ?? null,
    author: p.author ?? "Terra Livre Resort",
    seo_title: p.seo_title ?? null,
    seo_description: p.seo_description ?? null,
    focus_keyword: p.focus_keyword ?? null,
    published: p.published ?? true,
    published_at: p.published_at ?? null,
    tags: Array.isArray(p.tags) ? p.tags : [],
  };
}

async function main() {
  const raw = JSON.parse(readFileSync(file, "utf8"));
  const page = (raw.page ?? raw) as Record<string, unknown>;
  let posts = (raw.blogPosts ?? []) as Record<string, unknown>[];
  page.id = pageId;

  const { data: existing, error: exErr } = await supabase
    .from("pages_v2").select("id, owner_id, slug").eq("id", pageId).maybeSingle();
  if (exErr) throw new Error(exErr.message);
  if (!existing) throw new Error(`page ${pageId} does not exist — create it first`);

  const sectionCount = (page.sections as unknown[] | undefined)?.length ?? 0;
  console.log(`Apply ${file}`);
  console.log(`  → page ${pageId} (slug ${existing.slug}) — ${APPLY ? "APPLY" : "DRY-RUN"}`);
  console.log(`  sections: ${sectionCount} | blog posts: ${posts.length} | title: ${page.title ?? "?"}`);

  // Media → R2 (so images resolve; the WP host is CSP/geo-blocked).
  if (isR2MediaConfigured()) {
    const referenced = collectUploadUrls([JSON.stringify(page), ...posts.map((p) => String(p.content ?? ""))]);
    if (referenced.size) {
      if (!APPLY) {
        console.log(`  media: ${referenced.size} external refs would migrate → R2`);
      } else {
        const { map, migrated, errors } = await migrateReferencedMedia(pageId, referenced);
        if (errors.length) console.warn(`  ${errors.length} R2 errors:\n   ${errors.slice(0, 6).join("\n   ")}`);
        Object.assign(page, JSON.parse(rewriteUrls(JSON.stringify(page), map)));
        posts = posts.map((p) => ({ ...p, content: rewriteUrls(String(p.content ?? ""), map) }));
        console.log(`  media: migrated ${migrated} originals (${Object.keys(map).length} refs) → R2`);
      }
    }
  } else {
    console.log("  media: R2 not configured — keeping original URLs");
  }

  const writes = appPageToDbWrites(page);
  console.log(`  payload: ${writes.sections.length} db sections`);

  if (!APPLY) {
    console.log("\nDRY-RUN — re-run with --apply to write.");
    return;
  }

  const { data: version, error: saveErr } = await supabase.rpc("save_full_page_service", {
    p_page_id: pageId,
    p_page: writes.page,
    p_settings: writes.settings,
    p_sections: writes.sections,
    p_translations: writes.translations,
    p_deletions: {},
  });
  if (saveErr) {
    const e = saveErr as { code?: string; message: string };
    throw new Error(`save_full_page_service REJECTED — code ${e.code ?? "?"}: ${e.message}`);
  }
  console.log(`  ✓ saved ${writes.sections.length} sections (version ${String(version)})`);

  if (posts.length) {
    const rows = posts.map((p) => normBlogPost(p, pageId));
    const { error: bpErr } = await supabase.from("blog_posts").upsert(rows, { onConflict: "id" });
    if (bpErr) throw new Error(`blog_posts upsert failed: ${bpErr.message}`);
    console.log(`  ✓ upserted ${rows.length} blog posts`);
  }

  const { data: epoch, error: deErr } = await supabase.rpc("deactivate_page_collaboration", { p_page_id: pageId });
  if (deErr && !/no active collaboration/i.test(deErr.message) && deErr.code !== "P0002") {
    console.warn(`  collab reset failed (${deErr.message}) — reset the Y.Doc manually`);
  } else if (deErr) {
    console.log("  collab: no active session — editor hydrates saved rows on next open");
  } else {
    console.log(`  ✓ reset collab Y.Doc (epoch → ${String(epoch)}) — CLOSE + REOPEN the editor tab`);
  }
  console.log("\n✓ Done.");
}

main().catch((e) => { console.error("APPLY FAILED:", e.message); process.exit(1); });
