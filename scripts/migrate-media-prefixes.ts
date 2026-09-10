import { DEAD_LETTER_QUEUE, QUEUES, queuePolicy } from "../server/shared/queue-policy.js";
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
 * TWO-PHASE FLOW (recommended — the DB rewrite lands immediately, but the LIVE
 * exported bundle keeps referencing the OLD urls until it is re-published, so an
 * immediate delete can break a live site's images). Split the delete out:
 *   1. `--apply --skip-delete` — copy + rewrite + enqueue + purge NEW urls, but
 *      DO NOT delete anything. Prints a machine-readable DELETE-AFTER-REPUBLISH
 *      block with the exclusive old keys to remove later.
 *   2. Re-publish the site and verify it live.
 *   3. `--delete-keys-b64 <BASE64> --apply` — a standalone mode that RE-VERIFIES
 *      each key is no longer referenced by ANY page (defense in depth), then
 *      deletes the old original + its variants and purges them.
 *
 * Usage:
 *   npm run migrate:media-prefixes -- --page <pageId>                    # dry run (default)
 *   npm run migrate:media-prefixes -- --page <pageId> --apply            # copy+rewrite (preserves originals)
 *   npm run migrate:media-prefixes -- --page <pageId> --apply --skip-delete   # phase 1 (no delete)
 *   npm run migrate:media-prefixes -- --delete-keys-b64 <BASE64>         # phase 3 dry run
 *   npm run migrate:media-prefixes -- --delete-keys-b64 <BASE64> --apply # phase 3 delete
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
import { releasePgBoss } from "../server/shared/pg-boss-lifecycle.js";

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
  // mediaBaseUrl is escaped via escapeRegExp and the rest is a static literal, so
  // the constructed pattern is safe (no injection, no catastrophic backtracking).
  // eslint-disable-next-line security/detect-non-literal-regexp -- input is regex-escaped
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

interface PageTranslationRow {
  id: string;
  hero_content: unknown;
}

interface SectionTranslationRow {
  id: string;
  content: unknown;
}

/**
 * Every content surface of the TARGET page that can hold a media URL. Loaded
 * once for discovery and reused verbatim by {@link rewriteAndPersist} so the
 * rewrite covers exactly what the shared-check scans.
 */
interface TargetSurfaces {
  heroContent: unknown;
  customCss: string | null;
  customHeadHtml: string | null;
  settings: unknown;
  ogImageUrl: string | null;
  faviconUrl: string | null;
  sections: SectionRow[];
  pageTranslations: PageTranslationRow[];
  sectionTranslations: SectionTranslationRow[];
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

// ── Delete-key selection ─────────────────────────────────────────────────────

/**
 * From the objects listed under an old original's key prefix, select ONLY the
 * old original itself plus its OWN generated variants (`{oldKey}__w{n}.webp` /
 * `.nl.webp`). A sibling object whose name merely starts with `oldKey` (e.g.
 * `oldKey + "2.jpg"`) is a DIFFERENT object and is never selected.
 */
export function variantDeletionKeys(oldKey: string, candidates: string[]): string[] {
  const variantPrefix = `${oldKey}__w`;
  return candidates.filter(
    (k) => k === oldKey || (k.startsWith(variantPrefix) && isVariantKey(k)),
  );
}

/**
 * The old keys that phase D would delete: exactly the EXCLUSIVE (non-shared)
 * originals that were actually migrated. Shared originals are copy-only (never
 * deleted); missing-source keys never make it into `resolved` at all, so they're
 * excluded structurally. This is the set encoded into the DELETE-AFTER-REPUBLISH
 * block for the deferred delete step.
 */
export function deletableOldKeys(
  resolved: { oldKey: string; shared: boolean }[],
): string[] {
  return resolved.filter((m) => !m.shared).map((m) => m.oldKey);
}

/** Encode a key list as base64 of its JSON string-array form. */
export function encodeDeleteKeysB64(keys: string[]): string {
  return Buffer.from(JSON.stringify(keys), "utf8").toString("base64");
}

/**
 * Inverse of {@link encodeDeleteKeysB64}. Throws if the decoded payload is not a
 * JSON array of strings — the deferred delete mode must never operate on a
 * malformed/tampered blob.
 */
export function decodeDeleteKeysB64(b64: string): string[] {
  const json = Buffer.from(b64, "base64").toString("utf8");
  const parsed: unknown = JSON.parse(json);
  if (
    !Array.isArray(parsed) ||
    !parsed.every((k): k is string => typeof k === "string")
  ) {
    throw new Error("decoded payload is not a JSON array of strings");
  }
  return parsed;
}

/**
 * Render the machine-readable block printed after a `--skip-delete` (and after a
 * full `--apply`, for records) run: the delimited instructions plus the base64
 * of the old keys to delete once the site has been re-published.
 */
export function formatDeleteAfterRepublishBlock(oldKeys: string[]): string {
  return [
    "=== DELETE-AFTER-REPUBLISH ===",
    "Re-publish the site, verify it live, then run:",
    "  tsx scripts/migrate-media-prefixes.ts --delete-keys-b64 <BASE64> --apply",
    `BASE64: ${encodeDeleteKeysB64(oldKeys)}`,
    "=== END ===",
  ].join("\n");
}

/**
 * Split candidate delete keys into `safe` (referenced by NO page in `pageBlobs`)
 * and `kept` (still referenced somewhere → must not be deleted). The deferred
 * delete mode builds `pageBlobs` from a fresh ALL-pages scan (nothing excluded),
 * so a key still live anywhere — e.g. because the site wasn't actually
 * re-published — is refused.
 */
export function partitionKeysBySharing(
  keys: string[],
  pageBlobs: Map<string, string>,
): { safe: string[]; kept: string[] } {
  const safe: string[] = [];
  const kept: string[] = [];
  for (const key of keys) {
    if (isKeySharedByOtherPage(key, pageBlobs)) kept.push(key);
    else safe.push(key);
  }
  return { safe, kept };
}

// ── JSON / string rewrite ────────────────────────────────────────────────────

/**
 * Order a URL mapping's entries by DESCENDING old-URL length so a URL that is a
 * string prefix of another (e.g. the original vs. its `…__w600.webp` variant
 * URL) is replaced first and can never be partially corrupted by a shorter,
 * overlapping replacement.
 */
export function orderedMappingEntries(
  mapping: Map<string, string>,
): [string, string][] {
  return Array.from(mapping.entries()).sort((a, b) => b[0].length - a[0].length);
}

export function rewriteJsonValue(
  value: unknown,
  mapping: Map<string, string>,
): { value: unknown; changed: boolean } {
  const before = JSON.stringify(value);
  if (typeof before !== "string") return { value, changed: false };
  let after = before;
  for (const [oldUrl, newUrl] of orderedMappingEntries(mapping)) {
    after = after.split(oldUrl).join(newUrl);
  }
  if (after === before) return { value, changed: false };
  return { value: JSON.parse(after), changed: true };
}

export function rewriteStringValue(
  value: string | null,
  mapping: Map<string, string>,
): { value: string | null; changed: boolean } {
  if (value === null) return { value, changed: false };
  let after = value;
  for (const [oldUrl, newUrl] of orderedMappingEntries(mapping)) {
    after = after.split(oldUrl).join(newUrl);
  }
  return { value: after, changed: after !== value };
}

// ── Env + CLI ────────────────────────────────────────────────────────────────

type Cli =
  | { mode: "migrate"; pageId: string; apply: boolean; skipDelete: boolean }
  | { mode: "delete"; keysB64: string; apply: boolean };

export function parseArgs(argv: string[]): Cli | null {
  let pageId: string | null = null;
  let keysB64: string | null = null;
  let apply = false;
  let skipDelete = true;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") apply = true;
    else if (arg === "--skip-delete") skipDelete = true;
    else if (arg === "--page") {
      pageId = argv[i + 1] ?? null;
      i += 1;
    } else if (arg?.startsWith("--page=")) {
      pageId = arg.slice("--page=".length);
    } else if (arg === "--delete-keys-b64") {
      keysB64 = argv[i + 1] ?? null;
      i += 1;
    } else if (arg?.startsWith("--delete-keys-b64=")) {
      keysB64 = arg.slice("--delete-keys-b64=".length);
    }
  }
  // Delete mode is standalone: it needs no --page and ignores copy/rewrite.
  if (keysB64) return { mode: "delete", keysB64, apply };
  if (pageId) return { mode: "migrate", pageId, apply, skipDelete };
  return null;
}

const USAGE = [
  "Usage:",
  "  migrate:media-prefixes -- --page <pageId>                        # dry run (default)",
  "  migrate:media-prefixes -- --page <pageId> --apply                # copy+rewrite (preserves originals)",
  "  migrate:media-prefixes -- --page <pageId> --apply --skip-delete  # phase 1: copy+rewrite, NO delete",
  "  migrate:media-prefixes -- --delete-keys-b64 <BASE64>             # phase 3 dry run (safety re-check only)",
  "  migrate:media-prefixes -- --delete-keys-b64 <BASE64> --apply     # phase 3: delete after re-publish",
  "",
  "Recommended two-phase flow: `--apply --skip-delete` → re-publish + verify → `--delete-keys-b64 … --apply`.",
].join("\n");

// ── Main ─────────────────────────────────────────────────────────────────────

async function main(): Promise<void> {
  const cli = parseArgs(process.argv.slice(2));
  if (!cli) {
    console.error(USAGE);
    process.exit(1);
  }

  // Both modes need Supabase (reference scan) + R2 (object I/O).
  const supabaseUrl = process.env.VITE_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error(
      "Missing VITE_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY — run with .env " +
        "loaded: `npm run migrate:media-prefixes -- …`.",
    );
    process.exit(1);
  }
  if (!isR2MediaConfigured()) {
    console.error(
      "R2 not configured — set R2_ENDPOINT, R2_ACCESS_KEY, R2_SECRET_KEY.",
    );
    process.exit(1);
  }
  const supabase = makeClient(supabaseUrl, serviceKey);

  if (cli.mode === "delete") {
    let keys: string[];
    try {
      keys = decodeDeleteKeysB64(cli.keysB64);
    } catch (error) {
      console.error(
        `Invalid --delete-keys-b64: ${error instanceof Error ? error.message : String(error)}`,
      );
      process.exit(1);
    }
    await runDelete(supabase, keys, cli.apply);
    return;
  }

  // Migrate mode additionally needs the pg-boss queue for variant regen.
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("Missing DATABASE_URL — cannot reach the pg-boss queue.");
    process.exit(1);
  }
  await runMigrate(supabase, databaseUrl, cli.pageId, cli.apply, cli.skipDelete);
}

/**
 * Deferred delete mode (`--delete-keys-b64`). Re-verifies each candidate against
 * a FRESH all-pages reference scan (nothing excluded) and only deletes keys that
 * are no longer referenced anywhere — the guard that makes a post-republish
 * delete safe. Dry-run by default; `--apply` performs the deletes.
 */
async function runDelete(
  supabase: DbClient,
  keys: string[],
  apply: boolean,
): Promise<void> {
  console.log(`Deferred delete mode: ${String(keys.length)} candidate key(s).`);
  console.log(`Mode: ${apply ? "APPLY (mutating)" : "DRY RUN (default)"}\n`);

  console.log("Re-scanning ALL pages for live references…");
  const allPageBlobs = await buildOtherPageBlobs(supabase, "");
  const { safe, kept } = partitionKeysBySharing(keys, allPageBlobs);

  for (const k of kept) {
    console.log(`  KEPT (still referenced by a page — NOT deleted): ${k}`);
  }

  let deletedObjects = 0;
  let missingCount = 0;
  const purgeUrls = new Set<string>();
  for (const oldKey of safe) {
    if (!(await mediaObjectExists(oldKey))) {
      console.log(`  MISSING (no longer in R2, skipped): ${oldKey}`);
      missingCount += 1;
      continue;
    }
    const siblings = await listKeysByPrefix(oldKey);
    const toDelete = variantDeletionKeys(oldKey, siblings);
    for (const k of toDelete) purgeUrls.add(mediaPublicUrlForKey(k));
    if (apply) {
      const n = await deleteMediaObjects(toDelete);
      deletedObjects += n;
      console.log(`  deleted ${String(n)} object(s) for ${oldKey}`);
    } else {
      deletedObjects += toDelete.length;
      console.log(`  would delete ${String(toDelete.length)} object(s) for ${oldKey}`);
    }
  }

  if (apply && purgeUrls.size > 0) {
    console.log("Purging CDN cache…");
    await purgeMediaCdnCache(Array.from(purgeUrls));
  }

  console.log("\n--- DELETE SUMMARY ---");
  console.log(`  ${apply ? "deleted" : "would delete"} objects:   ${String(deletedObjects)}`);
  console.log(`  kept (still referenced): ${String(kept.length)}`);
  console.log(`  missing (already gone):  ${String(missingCount)}`);
  if (!apply) {
    console.log("\nDRY RUN — no changes made. Re-run with --apply to delete.");
  }
}

/**
 * Migrate mode (`--page`). Copies each foreign original into the page's own
 * prefix, rewrites+persists content, enqueues variant regen, and — unless
 * `--skip-delete` — deletes the exclusive old originals. Dry-run by default.
 */
async function runMigrate(
  supabase: DbClient,
  databaseUrl: string,
  pageId: string,
  apply: boolean,
  skipDelete: boolean,
): Promise<void> {
  const mediaBaseUrl = mediaPublicUrlForKey("").replace(/\/$/, "");

  console.log(`Target page: ${pageId}`);
  console.log(
    `Mode: ${apply ? (skipDelete ? "APPLY --skip-delete (copy+rewrite, no delete)" : "APPLY (mutating)") : "DRY RUN (default)"}`,
  );
  console.log(`Media CDN base: ${mediaBaseUrl}\n`);

  // 1. Load EVERY content surface of the target page that can hold a media URL.
  const { data: pageRow, error: pageErr } = await supabase
    .from("pages_v2")
    .select("id, hero_content, custom_css, custom_head_html")
    .eq("id", pageId)
    .single();
  if (pageErr || !pageRow) {
    console.error(`Page not found: ${pageId}: ${pageErr?.message ?? ""}`);
    process.exit(1);
  }
  const page = pageRow as {
    hero_content: unknown;
    custom_css: string | null;
    custom_head_html: string | null;
  };

  const { data: settingsRow } = await supabase
    .from("page_settings")
    .select("settings, og_image_url, favicon_url")
    .eq("page_id", pageId)
    .maybeSingle();
  const settingsData = settingsRow as {
    settings: unknown;
    og_image_url: string | null;
    favicon_url: string | null;
  } | null;

  const { data: sectionData, error: sectionErr } = await supabase
    .from("sections")
    .select("id, content, design, bg_value, bg_type")
    .eq("page_id", pageId);
  if (sectionErr) {
    console.error(`Failed to load sections: ${sectionErr.message}`);
    process.exit(1);
  }
  const sections = (sectionData ?? []) as SectionRow[];
  const sectionIds = sections.map((s) => s.id);

  const { data: pageTxData, error: pageTxErr } = await supabase
    .from("page_translations")
    .select("id, hero_content")
    .eq("page_id", pageId);
  if (pageTxErr) {
    console.error(`Failed to load page_translations: ${pageTxErr.message}`);
    process.exit(1);
  }
  const pageTranslations = (pageTxData ?? []) as PageTranslationRow[];

  let sectionTranslations: SectionTranslationRow[] = [];
  if (sectionIds.length > 0) {
    const { data: sectionTxData, error: sectionTxErr } = await supabase
      .from("section_translations")
      .select("id, content")
      .in("section_id", sectionIds);
    if (sectionTxErr) {
      console.error(`Failed to load section_translations: ${sectionTxErr.message}`);
      process.exit(1);
    }
    sectionTranslations = (sectionTxData ?? []) as SectionTranslationRow[];
  }

  const surfaces: TargetSurfaces = {
    heroContent: page.hero_content,
    customCss: page.custom_css,
    customHeadHtml: page.custom_head_html,
    settings: settingsData ? settingsData.settings : null,
    ogImageUrl: settingsData ? settingsData.og_image_url : null,
    faviconUrl: settingsData ? settingsData.favicon_url : null,
    sections,
    pageTranslations,
    sectionTranslations,
  };

  // 2. Extract + dedupe every media key referenced by ANY target surface.
  const targetBlob = JSON.stringify([
    surfaces.heroContent,
    surfaces.customCss,
    surfaces.customHeadHtml,
    surfaces.settings,
    surfaces.ogImageUrl,
    surfaces.faviconUrl,
    surfaces.sections.map((s) => [s.content, s.design, s.bg_value]),
    surfaces.pageTranslations.map((t) => t.hero_content),
    surfaces.sectionTranslations.map((t) => t.content),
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

  // The old keys that (deferred) deletion targets: exclusive migrated originals.
  const deletable = deletableOldKeys(resolved);

  // ── APPLY ──────────────────────────────────────────────────────────────────
  console.log(
    `\n--- APPLY${skipDelete ? " (--skip-delete)" : ""} ---\n`,
  );

  // Phase A: copy each source object to its destination.
  console.log("Copying objects…");
  const mapping = new Map<string, string>();
  const newUrls = new Set<string>();
  for (const m of resolved) {
    console.log(`  copy ${m.oldKey} → ${m.newKey}`);
    const { body, contentType } = await getMediaObject(m.oldKey);
    await putMediaObject(m.newKey, body, contentType ?? "application/octet-stream");
    mapping.set(m.oldUrl, m.newUrl);
    newUrls.add(m.newUrl);
  }

  // Phase B: rewrite + persist content BEFORE any delete, so nothing ever
  // references a deleted object.
  console.log("Rewriting content URLs…");
  await rewriteAndPersist(supabase, pageId, surfaces, mapping);

  // Phase C: enqueue variant regeneration for every destination key.
  console.log("Enqueuing generate-image-variants jobs…");
  const PgBoss = (await import("pg-boss")).default;
  // One-shot enqueue: a single client is enough, and this run shares the
  // Supabase session pooler with the deployed web + worker (budget in
  // railway.worker.toml). No cron/maintenance either — the worker owns those.
  const bossOptions = {
    connectionString: databaseUrl,
    max: 1,
    schedule: false,
    supervise: false,
    connectionTimeoutMillis: 10_000,
  };
  const boss = new PgBoss(bossOptions);
  try {
    await boss.start();
    await boss.createQueue(DEAD_LETTER_QUEUE);
    await boss.createQueue(QUEUES.generateImageVariants);
    for (const m of resolved) {
      await boss.send(
        QUEUES.generateImageVariants,
        { key: m.newKey, trustedMaintenance: true },
        queuePolicy(QUEUES.generateImageVariants),
      );
    }
  } finally {
    // Also runs on a failed start()/send(): pg-boss's own stop() is a no-op
    // after a failed start, so this closes the pool directly (bounded).
    await releasePgBoss(boss);
  }

  if (skipDelete) {
    // Phase E (skip-delete): purge only the NEW urls — the OLD objects stay put
    // so the not-yet-republished live bundle keeps resolving. Delete happens
    // later via the DELETE-AFTER-REPUBLISH block below.
    console.log("Purging CDN cache (new urls)…");
    await purgeMediaCdnCache(Array.from(newUrls));

    console.log("\n--- SUMMARY (--skip-delete) ---");
    console.log(`  copied:           ${String(resolved.length)}`);
    console.log(`  rewrites applied: ${String(resolved.length)}`);
    console.log(`  jobs enqueued:    ${String(resolved.length)}`);
    console.log(`  deleted objects:  0 (deferred)`);
    console.log(`  new urls purged:  ${String(newUrls.size)}`);
    if (warnings.length > 0) console.log(`  warnings:         ${String(warnings.length)}`);
    printDeleteAfterRepublish(deletable);
    return;
  }

  // Phase D: delete old originals + variants — ONLY for exclusive (non-shared).
  console.log("Deleting old originals (exclusive only)…");
  const purgeUrls = new Set<string>(newUrls);
  for (const m of resolved) purgeUrls.add(m.oldUrl);
  let deletedCount = 0;
  let keptSharedCount = 0;
  for (const m of resolved) {
    if (m.shared) {
      console.log(`  keep (shared): ${m.oldKey}`);
      keptSharedCount += 1;
      continue;
    }
    const siblings = await listKeysByPrefix(m.oldKey);
    const toDelete = variantDeletionKeys(m.oldKey, siblings);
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
  // Also emit the block for records (harmless — these were just deleted).
  printDeleteAfterRepublish(deletable);
}

/** Print the DELETE-AFTER-REPUBLISH block, or a note when nothing is deletable. */
function printDeleteAfterRepublish(deletable: string[]): void {
  if (deletable.length === 0) {
    console.log("\n(No exclusive originals to delete after re-publish.)");
    return;
  }
  console.log(`\n${formatDeleteAfterRepublishBlock(deletable)}`);
}

/**
 * Fetch EVERY media-bearing content surface of EVERY page (paginated — Supabase
 * caps at 1000 rows/request) and build one concatenated searchable blob per page
 * id, EXCLUDING the target. Surfaces mirror {@link rewriteAndPersist} exactly so
 * the shared-check never under-reports a reference the rewrite would touch:
 * pages_v2 (hero_content, custom_css, custom_head_html), page_settings
 * (settings, og_image_url, favicon_url), sections (content, design, bg_value),
 * page_translations (hero_content) and section_translations (content, attributed
 * to their owning page via the sections id→page_id map).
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

  for await (const row of paginate<{
    id: string;
    hero_content: unknown;
    custom_css: string | null;
    custom_head_html: string | null;
  }>(supabase, "pages_v2", "id, hero_content, custom_css, custom_head_html")) {
    push(row.id, JSON.stringify([row.hero_content, row.custom_css, row.custom_head_html]));
  }
  for await (const row of paginate<{
    page_id: string;
    settings: unknown;
    og_image_url: string | null;
    favicon_url: string | null;
  }>(supabase, "page_settings", "page_id, settings, og_image_url, favicon_url")) {
    push(row.page_id, JSON.stringify([row.settings, row.og_image_url, row.favicon_url]));
  }
  // sections: also build the section-id → page-id map for section_translations.
  const sectionToPage = new Map<string, string>();
  for await (const row of paginate<{
    id: string;
    page_id: string;
    content: unknown;
    design: unknown;
    bg_value: string | null;
  }>(supabase, "sections", "id, page_id, content, design, bg_value")) {
    sectionToPage.set(row.id, row.page_id);
    push(row.page_id, JSON.stringify([row.content, row.design, row.bg_value]));
  }
  for await (const row of paginate<{ page_id: string; hero_content: unknown }>(
    supabase,
    "page_translations",
    "page_id, hero_content",
  )) {
    push(row.page_id, JSON.stringify(row.hero_content));
  }
  for await (const row of paginate<{ section_id: string; content: unknown }>(
    supabase,
    "section_translations",
    "section_id, content",
  )) {
    const pageId = sectionToPage.get(row.section_id);
    // A translation whose section we couldn't attribute (unexpected) is scoped
    // to a synthetic id so it still counts as "some other page" (fail-safe:
    // over-reports sharing → keeps the object, never a false delete).
    push(pageId ?? `__orphan_section:${row.section_id}`, JSON.stringify(row.content));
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
 * Rewrite every old→new URL across ALL of the target page's media-bearing
 * surfaces and PATCH only the rows/columns that changed:
 * pages_v2 (hero_content jsonb, custom_css / custom_head_html text),
 * page_settings (settings jsonb, og_image_url / favicon_url text),
 * each section (content / design jsonb, bg_value text),
 * each page_translations row (hero_content jsonb) and
 * each section_translations row (content jsonb).
 */
async function rewriteAndPersist(
  supabase: DbClient,
  pageId: string,
  surfaces: TargetSurfaces,
  mapping: Map<string, string>,
): Promise<void> {
  // pages_v2: hero_content (jsonb) + custom_css / custom_head_html (text).
  const hero = rewriteJsonValue(surfaces.heroContent, mapping);
  const customCss = rewriteStringValue(surfaces.customCss, mapping);
  const customHeadHtml = rewriteStringValue(surfaces.customHeadHtml, mapping);
  if (hero.changed || customCss.changed || customHeadHtml.changed) {
    const patch: Record<string, unknown> = {};
    if (hero.changed) patch.hero_content = hero.value;
    if (customCss.changed) patch.custom_css = customCss.value;
    if (customHeadHtml.changed) patch.custom_head_html = customHeadHtml.value;
    const { error } = await supabase.from("pages_v2").update(patch).eq("id", pageId);
    if (error) throw new Error(`Failed to update pages_v2: ${error.message}`);
    console.log(`  updated pages_v2 (${Object.keys(patch).join(", ")})`);
  }

  // page_settings: settings (jsonb) + og_image_url / favicon_url (text).
  const settings = rewriteJsonValue(surfaces.settings, mapping);
  const ogImage = rewriteStringValue(surfaces.ogImageUrl, mapping);
  const favicon = rewriteStringValue(surfaces.faviconUrl, mapping);
  if (settings.changed || ogImage.changed || favicon.changed) {
    const patch: Record<string, unknown> = {};
    if (settings.changed) patch.settings = settings.value;
    if (ogImage.changed) patch.og_image_url = ogImage.value;
    if (favicon.changed) patch.favicon_url = favicon.value;
    const { error } = await supabase
      .from("page_settings")
      .update(patch)
      .eq("page_id", pageId);
    if (error) throw new Error(`Failed to update page_settings: ${error.message}`);
    console.log(`  updated page_settings (${Object.keys(patch).join(", ")})`);
  }

  for (const section of surfaces.sections) {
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

  for (const tx of surfaces.pageTranslations) {
    const heroTx = rewriteJsonValue(tx.hero_content, mapping);
    if (!heroTx.changed) continue;
    const { error } = await supabase
      .from("page_translations")
      .update({ hero_content: heroTx.value })
      .eq("id", tx.id);
    if (error) {
      throw new Error(`Failed to update page_translation ${tx.id}: ${error.message}`);
    }
    console.log(`  updated page_translation ${tx.id}`);
  }

  for (const tx of surfaces.sectionTranslations) {
    const contentTx = rewriteJsonValue(tx.content, mapping);
    if (!contentTx.changed) continue;
    const { error } = await supabase
      .from("section_translations")
      .update({ content: contentTx.value })
      .eq("id", tx.id);
    if (error) {
      throw new Error(`Failed to update section_translation ${tx.id}: ${error.message}`);
    }
    console.log(`  updated section_translation ${tx.id}`);
  }
}

const invokedPath = process.argv[1];
const isMain =
  invokedPath !== undefined && import.meta.url === pathToFileURL(invokedPath).href;
if (isMain) void main();
