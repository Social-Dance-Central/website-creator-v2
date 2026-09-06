/**
 * One-off migration: re-home a page's "foreign-prefix" media into that page's
 * OWN `pages/{pageId}/` folder.
 *
 * A page's content can reference images stored under ANOTHER page's prefix
 * (e.g. page `a043…` references `pages/f712…/AFFICHE.jpg`) — usually because a
 * section/hero was copied between pages. This script copies each such ORIGINAL
 * into `pages/{targetPageId}/{basename}`, rewrites the page's content URLs to
 * point at the new location, enqueues fresh image-variant generation for the
 * destination, and (only when the source is not referenced by any OTHER page)
 * deletes the old original + its variants. It then purges the CDN.
 *
 * MUTATES PRODUCTION DATA — dry-run is the DEFAULT. Nothing is written,
 * deleted, or enqueued unless you pass `--apply`.
 *
 * Safety ordering (apply): copy new objects FIRST, then rewrite+persist the
 * content (so the live/exported site never points at a missing object), and
 * only THEN delete old originals (so we never delete an object still
 * referenced). Shared originals are copied but never deleted. An existing
 * distinct object at the destination is never overwritten (hash-disambiguated).
 *
 * Usage:
 *   npm run migrate:media-prefixes -- --page <pageId>            # dry run (default)
 *   npm run migrate:media-prefixes -- --page <pageId> --apply    # execute
 *
 * (the npm wrapper loads .env: `set -a && . ./.env && set +a && tsx …`).
 */
/* eslint-disable no-console -- CLI script: console is the intended output channel. */
/* eslint-disable @typescript-eslint/no-unnecessary-condition -- Supabase responses are defensively null-checked; strict types over-narrow them. */
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";
import {
  isR2MediaConfigured,
  mediaKeyFromPublicUrl,
  mediaPublicUrlForKey,
  getMediaObject,
  putMediaObject,
  mediaObjectExists,
  listKeysByPrefix,
  deleteMediaObjects,
  purgeMediaCdnCache,
} from "../server/shared/r2-media.js";
import { isVariantKey } from "../server/shared/image-variants.js";

// ── Pure helpers (exported for unit tests) ───────────────────────────────────

/** Escape a string so it can be embedded literally inside a RegExp. */
export function escapeRegExp(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Extract every distinct media public URL of the form `${mediaBaseUrl}/<key>`
 * from a serialized blob. R2 keys use only sanitized filename characters
 * (`[A-Za-z0-9._/-]`), so a match stops cleanly at the first quote / `?` / space
 * — i.e. any surrounding JSON punctuation or query string is excluded. Returns
 * URLs in first-seen order, deduped.
 */
export function extractMediaUrls(serialized: string, mediaBaseUrl: string): string[] {
  const re = new RegExp(`${escapeRegExp(mediaBaseUrl)}/[A-Za-z0-9._/-]+`, "g");
  const seen = new Set<string>();
  for (const match of serialized.matchAll(re)) {
    const [url] = match;
    if (url) seen.add(url);
  }
  return Array.from(seen);
}

export type KeyClass = "own" | "variant" | "foreign";

/**
 * Classify an R2 object key relative to the target page:
 * - `variant`: a generated variant (`…__w{n}.webp`) — regenerated at the
 *   destination, so never moved.
 * - `own`: already under `pages/{targetPageId}/` — correct, nothing to do.
 * - `foreign`: everything else (another page's `pages/{id}/…`, or `uploads/…`).
 */
export function classifyKey(key: string, targetPageId: string): KeyClass {
  if (isVariantKey(key)) return "variant";
  if (key.startsWith(`pages/${targetPageId}/`)) return "own";
  return "foreign";
}

/** Last path segment of a key (`pages/x/a/b.jpg` → `b.jpg`). */
export function basenameOf(key: string): string {
  const segments = key.split("/");
  return segments[segments.length - 1] ?? key;
}

/** Directory portion of a key (`pages/x/a/b.jpg` → `pages/x/a`; `b.jpg` → ``). */
export function dirOf(key: string): string {
  const idx = key.lastIndexOf("/");
  return idx === -1 ? "" : key.slice(0, idx);
}

/** Short hex digest (default 6 chars) of an input — deterministic disambiguator. */
export function shortHash(input: string, length = 6): string {
  return createHash("sha1").update(input).digest("hex").slice(0, length);
}

/** The destination key for a foreign original: `pages/{targetPageId}/{basename}`. */
export function deriveNewKey(oldKey: string, targetPageId: string): string {
  return `pages/${targetPageId}/${basenameOf(oldKey)}`;
}

/**
 * Disambiguate a destination key by inserting a short hash of the SOURCE key's
 * directory before the basename's extension, so two foreign originals sharing a
 * basename (or a pre-existing distinct object at the destination) never clobber
 * each other:
 *   `pages/T/AFFICHE.jpg` (from `pages/F/AFFICHE.jpg`) → `pages/T/AFFICHE.<hash6>.jpg`
 */
export function disambiguateKey(newKey: string, sourceKey: string): string {
  const dir = dirOf(newKey);
  const base = basenameOf(newKey);
  const hash = shortHash(dirOf(sourceKey));
  const dot = base.lastIndexOf(".");
  const renamed =
    dot === -1
      ? `${base}.${hash}`
      : `${base.slice(0, dot)}.${hash}${base.slice(dot)}`;
  return dir === "" ? renamed : `${dir}/${renamed}`;
}

export interface PlannedMove {
  oldKey: string;
  newKey: string;
  disambiguated: boolean;
}

export interface MovePlan {
  moves: PlannedMove[];
  skipped: { key: string; klass: KeyClass }[];
}

/**
 * Classify keys and build the foreign → own move plan, resolving in-batch
 * basename collisions (two distinct foreign keys mapping to the same `newKey`)
 * by hash-disambiguating all but the first. Deterministic given a stable input
 * order. Does NOT consult R2 — a pre-existing-object collision check is layered
 * on in the apply path (see {@link resolveFreeDestKey}).
 */
export function buildMovePlan(keys: string[], targetPageId: string): MovePlan {
  const foreign: string[] = [];
  const skipped: { key: string; klass: KeyClass }[] = [];
  for (const key of keys) {
    const klass = classifyKey(key, targetPageId);
    if (klass === "foreign") foreign.push(key);
    else skipped.push({ key, klass });
  }

  const used = new Set<string>();
  const moves: PlannedMove[] = [];
  for (const oldKey of foreign) {
    const base = deriveNewKey(oldKey, targetPageId);
    let newKey = base;
    let disambiguated = false;
    if (used.has(newKey)) {
      newKey = disambiguateKey(base, oldKey);
      disambiguated = true;
    }
    used.add(newKey);
    moves.push({ oldKey, newKey, disambiguated });
  }
  return { moves, skipped };
}

/**
 * Append a numeric suffix before the extension (`a.jpg` → `a.2.jpg`) — the
 * last-resort disambiguator when even the hashed key is already taken.
 */
export function withCounter(key: string, n: number): string {
  const dir = dirOf(key);
  const base = basenameOf(key);
  const dot = base.lastIndexOf(".");
  const renamed =
    dot === -1
      ? `${base}.${String(n)}`
      : `${base.slice(0, dot)}.${String(n)}${base.slice(dot)}`;
  return dir === "" ? renamed : `${dir}/${renamed}`;
}

/**
 * True when `oldKey` appears in the content of any page OTHER than the target —
 * i.e. deleting the source original would break another page. `otherPageBlobs`
 * maps a page id (≠ target) to that page's concatenated searchable content.
 */
export function isKeySharedByOtherPage(
  oldKey: string,
  otherPageBlobs: Map<string, string>,
): boolean {
  for (const blob of otherPageBlobs.values()) {
    if (blob.includes(oldKey)) return true;
  }
  return false;
}

// ── Runtime types ────────────────────────────────────────────────────────────

/**
 * The concrete client type produced by `createClient(url, key)`. Deriving it
 * from a call expression (rather than `ReturnType<typeof createClient>`, which
 * resolves the default `never`-schema generic) keeps `.update()`/`.select()`
 * payloads permissively typed for these untyped service-role queries.
 */
type DbClient = ReturnType<typeof makeClient>;
function makeClient(url: string, key: string) {
  return createClient(url, key);
}

interface SectionRow {
  id: string;
  content: unknown;
  design: unknown;
  bg_value: string | null;
  bg_type: string | null;
}

interface ResolvedMove extends PlannedMove {
  oldUrl: string;
  newUrl: string;
  shared: boolean;
}

// ── Apply-path helper (async R2 collision guard) ─────────────────────────────

type ExistsFn = (key: string) => Promise<boolean>;

/**
 * Resolve a destination key that is free both in `reserved` (keys already
 * claimed by this run) and in R2 (`exists`). Starts from the planned key, then
 * falls back to the hash disambiguator, then to numeric suffixes — guaranteeing
 * an existing distinct object is never overwritten. Returns the claimed key and
 * whether it differs from the plain `pages/{target}/{basename}`.
 */
export async function resolveFreeDestKey(
  move: PlannedMove,
  targetPageId: string,
  reserved: Set<string>,
  exists: ExistsFn,
): Promise<{ newKey: string; disambiguated: boolean }> {
  const base = deriveNewKey(move.oldKey, targetPageId);
  const candidates = [move.newKey, disambiguateKey(base, move.oldKey)];
  for (let n = 2; n < 1000; n += 1) {
    candidates.push(withCounter(disambiguateKey(base, move.oldKey), n));
  }
  for (const candidate of candidates) {
    if (reserved.has(candidate)) continue;
    if (await exists(candidate)) continue;
    reserved.add(candidate);
    return { newKey: candidate, disambiguated: candidate !== base };
  }
  throw new Error(`Could not find a free destination key for ${move.oldKey}`);
}

// ── JSON / string rewrite ────────────────────────────────────────────────────

function rewriteJsonValue(
  value: unknown,
  mapping: Map<string, string>,
): { value: unknown; changed: boolean } {
  const before = JSON.stringify(value);
  if (typeof before !== "string") return { value, changed: false };
  let after = before;
  for (const [oldUrl, newUrl] of mapping) after = after.split(oldUrl).join(newUrl);
  if (after === before) return { value, changed: false };
  return { value: JSON.parse(after), changed: true };
}

function rewriteStringValue(
  value: string | null,
  mapping: Map<string, string>,
): { value: string | null; changed: boolean } {
  if (value === null) return { value, changed: false };
  let after = value;
  for (const [oldUrl, newUrl] of mapping) after = after.split(oldUrl).join(newUrl);
  return { value: after, changed: after !== value };
}

// ── Env + CLI ────────────────────────────────────────────────────────────────

interface Cli {
  pageId: string;
  apply: boolean;
}

function parseArgs(argv: string[]): Cli | null {
  let pageId: string | null = null;
  let apply = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") apply = true;
    else if (arg === "--page") {
      pageId = argv[i + 1] ?? null;
      i += 1;
    } else if (arg?.startsWith("--page=")) {
      pageId = arg.slice("--page=".length);
    }
  }
  if (!pageId) return null;
  return { pageId, apply };
}

// ── Main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const cli = parseArgs(process.argv.slice(2));
  if (!cli) {
    console.error(
      "Usage: npm run migrate:media-prefixes -- --page <pageId> [--apply]",
    );
    process.exit(1);
  }
  const { pageId, apply } = cli;

  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const databaseUrl = process.env.DATABASE_URL;
  if (!supabaseUrl || !serviceKey) {
    console.error(
      "Missing VITE_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY — run with .env " +
        "loaded: `npm run migrate:media-prefixes -- --page <pageId>`.",
    );
    process.exit(1);
  }
  if (!isR2MediaConfigured()) {
    console.error(
      "R2 not configured — set R2_ENDPOINT, R2_ACCESS_KEY, R2_SECRET_KEY.",
    );
    process.exit(1);
  }
  if (!databaseUrl) {
    console.error("Missing DATABASE_URL — cannot reach the pg-boss queue.");
    process.exit(1);
  }

  const supabase = makeClient(supabaseUrl, serviceKey);
  const mediaBaseUrl = mediaPublicUrlForKey("").replace(/\/$/, "");

  console.log(`Target page: ${pageId}`);
  console.log(`Mode: ${apply ? "APPLY (mutating)" : "DRY RUN (default)"}`);
  console.log(`Media CDN base: ${mediaBaseUrl}\n`);

  // 1. Load the target page's content surfaces.
  const { data: pageRow, error: pageErr } = await supabase
    .from("pages_v2")
    .select("id, hero_content")
    .eq("id", pageId)
    .single();
  if (pageErr || !pageRow) {
    console.error(`Page not found: ${pageId}: ${pageErr?.message ?? ""}`);
    process.exit(1);
  }
  const heroContent = (pageRow as { hero_content: unknown }).hero_content;

  const { data: settingsRow } = await supabase
    .from("page_settings")
    .select("settings")
    .eq("page_id", pageId)
    .maybeSingle();
  const settings = settingsRow
    ? (settingsRow as { settings: unknown }).settings
    : null;

  const { data: sectionData, error: sectionErr } = await supabase
    .from("sections")
    .select("id, content, design, bg_value, bg_type")
    .eq("page_id", pageId);
  if (sectionErr) {
    console.error(`Failed to load sections: ${sectionErr.message}`);
    process.exit(1);
  }
  const sections = (sectionData ?? []) as SectionRow[];

  // 2. Extract + dedupe every media key referenced by the target page.
  const targetBlob = JSON.stringify([
    heroContent,
    settings,
    sections.map((s) => [s.content, s.design, s.bg_value]),
  ]);
  const urls = extractMediaUrls(targetBlob, mediaBaseUrl);
  const keys = new Set<string>();
  for (const url of urls) {
    const key = mediaKeyFromPublicUrl(url);
    if (key) keys.add(key);
  }

  // 3. Classify + plan.
  const plan = buildMovePlan(Array.from(keys), pageId);
  if (plan.moves.length === 0) {
    console.log(
      `No foreign-prefix originals found (skipped ${String(plan.skipped.length)} own/variant keys). Nothing to do.`,
    );
    return;
  }

  // 4. Sharing check — fetch ALL pages once and build one blob per page.
  console.log("Scanning all pages for shared references…");
  const otherPageBlobs = await buildOtherPageBlobs(supabase, pageId);

  // 5. Resolve destination keys (R2 collision guard) + shared flag + warnings.
  const reserved = new Set<string>();
  const resolved: ResolvedMove[] = [];
  const warnings: string[] = [];
  const exists: ExistsFn = (key) => mediaObjectExists(key);
  for (const move of plan.moves) {
    if (!(await mediaObjectExists(move.oldKey))) {
      warnings.push(`Source object missing in R2 (skipped): ${move.oldKey}`);
      continue;
    }
    const { newKey, disambiguated } = await resolveFreeDestKey(
      move,
      pageId,
      reserved,
      exists,
    );
    const shared = isKeySharedByOtherPage(move.oldKey, otherPageBlobs);
    resolved.push({
      oldKey: move.oldKey,
      newKey,
      disambiguated,
      shared,
      oldUrl: mediaPublicUrlForKey(move.oldKey),
      newUrl: mediaPublicUrlForKey(newKey),
    });
  }

  // 6. Report.
  const sharedCount = resolved.filter((m) => m.shared).length;
  console.log(
    `\nForeign originals to migrate: ${String(resolved.length)} ` +
      `(${String(sharedCount)} shared → copy-only, ${String(resolved.length - sharedCount)} exclusive → move).`,
  );
  console.log(`Skipped (own/variant): ${String(plan.skipped.length)}\n`);
  for (const m of resolved) {
    const tags = [
      m.shared ? "SHARED" : "exclusive",
      m.disambiguated ? "disambiguated" : null,
    ]
      .filter(Boolean)
      .join(", ");
    console.log(`  ${m.oldKey}\n    → ${m.newKey}  [${tags}]`);
  }
  if (warnings.length > 0) {
    console.log(`\nWarnings:`);
    for (const w of warnings) console.log(`  ! ${w}`);
  }

  if (!apply) {
    console.log(
      `\nTotal content-URL rewrites that would be applied: ${String(resolved.length)}.`,
    );
    console.log("\nDRY RUN — no changes made. Re-run with --apply to execute.");
    return;
  }

  // ── APPLY ──────────────────────────────────────────────────────────────────
  console.log("\n--- APPLY ---\n");

  // Phase A: copy each source object to its destination.
  console.log("Copying objects…");
  const mapping = new Map<string, string>();
  const purgeUrls = new Set<string>();
  for (const m of resolved) {
    console.log(`  copy ${m.oldKey} → ${m.newKey}`);
    const { body, contentType } = await getMediaObject(m.oldKey);
    await putMediaObject(m.newKey, body, contentType ?? "application/octet-stream");
    mapping.set(m.oldUrl, m.newUrl);
    purgeUrls.add(m.oldUrl);
    purgeUrls.add(m.newUrl);
  }

  // Phase B: rewrite + persist content BEFORE any delete, so nothing ever
  // references a deleted object.
  console.log("Rewriting content URLs…");
  await rewriteAndPersist(supabase, pageId, heroContent, settings, sections, mapping);

  // Phase C: enqueue variant regeneration for every destination key.
  console.log("Enqueuing generate-image-variants jobs…");
  const PgBoss = (await import("pg-boss")).default;
  const boss = new PgBoss({ connectionString: databaseUrl });
  await boss.start();
  await boss.createQueue("generate-image-variants");
  for (const m of resolved) {
    await boss.send(
      "generate-image-variants",
      { key: m.newKey },
      { retryLimit: 3, retryDelay: 60 },
    );
  }
  await boss.stop();

  // Phase D: delete old originals + variants — ONLY for exclusive (non-shared).
  console.log("Deleting old originals (exclusive only)…");
  let deletedCount = 0;
  let keptSharedCount = 0;
  for (const m of resolved) {
    if (m.shared) {
      console.log(`  keep (shared): ${m.oldKey}`);
      keptSharedCount += 1;
      continue;
    }
    const siblings = await listKeysByPrefix(m.oldKey);
    const toDelete = siblings.filter((k) => k === m.oldKey || isVariantKey(k));
    const n = await deleteMediaObjects(toDelete);
    for (const k of toDelete) purgeUrls.add(mediaPublicUrlForKey(k));
    deletedCount += n;
    console.log(`  delete ${String(n)} object(s) for ${m.oldKey}`);
  }

  // Phase E: purge the CDN for every touched URL.
  console.log("Purging CDN cache…");
  await purgeMediaCdnCache(Array.from(purgeUrls));

  console.log("\n--- SUMMARY ---");
  console.log(`  copied:          ${String(resolved.length)}`);
  console.log(`  rewrites applied:${String(resolved.length)}`);
  console.log(`  jobs enqueued:   ${String(resolved.length)}`);
  console.log(`  deleted objects: ${String(deletedCount)}`);
  console.log(`  kept (shared):   ${String(keptSharedCount)}`);
  console.log(`  urls purged:     ${String(purgeUrls.size)}`);
  if (warnings.length > 0) console.log(`  warnings:        ${String(warnings.length)}`);
}

/**
 * Fetch every page's content (paginated — Supabase caps at 1000 rows/request)
 * and build one concatenated searchable blob per page id, EXCLUDING the target.
 */
async function buildOtherPageBlobs(
  supabase: DbClient,
  targetPageId: string,
): Promise<Map<string, string>> {
  const parts = new Map<string, string[]>();
  const push = (pageId: string, text: string): void => {
    if (pageId === targetPageId) return;
    const arr = parts.get(pageId) ?? [];
    arr.push(text);
    parts.set(pageId, arr);
  };

  for await (const row of paginate<{ id: string; hero_content: unknown }>(
    supabase,
    "pages_v2",
    "id, hero_content",
  )) {
    push(row.id, JSON.stringify(row.hero_content));
  }
  for await (const row of paginate<{ page_id: string; settings: unknown }>(
    supabase,
    "page_settings",
    "page_id, settings",
  )) {
    push(row.page_id, JSON.stringify(row.settings));
  }
  for await (const row of paginate<{
    page_id: string;
    content: unknown;
    design: unknown;
    bg_value: string | null;
  }>(supabase, "sections", "page_id, content, design, bg_value")) {
    push(row.page_id, JSON.stringify([row.content, row.design, row.bg_value]));
  }

  const blobs = new Map<string, string>();
  for (const [pageId, arr] of parts) blobs.set(pageId, arr.join("\n"));
  return blobs;
}

/** Async generator over every row of a table, following the 1000-row REST cap. */
async function* paginate<T>(
  supabase: DbClient,
  table: string,
  columns: string,
): AsyncGenerator<T> {
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .range(from, from + pageSize - 1);
    if (error) throw new Error(`Failed to page ${table}: ${error.message}`);
    const rows = (data ?? []) as T[];
    for (const row of rows) yield row;
    if (rows.length < pageSize) break;
  }
}

/**
 * Rewrite every old→new URL across the target's hero_content, page_settings and
 * each section's content/design/bg_value, and PATCH only the rows that changed.
 */
async function rewriteAndPersist(
  supabase: DbClient,
  pageId: string,
  heroContent: unknown,
  settings: unknown,
  sections: SectionRow[],
  mapping: Map<string, string>,
): Promise<void> {
  const hero = rewriteJsonValue(heroContent, mapping);
  if (hero.changed) {
    const { error } = await supabase
      .from("pages_v2")
      .update({ hero_content: hero.value })
      .eq("id", pageId);
    if (error) throw new Error(`Failed to update pages_v2: ${error.message}`);
    console.log("  updated pages_v2.hero_content");
  }

  const set = rewriteJsonValue(settings, mapping);
  if (set.changed) {
    const { error } = await supabase
      .from("page_settings")
      .update({ settings: set.value })
      .eq("page_id", pageId);
    if (error) throw new Error(`Failed to update page_settings: ${error.message}`);
    console.log("  updated page_settings.settings");
  }

  for (const section of sections) {
    const content = rewriteJsonValue(section.content, mapping);
    const design = rewriteJsonValue(section.design, mapping);
    const bg = rewriteStringValue(section.bg_value, mapping);
    if (!content.changed && !design.changed && !bg.changed) continue;
    const patch: Record<string, unknown> = {};
    if (content.changed) patch.content = content.value;
    if (design.changed) patch.design = design.value;
    if (bg.changed) patch.bg_value = bg.value;
    const { error } = await supabase.from("sections").update(patch).eq("id", section.id);
    if (error) {
      throw new Error(`Failed to update section ${section.id}: ${error.message}`);
    }
    console.log(`  updated section ${section.id}`);
  }
}

const invokedPath = process.argv[1];
const isMain =
  invokedPath !== undefined && import.meta.url === pathToFileURL(invokedPath).href;
if (isMain) void main();
