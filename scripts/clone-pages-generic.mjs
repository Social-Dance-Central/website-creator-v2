#!/usr/bin/env node
/**
 * clone-pages-generic.mjs
 *
 * Turn one or more `full-page-v2` page exports into GENERIC template copies that
 * can coexist with the originals in the same database. Every property literally
 * named `id` is regenerated to a fresh UUID (page, sections, and all nested
 * element ids), and id references that live outside a section's own `id` are
 * remapped, so a later save never trips the cross-page section-id guard in
 * `save_full_page_service` (ERRCODE 42501).
 *
 * A few branding fields are rebranded to a generic placeholder (slug + title +
 * business name + SEO/OG titles). Body text and media URLs are intentionally
 * left untouched — media stays shared with the source (URLs embed the source
 * page id); the user edits copy/media afterwards.
 *
 * Pure Node (Node 24), no repo imports. Mirrors the editor's real transfer
 * engine (src/lib/section-transfer.ts + src/lib/full-page-transfer.ts).
 *
 * Usage: node scripts/clone-pages-generic.mjs
 */
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = resolve(REPO_ROOT, ".context/generic-clones");

/** Reference fields (outside a section's own `id`) that point at a section id. */
const PAGE_CTA_TARGET_FIELDS = [
  "main_cta_target",
  "secondary_cta_target",
  "cta3_target",
  "cta4_target",
  "bottom_cta_target",
  "floating_cta_target",
];
const SECTION_REF_FIELDS = ["hidden_parent_id", "parent_section_id"];

/**
 * One entry per source export. `rebrand` values only overwrite page keys that
 * already exist (except `slug`, which is always set).
 */
const JOBS = [
  {
    input: ".context/attachments/EOvUk6/page-page-c1dd4966(2).json",
    output: "generic-academy.json",
    rebrand: {
      slug: "generic-academy",
      title: "Generic Academy",
      business_name: "Generic Academy",
      seo_title: "Generic Academy",
      og_title: "Generic Academy",
    },
  },
  {
    input: ".context/attachments/GaWncl/page-page-12e98325(1).json",
    output: "generic-festival.json",
    rebrand: {
      slug: "generic-festival",
      title: "Generic Festival",
      business_name: "Generic Festival",
      seo_title: "Generic Festival",
      og_title: "Generic Festival",
    },
  },
  {
    input: ".context/attachments/pdfmPC/page-clinica-ando(1).json",
    output: "generic-business.json",
    rebrand: {
      slug: "generic-business",
      title: "Generic Business",
      business_name: "Generic Business",
      seo_title: "Generic Business",
      og_title: "Generic Business",
    },
  },
];

/**
 * Recursively regenerate every `id` string property to a fresh UUID, recording
 * an old→new map. Mutates `node` in place. Every `id` in this export is an
 * internal element id (page, sections, social/footer links, form fields,
 * gallery images, highlights, faq items) — none reference an external system —
 * so blanket regeneration is safe. Cross-references live in differently-named
 * fields and are remapped separately.
 */
function regenerateIds(node, idMap) {
  if (Array.isArray(node)) {
    for (const item of node) regenerateIds(item, idMap);
    return;
  }
  if (node === null || typeof node !== "object") return;

  for (const [key, value] of Object.entries(node)) {
    if (key === "id" && typeof value === "string" && value.length > 0) {
      const fresh = randomUUID();
      idMap.set(value, fresh);
      node[key] = fresh;
    } else {
      regenerateIds(value, idMap);
    }
  }
}

/** Remap a single id-valued field through the map when it is a known id. */
function remapField(obj, field, idMap) {
  const v = obj[field];
  if (typeof v === "string" && idMap.has(v)) obj[field] = idMap.get(v);
}

/**
 * Rewrite id references that live outside each section's own `id`, so anchors,
 * scroll-to-section CTAs and translation keys keep pointing at the right (now
 * re-id-ed) section. Only values present in `idMap` are rewritten; unrelated
 * values (stale numeric CTA targets, footer URLs, phone numbers) are left as-is.
 */
function remapReferences(page, idMap) {
  for (const field of PAGE_CTA_TARGET_FIELDS) remapField(page, field, idMap);

  for (const section of page.sections ?? []) {
    for (const field of SECTION_REF_FIELDS) remapField(section, field, idMap);
    const content = section.content;
    if (content && typeof content === "object" && content.buttonType === "scroll") {
      remapField(content, "buttonTarget", idMap);
    }
  }

  // Section-keyed translation overrides: translations[locale].sections[sectionId].
  const translations = page.translations;
  if (translations && typeof translations === "object") {
    for (const locale of Object.values(translations)) {
      if (!locale || typeof locale !== "object") continue;
      const sections = locale.sections;
      if (!sections || typeof sections !== "object") continue;
      const remapped = {};
      for (const [oldId, override] of Object.entries(sections)) {
        const newId = idMap.get(oldId);
        if (newId !== undefined) remapped[newId] = override; // drop danglers
      }
      locale.sections = remapped;
    }
  }
}

function sectionIdSet(page) {
  return new Set((page.sections ?? []).map((s) => s.id));
}

function processJob(job) {
  const inputPath = resolve(REPO_ROOT, job.input);
  const envelope = JSON.parse(readFileSync(inputPath, "utf8"));
  if (!envelope || typeof envelope !== "object" || !envelope.page) {
    throw new Error(`Unexpected input shape at ${inputPath}: missing .page`);
  }

  // Deep copy so the original envelope stays byte-for-byte intact.
  const clone = structuredClone(envelope);
  const idMap = new Map();
  regenerateIds(clone.page, idMap);
  remapReferences(clone.page, idMap);

  // Rebrand basics (only overwrite fields that already exist on the page object,
  // plus slug which is always set, so we don't invent keys the schema rejects).
  for (const [key, value] of Object.entries(job.rebrand)) {
    if (key === "slug" || key in clone.page) clone.page[key] = value;
  }
  clone.page.slug = job.rebrand.slug;

  // Self-check: the two pages must share no section id, and the page id changed.
  const originalSectionIds = sectionIdSet(envelope.page);
  const cloneSectionIds = sectionIdSet(clone.page);
  const shared = [...cloneSectionIds].filter((id) => originalSectionIds.has(id));
  if (shared.length > 0) {
    throw new Error(`Clone shares ${shared.length} section id(s) with the original: ${shared.slice(0, 5).join(", ")}`);
  }
  if (clone.page.id === envelope.page.id) throw new Error("Clone page id did not change");

  const outPath = resolve(OUT_DIR, job.output);
  writeFileSync(outPath, JSON.stringify(clone, null, 2));

  return {
    outPath,
    sourceId: envelope.page.id,
    cloneId: clone.page.id,
    slug: clone.page.slug,
    sections: cloneSectionIds.size,
    idsRegenerated: idMap.size,
  };
}

// ── Run ──────────────────────────────────────────────────────────────────────
mkdirSync(OUT_DIR, { recursive: true });
for (const job of JOBS) {
  const r = processJob(job);
  console.log(`✓ ${job.output}`);
  console.log(`  source page id ${r.sourceId} → clone ${r.cloneId}`);
  console.log(`  slug ${r.slug}  |  ${r.sections} sections  |  ${r.idsRegenerated} ids regenerated  |  shared section ids: 0`);
  console.log(`  written: ${r.outPath}`);
}
