/**
 * @file scripts/wordpress-import/seed.ts
 * @description Phase 4: seed the assembled Terra Livre page into a Supabase stack
 * with the SERVICE-ROLE key (mirrors what the clone_page RPC does): create the
 * pages_v2 row, then write sections/settings/translations via the authoritative
 * `save_full_page_service` RPC (payload built by the canonical `appPageToDbWrites`),
 * then upsert blog_posts. Leaves `page_ydoc` ABSENT so the editor hydrates the
 * Y.Doc from these normalized rows on first open.
 *
 * Env (any of these name pairs; local `supabase status -o env` uses the first):
 *   API_URL / SERVICE_ROLE_KEY            (supabase status)
 *   VITE_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY
 *
 * Usage (local):
 *   eval "$(supabase status -o env | sed 's/^/export /')" \
 *     && tsx scripts/wordpress-import/seed.ts [owner-email]
 *
 * Safe to re-run: replaces any existing page owned by the admin with slug
 * "terralivreresort" (deletes it first — cascades sections/posts).
 */
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
// tsx resolves the `.js` specifier to the `.ts` source; this is the SAME mapping
// the collab projection uses, so seeded rows match editor-saved rows byte-for-byte.
import { appPageToDbWrites } from "../../server/shared/save-full-page-payload.js";
import { buildBlogPosts } from "./blog-posts.mjs";
import { collectUploadUrls, migrateReferencedMedia, rewriteUrls, isR2MediaConfigured } from "./media-r2.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..", "..");
const PAGE_JSON = resolve(ROOT, ".context/terralivre/site.page.json");
const MODEL_JSON = resolve(ROOT, ".context/terralivre/model.json");

const url = process.env.API_URL || process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const key = process.env.SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const ownerEmail = process.argv[2] || process.env.SEED_EMAIL || "rodrigo@rodrigomompo.com";

if (!url || !key) {
  console.error(
    "Missing Supabase URL / service-role key. For local:\n" +
      '  eval "$(supabase status -o env | sed \'s/^/export /\')" && tsx scripts/wordpress-import/seed.ts',
  );
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });

async function ensureAdminUser(email: string): Promise<string> {
  // Look up by email (paged); create if missing (first pages_v2 insert grants admin).
  const { data: list } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const existing = list?.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
  if (existing) return existing.id;
  const { data: created, error } = await supabase.auth.admin.createUser({
    email,
    email_confirm: true,
  });
  if (error || !created?.user) throw new Error(`could not create user ${email}: ${error?.message}`);
  return created.user.id;
}

async function main() {
  const page = JSON.parse(readFileSync(PAGE_JSON, "utf8"));
  const model = JSON.parse(readFileSync(MODEL_JSON, "utf8"));

  const ownerId = await ensureAdminUser(ownerEmail);
  page.owner_id = ownerId;
  console.log(`→ owner ${ownerEmail} = ${ownerId}`);

  // Replace any prior import (idempotent). Cascades sections + blog_posts.
  const { data: prior } = await supabase
    .from("pages_v2")
    .select("id")
    .eq("owner_id", ownerId)
    .eq("slug", page.slug);
  for (const row of prior ?? []) {
    await supabase.from("pages_v2").delete().eq("id", row.id);
    console.log(`  removed prior page ${row.id}`);
  }

  const pageId = page.id as string;
  let posts = buildBlogPosts(model, pageId);

  // 0) Media → R2 BEFORE seeding, so the seeded page carries CDN URLs from the start.
  //    This is what makes the collab-doc reset (improve-prod's deactivate step)
  //    unnecessary: the page is correct on FIRST open — nothing to patch after the fact.
  //    (No-op if R2 isn't configured: the page seeds with original WP URLs, and images
  //    can be migrated later via the editor's Media Migration panel.)
  if (isR2MediaConfigured()) {
    const referenced = collectUploadUrls([JSON.stringify(page), ...posts.map((p) => p.content)]);
    if (referenced.size) {
      const { map, migrated, errors } = await migrateReferencedMedia(pageId, referenced);
      if (errors.length) console.warn(`  ${errors.length} R2 errors:\n   ${errors.slice(0, 6).join("\n   ")}`);
      Object.assign(page, JSON.parse(rewriteUrls(JSON.stringify(page), map)));
      posts = posts.map((p) => ({ ...p, content: rewriteUrls(p.content, map) }));
      console.log(`  migrated ${migrated} media originals → R2 (${Object.keys(map).length} refs rewritten)`);
    }
  } else {
    console.log("  (R2 not configured — seeding original WP media URLs; migrate later via the editor panel)");
  }

  // 1) Create the pages_v2 row (must exist before save_full_page_service).
  const writes = appPageToDbWrites(page);
  const { error: insErr } = await supabase.from("pages_v2").insert({
    id: pageId,
    owner_id: ownerId,
    slug: page.slug,
    status: "draft",
    default_locale: "es",
    hero_layout: writes.page.hero_layout ?? "centered",
    hero_content: writes.page.hero_content ?? {},
  });
  if (insErr) throw new Error(`pages_v2 insert failed: ${insErr.message}`);
  console.log(`  created pages_v2 ${pageId}`);

  // 2) Write sections + settings + translations via the authoritative RPC.
  const { data: version, error: rpcErr } = await supabase.rpc("save_full_page_service", {
    p_page_id: pageId,
    p_page: writes.page,
    p_settings: writes.settings,
    p_sections: writes.sections,
    p_translations: writes.translations,
    p_deletions: {},
  });
  if (rpcErr) throw new Error(`save_full_page_service failed: ${rpcErr.message}`);
  console.log(`  saved ${writes.sections.length} sections (version ${version})`);

  // 3) Blog posts (independent table, upsert on id).
  if (posts.length) {
    const { error: bpErr } = await supabase.from("blog_posts").upsert(posts, { onConflict: "id" });
    if (bpErr) throw new Error(`blog_posts upsert failed: ${bpErr.message}`);
    console.log(`  upserted ${posts.length} blog posts`);
  }

  console.log("\n✓ Seed complete.");
  console.log(`  page id: ${pageId}`);
  console.log(`  open the editor for this page (owner: ${ownerEmail}) to review.`);
}

main().catch((e) => {
  console.error("SEED FAILED:", e.message);
  process.exit(1);
});
