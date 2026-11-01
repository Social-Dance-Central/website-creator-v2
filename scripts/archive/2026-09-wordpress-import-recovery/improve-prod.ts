// ARCHIVED one-off recovery script for the Terra Livre WordPress import (see scripts/archive/README.md).
// Added 2026-09-23 (#520). Applied to the Terra Livre page; the importer itself stays in scripts/wordpress-import/.
// Safe to re-run: yes (idempotent; dry-run by default, --apply writes). Excluded from lint, knip and tsconfig.
/**
 * @file scripts/archive/2026-09-wordpress-import-recovery/improve-prod.ts
 * @description In-place improver for an ALREADY-SEEDED Terra Livre page (keeps the
 * same pageId — no re-seed). Two fixes, both idempotent:
 *   1. BRANDING — sets the Terra Livre logo/favicon/hero banner and drops the
 *      "Powered by Social Dance Central" footer badge (the SDC defaults the seed left).
 *   2. MEDIA → R2 — downloads every external terralivreresort.com image/PDF into R2
 *      (server-side, so it works even where the WP host is blocked, e.g. the Spain
 *      Cloudflare/LaLiga block) and rewrites every reference to the CDN URL. Fixes
 *      the "missing images" — external hosts are blocked by prod CSP / the CF block.
 *
 * Reuses the tested round-trip: get_full_page_service → rpcResponseToAppPage → (mutate)
 * → appPageToDbWrites → save_full_page_service. Blog-post bodies are migrated + updated too.
 *
 * Env (PROD): VITE_SUPABASE_URL/SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY, and (for the
 * media step) R2_ENDPOINT / R2_ACCESS_KEY / R2_SECRET_KEY / R2_MEDIA_BUCKET /
 * R2_MEDIA_BUCKET_PUBLIC_URL. If R2 is unset, does BRANDING ONLY (migrate media via the
 * editor's Advanced → Media Migration panel instead).
 *
 * Usage:
 *   set -a && . ./.env.prod && set +a
 *   tsx scripts/archive/2026-09-wordpress-import-recovery/improve-prod.ts <pageId>            # dry-run (default)
 *   tsx scripts/archive/2026-09-wordpress-import-recovery/improve-prod.ts <pageId> --apply    # write
 */
import { createClient } from "@supabase/supabase-js";
import { rpcResponseToAppPage } from "../../../server/shared/page-adapter.js";
import { appPageToDbWrites } from "../../../server/shared/save-full-page-payload.js";
import { collectUploadUrls, migrateReferencedMedia, rewriteUrls, isR2MediaConfigured } from "../../wordpress-import/media-r2.js";
import { BRAND } from "../../wordpress-import/build-site.mjs";

const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || process.env.API_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SERVICE_ROLE_KEY;
const pageId = process.argv[2];
const APPLY = process.argv.includes("--apply");

if (!url || !key || !pageId) {
  console.error("Usage: tsx improve-prod.ts <pageId> [--apply]  (needs SUPABASE URL + service-role key in env)");
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false } });

async function main() {
  console.log(`Improve page ${pageId} — ${APPLY ? "APPLY" : "DRY-RUN"}`);

  const { data: resp, error } = await supabase.rpc("get_full_page_service", { p_page_id: pageId });
  if (error) throw new Error(`get_full_page_service: ${error.message}`);
  const appPage = rpcResponseToAppPage(resp) as Record<string, unknown>;
  console.log(`  loaded ${(appPage.sections as unknown[]).length} sections`);

  // 1) Branding + title. `title` feeds the editor header (hero_content.title →
  // page.title); set it explicitly so a page seeded/hydrated without one stops
  // showing "Untitled".
  Object.assign(appPage, {
    title: "Terra Livre Resort",
    tagline: "Resort de ocio y vacaciones en Talavera de la Reina",
    logo: BRAND.logo,
    logo_alt: "Terra Livre Resort",
    favicon: BRAND.favicon,
    show_footer_branding: false,
    business_name: "Terra Livre Resort",
    hero_image: BRAND.heroImage,
    hero_image_alt: "Terra Livre Resort - Ocio en Talavera de la Reina",
    show_hero_logo: false,
    show_hero_title: false,
    show_hero_tagline: false,
    seo_image: BRAND.heroImage,
  });
  console.log("  branding set (logo, favicon, hero banner, footer badge off)");

  // 2) Media → R2 (page + blog bodies).
  const { data: posts } = await supabase.from("blog_posts").select("id,content").eq("page_id", pageId);
  let mediaMap: Record<string, string> = {};
  if (isR2MediaConfigured()) {
    const referenced = collectUploadUrls([
      JSON.stringify(appPage),
      ...(posts ?? []).map((p) => p.content || ""),
    ]);
    if (referenced.size) {
      const { map, migrated, errors } = await migrateReferencedMedia(pageId as string, referenced);
      mediaMap = map;
      if (errors.length) console.warn(`  ${errors.length} R2 errors:\n   ${errors.slice(0, 6).join("\n   ")}`);
      console.log(`  migrated ${migrated} originals (${Object.keys(map).length} refs)`);
    }
    // Rewrite page (branding + section content) via a full JSON pass.
    Object.assign(appPage, JSON.parse(rewriteUrls(JSON.stringify(appPage), mediaMap)));
  } else {
    console.warn("  R2 not configured → BRANDING ONLY. Migrate images via the editor's " +
      "Advanced → Media Migration panel (it also picks up the new branding URLs).");
  }

  if (!APPLY) {
    console.log("\nDRY-RUN — re-run with --apply to write. Nothing changed.");
    return;
  }

  // 3) Save the page (branding + rewritten sections) via the authoritative RPC.
  const writes = appPageToDbWrites(appPage);
  const { error: saveErr } = await supabase.rpc("save_full_page_service", {
    p_page_id: pageId,
    p_page: writes.page,
    p_settings: writes.settings,
    p_sections: writes.sections,
    p_translations: writes.translations,
    p_deletions: {},
  });
  if (saveErr) throw new Error(`save_full_page_service: ${saveErr.message}`);
  console.log(`  saved page (${writes.sections.length} sections)`);

  // 3b) CRITICAL: the collab Y.Doc is authoritative once a page_ydoc row exists —
  // loadOrHydrateYDoc returns it verbatim with NO re-hydrate (document-persistence.ts:263),
  // so the normalized-table writes above would never surface in the editor. Deactivate
  // the collaboration doc (active=false, epoch++) — the operator rollback primitive — so
  // the next open re-hydrates from the corrected tables and re-activates
  // (document-persistence.ts:288). P0002 = "no active doc" (never opened / already reset):
  // benign, ignore. Close the editor tab BEFORE running so a live session can't re-persist
  // the stale doc after this.
  const { data: drainedEpoch, error: deErr } = await supabase.rpc("deactivate_page_collaboration", {
    p_page_id: pageId,
  });
  if (deErr) {
    // P0002 is the RPC's "no active collaboration document" signal (idle page). Prefer the
    // stable error CODE; fall back to the message text for older PostgREST error shapes.
    if (deErr.code === "P0002" || /no active collaboration/i.test(deErr.message)) {
      // P0002 — no active doc (never opened / already reset). Nothing to drain: the
      // editor will hydrate the corrected rows fresh on next open. Fully safe.
      console.log(`  no active collab session — editor will hydrate corrected data on next open`);
    } else {
      console.warn(`  deactivate_page_collaboration failed (${deErr.message}) — reset the Y.Doc manually`);
    }
  } else {
    // A new epoch came back ⇒ we drained a LIVE session. deactivate discards whatever was
    // unflushed in that room's Y.Doc, so surface it instead of dropping edits silently.
    console.warn(
      `  ⚠ drained a LIVE collab session (authority epoch → ${String(drainedEpoch)}) — any UNSAVED edits ` +
        `open in an editor tab were discarded. Reopen the editor to load the corrected data.`,
    );
  }

  // 4) Update blog-post bodies with rewritten media (if any changed).
  if (Object.keys(mediaMap).length && posts?.length) {
    for (const p of posts) {
      const next = rewriteUrls(p.content || "", mediaMap);
      if (next !== p.content) await supabase.from("blog_posts").update({ content: next }).eq("id", p.id);
    }
    console.log(`  updated ${posts.length} blog-post bodies`);
  }
  console.log("\n✓ Done. CLOSE the editor tab and REOPEN it — the Y.Doc re-hydrates from" +
    "\n  the corrected data, so title + branding + images should now be right.");
}

main().catch((e) => {
  console.error("IMPROVE FAILED:", e.message);
  process.exit(1);
});
