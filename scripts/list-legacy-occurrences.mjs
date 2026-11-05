// Read-only legacy-content OCCURRENCE lister.
//
// Companion to scripts/scan-legacy-content.mjs. Where the scanner reports COUNTS,
// this emits one row PER occurrence (page + section + offending field + value) and
// formats a per-page-grouped markdown checklist, so a human can go page by page in
// the editor and fix each legacy shape by hand. Purely SELECT — no write path.
//
// Runs identically against local and prod: it reads DATABASE_URL and shells out to
// psql (same env-mapping pattern as scan-legacy-content.mjs / republish-inventory.mjs).
//
// Usage:
//   DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
//     node scripts/list-legacy-occurrences.mjs local
//   # prod (read-only; worktree Railway link points elsewhere, so pass ids):
//   railway run --project 546b797c-5171-4d80-b38a-b2e3041e184d \
//     --environment production --service worker \
//     -- node scripts/list-legacy-occurrences.mjs prod
//
// Output (one-off reports, kept under docs/history/ for the audit trail; the report
// deliberately records no host address or role name):
//   docs/history/legacy-audit/fix-list-<label>.md    human checklist
//   docs/history/legacy-audit/fix-list-<label>.json  raw rows
//
// Correctness gate: the per-category row totals printed here MUST equal the
// aggregate counts scan-legacy-content.mjs reports for the same DB. A mismatch means
// a predicate below drifted from the scanner and must be reconciled.

import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) {
  console.error("DATABASE_URL is required (read-only scan).");
  process.exit(1);
}
const url = new URL(dbUrl);
const label = process.argv[2] ?? url.hostname;

// Shared jsonpath predicates — kept byte-identical to scan-legacy-content.mjs so the
// occurrence list can never disagree with the count scan.
const PRIMARY_PRED =
  '$.** ? (@.buttonStyle == "primary" || @.style == "primary" || @.ctaStyle == "primary")';
const SCROLL_PRED =
  '$.** ? (@.buttonType == "scroll" || @.linkType == "scroll" || @.ctaType == "scroll")';

// Uniform column list for every UNION arm:
//   category, page_id, page_slug, page_title, page_repo,
//   scope('page'|'section'), section_id, section_type, section_label,
//   section_sort_order, field, value
// Section-scoped arms JOIN sections->pages_v2; page-scoped arms select nulls for the
// section_* columns (cast so UNION types line up).
const QUERY = `
WITH occ AS (
  -- 1. gallery legacy 'images' key (canonical = enhancedGalleryImages)
  SELECT 'gallery_images'::text category, p.id page_id, p.slug page_slug,
         p.hero_content->>'title' page_title, p.github_repo_name page_repo,
         'section'::text scope, s.id section_id, s.type::text section_type,
         s.label section_label, s.sort_order section_sort_order,
         'content.images'::text field,
         (coalesce(jsonb_array_length(s.content->'images')::text,'?') || ' image(s); first='
           || left(coalesce((s.content->'images'->0)#>>'{}', (s.content->'images'->0)::text,''),140)) value
  FROM sections s JOIN pages_v2 p ON p.id = s.page_id
  WHERE s.content ? 'images'

  UNION ALL
  -- 2. legacy "primary" button/link/cta style token (-> "solid")
  SELECT 'button_primary_style', p.id, p.slug, p.hero_content->>'title', p.github_repo_name,
         'section', s.id, s.type::text, s.label, s.sort_order,
         'buttonStyle/style/ctaStyle',
         left(jsonb_path_query_array(s.content, '${PRIMARY_PRED}')::text, 220)
  FROM sections s JOIN pages_v2 p ON p.id = s.page_id
  WHERE jsonb_path_exists(s.content, '${PRIMARY_PRED}')

  UNION ALL
  -- 3. legacy "scroll" action token (-> "scroll-to-section")
  SELECT 'scroll_action', p.id, p.slug, p.hero_content->>'title', p.github_repo_name,
         'section', s.id, s.type::text, s.label, s.sort_order,
         'buttonType/linkType/ctaType',
         left(jsonb_path_query_array(s.content, '${SCROLL_PRED}')::text, 220)
  FROM sections s JOIN pages_v2 p ON p.id = s.page_id
  WHERE jsonb_path_exists(s.content, '${SCROLL_PRED}')

  UNION ALL
  -- 4. hero image missing focal point (desktop)
  SELECT 'hero_focal', p.id, p.slug, p.hero_content->>'title', p.github_repo_name,
         'page', NULL::uuid, NULL::text, NULL::text, NULL::int,
         'hero_image_focal', left(p.hero_content->>'hero_image', 160)
  FROM pages_v2 p
  WHERE p.hero_content ? 'hero_image' AND NOT p.hero_content ? 'hero_image_focal'

  UNION ALL
  -- 5. hero image missing focal point (mobile)
  SELECT 'hero_focal_mobile', p.id, p.slug, p.hero_content->>'title', p.github_repo_name,
         'page', NULL::uuid, NULL::text, NULL::text, NULL::int,
         'hero_image_mobile_focal', left(p.hero_content->>'hero_image_mobile', 160)
  FROM pages_v2 p
  WHERE p.hero_content ? 'hero_image_mobile' AND NOT p.hero_content ? 'hero_image_mobile_focal'

  UNION ALL
  -- 6. card background image missing focal point
  SELECT 'card_focal', p.id, p.slug, p.hero_content->>'title', p.github_repo_name,
         'section', s.id, s.type::text, s.label, s.sort_order,
         'card_background_image_focal', left(s.design->>'card_background_image', 160)
  FROM sections s JOIN pages_v2 p ON p.id = s.page_id
  WHERE s.design ? 'card_background_image' AND NOT s.design ? 'card_background_image_focal'

  UNION ALL
  -- 7. legacy card-grid background (read-time migrateCardGridBackground target).
  --    Auto-heals on a plain Save (design jsonb is registry-rebuilt on write).
  SELECT 'cardgrid_bg', p.id, p.slug, p.hero_content->>'title', p.github_repo_name,
         'section', s.id, s.type::text, s.label, s.sort_order,
         'card_background_type',
         ('bg_type=' || s.bg_type::text || ' bg_value=' || left(coalesce(s.bg_value,''),120))
  FROM sections s JOIN pages_v2 p ON p.id = s.page_id
  WHERE s.layout::text IN ('card-half','card-third','card-quarter')
    AND NOT (s.design ? 'card_background_type')
    AND s.bg_type IS NOT NULL AND s.bg_type::text <> 'default'

  UNION ALL
  -- 8. (appendix) github_repo_name still in page_settings.settings jsonb (plumbing).
  --    LEFT JOIN so the count stays byte-identical to the scanner's
  --    count(*) FROM page_settings WHERE settings has github_repo_name — an
  --    orphaned settings row (no live pages_v2) surfaces with a null slug.
  SELECT 'github_repo_settings_jsonb', ps.page_id, p.slug, p.hero_content->>'title', p.github_repo_name,
         'page', NULL::uuid, NULL::text, NULL::text, NULL::int,
         'settings.github_repo_name', left(ps.settings->>'github_repo_name', 160)
  FROM page_settings ps LEFT JOIN pages_v2 p ON p.id = ps.page_id
  WHERE ps.settings ? 'github_repo_name'

  UNION ALL
  -- 9. (appendix) testimonial legacy author-only (no authorName) — expect 0.
  SELECT 'testimonial_legacy_author', p.id, p.slug, p.hero_content->>'title', p.github_repo_name,
         'section', s.id, s.type::text, s.label, s.sort_order,
         'testimonials[].author',
         left(jsonb_path_query_array(s.content, '$.testimonials[*] ? (exists(@.author) && !exists(@.authorName))')::text, 220)
  FROM sections s JOIN pages_v2 p ON p.id = s.page_id
  WHERE jsonb_path_exists(s.content, '$.testimonials[*] ? (exists(@.author) && !exists(@.authorName))')

  UNION ALL
  -- 10. (appendix) testimonial legacy photo-only (no authorImage) — expect 0.
  SELECT 'testimonial_legacy_photo', p.id, p.slug, p.hero_content->>'title', p.github_repo_name,
         'section', s.id, s.type::text, s.label, s.sort_order,
         'testimonials[].photo',
         left(jsonb_path_query_array(s.content, '$.testimonials[*] ? (exists(@.photo) && !exists(@.authorImage))')::text, 220)
  FROM sections s JOIN pages_v2 p ON p.id = s.page_id
  WHERE jsonb_path_exists(s.content, '$.testimonials[*] ? (exists(@.photo) && !exists(@.authorImage))')
)
SELECT json_build_object(
  'generatedAt', now(),
  'db', json_build_object('database', current_database()),
  'rows', coalesce((SELECT json_agg(occ) FROM occ), '[]'::json)
)`;

const result = spawnSync("psql", ["-XAt", "-v", "ON_ERROR_STOP=1", "-c", QUERY], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
  env: {
    ...process.env,
    PGHOST: url.hostname,
    PGPORT: url.port || "5432",
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGDATABASE: url.pathname.slice(1),
    PGSSLMODE: url.searchParams.get("sslmode") ?? "prefer",
  },
});
if (result.status !== 0) {
  console.error(result.stderr || "psql failed");
  throw new Error("Legacy-occurrence query failed");
}

const report = JSON.parse(result.stdout);
const rows = report.rows ?? [];

// ── Category metadata: label, editor action, and how it's fixed ────────────────
// kind: 'action'  = needs a specific editor control (manual checkbox)
//       'autosave' = re-normalized by a plain page Save (no per-control click)
//       'appendix' = informational only (plumbing / already-dead), no editor action
const CATS = {
  gallery_images: {
    kind: "action",
    label: "gallery images",
    action: "Open the Gallery section editor and re-add/edit any image (writes `enhancedGalleryImages`).",
  },
  button_primary_style: {
    kind: "action",
    label: "button style “primary”",
    action: "In the Button/CTA editor set the style to **Solid**.",
  },
  scroll_action: {
    kind: "action",
    label: "action “scroll”",
    action: "Re-select **Go to page or section** for the CTA/link and pick the target.",
  },
  hero_focal: {
    kind: "action",
    label: "hero focal (desktop)",
    action: "Open **Hero** and drag the focal-point picker (saves `hero_image_focal`).",
  },
  hero_focal_mobile: {
    kind: "action",
    label: "hero focal (mobile)",
    action: "Open **Hero → mobile image** and drag the focal-point picker.",
  },
  card_focal: {
    kind: "action",
    label: "card focal",
    action: "Open the section’s **Card background** panel and drag the focal-point picker.",
  },
  cardgrid_bg: {
    kind: "autosave",
    label: "legacy card-grid background",
    action: "Auto-heals — just open the page and **Save** (or set the Card-background type).",
  },
  github_repo_settings_jsonb: {
    kind: "appendix",
    label: "github_repo in settings jsonb",
    action: "Plumbing only — backfills to the pages_v2 column on the next admin save. No editor action.",
  },
  testimonial_legacy_author: {
    kind: "appendix",
    label: "testimonial legacy author",
    action: "Dead field (renderer ignores it). No editor action; code-only cleanup follow-up.",
  },
  testimonial_legacy_photo: {
    kind: "appendix",
    label: "testimonial legacy photo",
    action: "Dead field (renderer ignores it). No editor action; code-only cleanup follow-up.",
  },
};
const ORDER = Object.keys(CATS);

const clean = (v) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());
const short = (id) => (id ? String(id).slice(0, 8) : "—");
const sectionRef = (r) =>
  `“${clean(r.section_label) || "(untitled)"}” (${clean(r.section_type) || "?"} #${r.section_sort_order ?? "?"})`;

// ── Counts (the correctness gate vs scan-legacy-content.mjs) ───────────────────
const counts = Object.fromEntries(ORDER.map((k) => [k, 0]));
for (const r of rows) if (r.category in counts) counts[r.category] += 1;

// ── Group actionable + autosave rows by page ──────────────────────────────────
const actionCats = ORDER.filter((k) => CATS[k].kind === "action");
const pages = new Map();
for (const r of rows) {
  const kind = CATS[r.category]?.kind;
  if (kind === "appendix") continue;
  if (!pages.has(r.page_id)) {
    pages.set(r.page_id, {
      slug: r.page_slug,
      title: r.page_title,
      repo: r.page_repo,
      id: r.page_id,
      action: [],
      autosave: [],
    });
  }
  pages.get(r.page_id)[kind === "autosave" ? "autosave" : "action"].push(r);
}
// Pages with the most manual work first.
const pageList = [...pages.values()].sort(
  (a, b) => b.action.length - a.action.length || a.slug.localeCompare(b.slug),
);

// ── Render markdown ───────────────────────────────────────────────────────────
const md = [];
md.push(`# Legacy-content fix list — ${label}`);
md.push("");
md.push(`Generated ${report.generatedAt} · ${label}/${report.db.database}`);
md.push(`Source: read-only \`scripts/list-legacy-occurrences.mjs\` (companion to the count scanner).`);
md.push("");
md.push("## Summary");
md.push("");
md.push("| Category | Kind | Count |");
md.push("|---|---|---:|");
for (const k of ORDER) md.push(`| ${CATS[k].label} | ${CATS[k].kind} | ${counts[k]} |`);
md.push(`| **total occurrences** | | **${rows.length}** |`);
md.push("");
md.push("## How to use");
md.push("");
md.push("- Work top-down: pages are ordered by how many **manual** fixes they carry.");
md.push("- Each `- [ ]` item is one editor action. A plain **Save does NOT** re-normalize");
md.push("  `content`-jsonb values, so you must touch the named control for those.");
md.push("- **Auto-heals on Save** items just need the page opened and Saved once.");
md.push("- Re-run this script anytime — the list shrinks as you fix pages (progress tracker).");
md.push("");

md.push(`## Pages needing manual fixes (${pageList.filter((p) => p.action.length).length})`);
md.push("");
if (!pageList.some((p) => p.action.length)) md.push("_None._\n");
for (const p of pageList) {
  if (!p.action.length && !p.autosave.length) continue;
  const title = clean(p.title) || "(untitled)";
  md.push(`### ${p.slug} — “${title}”`);
  md.push(`repo: \`${clean(p.repo) || "—"}\` · id: \`${short(p.id)}\` · ${p.action.length} manual item(s)`);
  md.push("");
  // Actionable checkboxes, grouped by category order.
  for (const cat of actionCats) {
    for (const r of p.action.filter((x) => x.category === cat)) {
      const where = r.scope === "section" ? sectionRef(r) : "hero (page-level)";
      md.push(
        `- [ ] **${CATS[cat].label}** — ${where} · \`${clean(r.field)}\` = \`${clean(r.value)}\`  \n  → ${CATS[cat].action}`,
      );
    }
  }
  // Auto-heal note.
  if (p.autosave.length) {
    md.push("");
    md.push(`  > **Auto-heals on Save** (${p.autosave.length}): ${CATS.cardgrid_bg.action}`);
    for (const r of p.autosave) md.push(`  > - ${sectionRef(r)} · \`${clean(r.value)}\``);
  }
  md.push("");
}

// Appendix — informational rows.
const appendix = rows.filter((r) => CATS[r.category]?.kind === "appendix");
md.push("## Appendix — informational (no editor action)");
md.push("");
for (const cat of ORDER.filter((k) => CATS[k].kind === "appendix")) {
  const rs = appendix.filter((r) => r.category === cat);
  md.push(`### ${CATS[cat].label} (${rs.length})`);
  md.push(`${CATS[cat].action}`);
  if (!rs.length) md.push("- _none_");
  for (const r of rs) {
    const where = r.scope === "section" ? sectionRef(r) : `page \`${short(r.page_id)}\``;
    md.push(`- ${clean(r.page_slug) || "⚠️ orphan settings row (no live page)"} · ${where} · \`${clean(r.value)}\``);
  }
  md.push("");
}

// ── Write artifacts ───────────────────────────────────────────────────────────
const mdPath = `docs/history/legacy-audit/fix-list-${label}.md`;
const jsonPath = `docs/history/legacy-audit/fix-list-${label}.json`;
mkdirSync(dirname(mdPath), { recursive: true });
writeFileSync(mdPath, md.join("\n") + "\n");
writeFileSync(jsonPath, JSON.stringify(report, null, 2));

// ── Console summary ───────────────────────────────────────────────────────────
console.log(`\nLegacy-occurrence list — ${label} (${report.db.database})`);
console.log(`  ${report.generatedAt}`);
console.log(`  ${rows.length} total occurrences across ${pages.size} page(s)`);
console.log("  per-category counts (cross-check vs scan-legacy-content.mjs):");
for (const k of ORDER) {
  const flag = counts[k] > 0 ? "•" : " ";
  console.log(`   ${flag} ${k.padEnd(30)} ${counts[k]}`);
}
console.log(`\nWrote ${mdPath}`);
console.log(`Wrote ${jsonPath}`);
