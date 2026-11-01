// ARCHIVED one-off recovery script for the Terra Livre WordPress import (see scripts/archive/README.md).
// Added 2026-09-24 (#523). Applied to the Terra Livre page; the importer itself stays in scripts/wordpress-import/.
// Safe to re-run: yes (read-only unless --attempt). Excluded from lint, knip and tsconfig.
/**
 * @file scripts/archive/2026-09-wordpress-import-recovery/diagnose-save.ts
 * @description Diagnose a "Not saved — retrying" collab save-wedge for a page. Mirrors
 * EXACTLY what the collab projection does (get_full_page_service → rpcResponseToAppPage →
 * buildSaveFullPagePayload → save_full_page_service) and reports the precise cause:
 *   - cross-page section-id collision (→ 42501 "Section belongs to another page")
 *   - held-out sections (non-enum type/layout/bg_type, or non-UUID id / bad sort_order)
 *   - the A-21 wrongful-deletion tripwire
 *   - the exact PG error code + message if the save RPC rejects
 *
 * READ-ONLY by default (does not call the writer). Pass --attempt to actually run
 * save_full_page_service (idempotent tombstone-only; the projection runs it constantly
 * anyway) so you see the real raise.
 *
 *   set -a && . ./.env.prod && set +a
 *   tsx scripts/archive/2026-09-wordpress-import-recovery/diagnose-save.ts <pageId> [--attempt]
 */
import { createClient } from "@supabase/supabase-js";
import { rpcResponseToAppPage } from "../../../server/shared/page-adapter.js";
import { buildSaveFullPagePayload } from "../../../server/shared/save-full-page-payload.js";

const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || process.env.API_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SERVICE_ROLE_KEY;
const pageId = process.argv[2];
const ATTEMPT = process.argv.includes("--attempt");

if (!url || !key || !pageId) {
  console.error("Usage: tsx diagnose-save.ts <pageId> [--attempt]  (needs SUPABASE URL + service-role key)");
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false } });

async function main() {
  console.log(`Diagnosing save for page ${pageId}${ATTEMPT ? " (--attempt: will call the writer)" : " (read-only)"}\n`);

  const { data: resp, error } = await supabase.rpc("get_full_page_service", { p_page_id: pageId });
  if (error) throw new Error(`get_full_page_service: ${error.message}`);
  const appPage = rpcResponseToAppPage(resp) as Record<string, unknown>;
  // The projection passes (yDocPage, dbBaseline). We only have the DB state, so use it as
  // BOTH — this exercises section save-safety + cross-page collisions on the live rows
  // (deletions come out empty, which is fine for a wedge diagnosis).
  const payload = buildSaveFullPagePayload(appPage, appPage);

  const sectionIds = payload.sections.map((s) => s.id);
  console.log(`sections in payload:        ${sectionIds.length}`);
  console.log(`held out (non-enum):        ${payload.enumHeldOutSections.length}` +
    (payload.enumHeldOutSections.length ? ` → ${payload.enumHeldOutSections.map((s) => `${s.id}(${s.type}/${s.layout}/${s.bg_type})`).join(", ")}` : ""));
  console.log(`held out (save-unsafe id):  ${payload.saveUnsafeHeldOutSections.length}` +
    (payload.saveUnsafeHeldOutSections.length ? ` → ${payload.saveUnsafeHeldOutSections.map((s) => `${s.id}(sort=${s.sort_order})`).join(", ")}` : ""));
  console.log(`A-21 wrongful deletions:    ${payload.wrongfulDeletionCount}`);
  console.log(`tombstones (deletions):     ${payload.deletions.sections.length}`);

  // Cross-page collision: any section id in the payload that lives under a DIFFERENT page
  // → save_full_page_service RAISEs 42501 and rolls back EVERY projection (permanent wedge).
  const allIds = [
    ...sectionIds,
    ...payload.translations.sections.map((t) => String(t.section_id)),
    ...payload.deletions.sections.map(String),
  ];
  const collisions: { id: string; page_id: string }[] = [];
  let colErr: { message: string } | null = null;
  for (let i = 0; i < allIds.length; i += 80) {
    const { data, error: e } = await supabase
      .from("sections")
      .select("id, page_id")
      .in("id", allIds.slice(i, i + 80))
      .neq("page_id", pageId);
    if (e) { colErr = e; break; }
    if (data) collisions.push(...(data as { id: string; page_id: string }[]));
  }
  if (colErr) console.warn(`  (collision query failed: ${colErr.message})`);
  else if (collisions.length) {
    console.log(`\n❌ CROSS-PAGE COLLISION — ${collisions.length} section id(s) also exist on another page:`);
    for (const c of collisions.slice(0, 20)) console.log(`   ${c.id}  →  page ${c.page_id}`);
    console.log("   This is the wedge: save_full_page_service RAISEs 42501 and rolls back every save.");
  } else {
    console.log(`\n✓ no cross-page section-id collisions`);
  }

  if (!ATTEMPT) {
    console.log("\nRead-only. Re-run with --attempt to call save_full_page_service and see the exact raise.");
    return;
  }

  const { data: version, error: saveErr } = await supabase.rpc("save_full_page_service", {
    p_page_id: pageId,
    p_page: payload.pagePayload,
    p_settings: payload.settings,
    p_sections: payload.sections,
    p_translations: payload.translations,
    p_deletions: payload.deletions,
  });
  if (saveErr) {
    const e = saveErr as { code?: string; message: string; details?: string };
    console.log(`\n❌ save_full_page_service REJECTED — code ${e.code ?? "?"}: ${e.message}`);
    if (e.details) console.log(`   details: ${e.details}`);
    console.log("   THIS is the wedge cause the collab editor hits on every store.");
  } else {
    console.log(`\n✓ save_full_page_service SUCCEEDED (version ${String(version)}) — this page is NOT wedged at the DB level.`);
    console.log("   If the editor still shows 'Not saved — retrying', the failure is upstream (auth/websocket/schema).");
  }
}

main().catch((e) => { console.error("DIAGNOSE FAILED:", e.message); process.exit(1); });
