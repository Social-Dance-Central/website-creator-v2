/**
 * @file server/worker/services/favicon-asset.ts
 * @description Builds the exported root `/favicon.ico` from the SITE's actual favicon.
 *
 * Historically the export shipped a verbatim, non-square SDC default at
 * `/favicon.ico` for every site (EXPORT_MANIFEST.staticAssets), which mismatched the
 * per-site `<link rel="icon">`. This module resolves the page's real favicon — the
 * exact same source the `<link rel="icon">` uses (resolveRawFavicon) — and emits its
 * bytes at `/favicon.ico` so a direct probe of that path returns the site's own icon.
 *
 * The favicon reference can be:
 *  - an absolute http(s) URL (R2/production, where media is NOT localized) → downloaded
 *  - a `/media/...` path (no-R2 fallback, media already downloaded) → read from disk
 *  - a `data:` URI → decoded
 *  - a `/branding/...` path or empty (unbranded) → read from the repo's public/ assets
 *
 * Any failure falls back to the bundled SDC favicon so `/favicon.ico` ALWAYS exists.
 */

import { readFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import type { DiskFile, InMemoryFile } from "../../shared/types.js";
import { safeFetch } from "../../shared/safe-download.js";
import { getLogger } from "../../shared/logger.js";
import { normalizeFaviconPath, resolveRawFavicon } from "../templates/scaffold.js";

/** Bytes fetched for a remote favicon are capped well below the media limit. */
const MAX_FAVICON_BYTES = 5 * 1024 * 1024;
const FAVICON_TIMEOUT_MS = 15_000;

/** Repo-relative source of the last-resort default favicon (see EXPORT_MANIFEST). */
const DEFAULT_FAVICON_SOURCE = "public/branding/sdc-favicon.png";

/** Export path/output for the emitted file (the `public/` prefix is the sink convention). */
const FAVICON_OUTPUT_PATH = "public/favicon.ico";

export interface BuildFaviconIcoInput {
  projectRoot: string;
  pageData: Record<string, unknown>;
  siteConfig?: { favicon?: string };
  /** Temp export dir where media was streamed (for `/media/...` resolution). */
  exportDir: string;
  /** Media files downloaded in the no-R2 fallback (for `/media/...` resolution). */
  mediaFiles: DiskFile[];
}

export interface BuildFaviconIcoResult {
  /** Always present — falls back to the bundled SDC favicon on any error. */
  file: InMemoryFile;
  /** Non-fatal warning message when the site favicon could not be used. */
  error?: string;
}

/** Wrap raw favicon bytes as the base64 InMemoryFile emitted at `public/favicon.ico`. */
function toInMemory(bytes: Buffer): InMemoryFile {
  return {
    path: FAVICON_OUTPUT_PATH,
    content: bytes.toString("base64"),
    encoding: "base64",
  };
}

/** Read the bundled SDC default favicon bytes from the repo. */
function readDefaultFavicon(projectRoot: string): Buffer {
  return readFileSync(join(projectRoot, DEFAULT_FAVICON_SOURCE));
}

/**
 * Read a file, asserting the resolved absolute path stays within `base`. `rel` is
 * owner-controlled: `favicon`/`logo` are unvalidated strings (src/schemas/page.ts)
 * that round-trip through `hero_content` and reach this readFileSync sink, so a
 * `..`-laden value must NOT be allowed to escape the export root and exfiltrate
 * worker secrets (e.g. `/proc/self/environ` → `SUPABASE_SERVICE_ROLE_KEY`) into the
 * emitted `/favicon.ico`. Defense-in-depth alongside normalizeFaviconPath's allowlist.
 */
function readContained(base: string, rel: string): Buffer {
  const root = resolve(base);
  const abs = resolve(root, rel);
  if (abs !== root && !abs.startsWith(root + sep)) {
    throw new Error(`favicon path escapes ${base}`);
  }
  return readFileSync(abs);
}

/**
 * Decode a `data:` URI's payload into bytes (base64 or percent-encoded). Unlike the
 * http(s) branch (safeFetch's `maxBytes`), nothing upstream bounds a `data:` URI's
 * size, so an oversized payload must be rejected here — otherwise it decodes whole
 * into RAM regardless of MAX_FAVICON_BYTES. Base64 expands ~4/3 over its source
 * bytes, so a char-length pre-check catches most oversized payloads before the
 * allocation; the decoded-length check below is the exact backstop.
 */
function decodeDataUri(uri: string): Buffer {
  const comma = uri.indexOf(",");
  if (comma === -1) throw new Error("malformed data: URI");
  const meta = uri.slice(5, comma);
  const payload = uri.slice(comma + 1);
  if (payload.length > MAX_FAVICON_BYTES * 2) {
    throw new Error("data: favicon exceeds size limit");
  }
  const bytes = meta.includes(";base64")
    ? Buffer.from(payload, "base64")
    : Buffer.from(decodeURIComponent(payload), "utf8");
  if (bytes.length > MAX_FAVICON_BYTES) {
    throw new Error("data: favicon exceeds size limit");
  }
  return bytes;
}

/**
 * Resolve the site's favicon into bytes. Throws on any resolution failure so the
 * caller can fall back to the bundled default.
 */
async function resolveFaviconBytes(input: BuildFaviconIcoInput): Promise<Buffer> {
  const raw = resolveRawFavicon(input.pageData, input.siteConfig ?? {});
  // Empty → normalizeFaviconPath yields the SDC default path; treat as "use default".
  if (!raw) return readDefaultFavicon(input.projectRoot);
  return resolveImageRefBytes(raw, input);
}

/** Where an image reference may be read from during an export (see file header). */
export type ImageRefContext = Pick<BuildFaviconIcoInput, "projectRoot" | "exportDir" | "mediaFiles">;

/**
 * Resolve an owner-provided image reference (http(s) URL, data: URI, /media/… or a
 * rooted public path) into bytes, with the same allowlist, size cap and path
 * containment as the favicon. Shared with the app-mode PWA icon builder. Throws on
 * any failure so callers decide their own fallback.
 */
export async function resolveImageRefBytes(raw: string, input: ImageRefContext): Promise<Buffer> {
  const resolved = normalizeFaviconPath(raw);

  if (resolved.startsWith("data:")) {
    return decodeDataUri(resolved);
  }

  if (resolved.startsWith("http://") || resolved.startsWith("https://")) {
    const response = await safeFetch(resolved, {
      maxBytes: MAX_FAVICON_BYTES,
      timeoutMs: FAVICON_TIMEOUT_MS,
    });
    if (!response.ok) throw new Error(`HTTP ${response.status.toString()}`);
    return Buffer.from(await response.arrayBuffer());
  }

  if (resolved.startsWith("/media/")) {
    // No-R2 fallback: the file was already downloaded into the export.
    const outputPath = `public${resolved}`; // e.g. public/media/foo.png
    const disk = input.mediaFiles.find((f) => f.path === outputPath);
    // `resolved` is owner-controlled (favicon/logo), so contain BOTH the
    // generator-internal diskPath fast-path (an absolute path re-checked against
    // exportDir) and the derived exportDir read to the export root — a `..` payload
    // must never escape it. resolve() leaves an absolute `rel` as-is, so passing the
    // absolute diskPath asserts it stays under exportDir.
    const rel = disk?.diskPath ?? resolved.replace(/^\//, "");
    return readContained(input.exportDir, rel);
  }

  // Any other rooted path (e.g. /branding/sdc-favicon.png) → read from public/.
  return readContained(join(input.projectRoot, "public"), resolved.replace(/^\//, ""));
}

/**
 * Build the exported `/favicon.ico` from the site's real favicon, falling back to the
 * bundled SDC default (never throws — `/favicon.ico` must always be emitted).
 */
export async function buildFaviconIcoFile(
  input: BuildFaviconIcoInput,
): Promise<BuildFaviconIcoResult> {
  try {
    const bytes = await resolveFaviconBytes(input);
    return { file: toInMemory(bytes) };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    getLogger().warn({ err, message }, "favicon.ico: using SDC default (site favicon unusable)");
    // The bundled default is a hard repo invariant; if even that read fails, let it throw.
    return {
      file: toInMemory(readDefaultFavicon(input.projectRoot)),
      error: `favicon.ico fell back to the default: ${message}`,
    };
  }
}
