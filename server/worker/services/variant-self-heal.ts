/**
 * @file server/worker/services/variant-self-heal.ts
 * @description Publish-time safety net for precomputed image variants. The editor
 * asks for variants right after an upload (best effort, client-side), so an image
 * that arrived another way — a JSON import, a script, a failed request — has none,
 * and the published site's `<picture>` sources 404 until hydration falls back to
 * the original (a blank hero on every load). On every export this finds the
 * page's own R2 raster images whose variants are missing and enqueues the
 * idempotent `generate-image-variants` job for them, so the next load is fast.
 * Best effort: never fails the publish.
 */
import { getLogger } from "../../shared/logger.js";
import { mediaKeyFromPublicUrl, mediaObjectExists } from "../../shared/r2-media.js";
import { isPageMediaKey } from "../../shared/media-keys.js";
import { VARIANT_WIDTHS, isRasterKey, isVariantKey, variantKeyForKey } from "../../shared/image-variants.js";
import type { MediaJob } from "./media-job-access.js";

/** Upper bound on images probed per publish (one HEAD each). */
const MAX_KEYS = 500;
/** Concurrent HEAD probes (r2-media's withR2Slot caps the process total too). */
const PROBE_CONCURRENCY = 8;

const URL_IN_TEXT = /https?:\/\/[^\s"'<>()\\]+/g;

/**
 * Every R2 raster original under `pages/{pageId}/` referenced anywhere in `data`
 * — plain URL fields, rich-text HTML and CSS `url()` alike. Variants, other
 * pages' media (e.g. a cloned page) and non-media URLs are skipped: the variant
 * job only accepts keys under the page's own prefix.
 */
export function collectPageRasterKeys(data: unknown, pageId: string, limit = MAX_KEYS): string[] {
  const keys = new Set<string>();
  const visit = (value: unknown): void => {
    if (keys.size >= limit) return;
    if (typeof value === "string") {
      for (const url of value.match(URL_IN_TEXT) ?? []) {
        const key = mediaKeyFromPublicUrl(url)?.split(/[?#]/)[0];
        if (key && isRasterKey(key) && !isVariantKey(key) && isPageMediaKey(key, pageId)) keys.add(key);
        if (keys.size >= limit) return;
      }
    } else if (Array.isArray(value)) {
      for (const item of value) visit(item);
    } else if (value && typeof value === "object") {
      for (const item of Object.values(value)) visit(item);
    }
  };
  visit(data);
  return [...keys];
}

/**
 * The variant the job writes last for an image (largest rung, AVIF): present
 * means the job completed for it.
 */
export function variantProbeKey(key: string): string {
  const largest = VARIANT_WIDTHS[VARIANT_WIDTHS.length - 1] ?? 2560;
  return variantKeyForKey(key, largest, "lossy", "avif");
}

/** The keys whose probe variant does not exist. A failed probe counts as present (no retry storm). */
export async function findKeysMissingVariants(
  keys: readonly string[],
  exists: (key: string) => Promise<boolean> = mediaObjectExists,
): Promise<string[]> {
  const missing: string[] = [];
  for (let i = 0; i < keys.length; i += PROBE_CONCURRENCY) {
    const batch = keys.slice(i, i + PROBE_CONCURRENCY);
    const present = await Promise.all(batch.map((key) => exists(variantProbeKey(key)).catch(() => true)));
    batch.forEach((key, index) => { if (!present[index]) missing.push(key); });
  }
  return missing;
}

export interface SelfHealInput {
  /** Page + blog data as exported (anything URL-bearing). */
  data: unknown;
  pageId: string;
  /** The publishing user — the variant job re-checks their edit right. */
  userId: string;
  enqueue: (jobs: MediaJob[]) => Promise<void>;
  exists?: (key: string) => Promise<boolean>;
}

/** Enqueue variant jobs for the page's images that have none. Returns how many were enqueued. */
export async function selfHealImageVariants(input: SelfHealInput): Promise<number> {
  const keys = collectPageRasterKeys(input.data, input.pageId);
  if (keys.length === 0) return 0;
  const missing = await findKeysMissingVariants(keys, input.exists);
  if (missing.length > 0) {
    // purgeCdn: the published site has likely requested these variants already,
    // and Cloudflare caches the 404s for hours.
    await input.enqueue(missing.map((key) => ({ key, pageId: input.pageId, userId: input.userId, purgeCdn: true })));
    getLogger().info({ pageId: input.pageId, checked: keys.length, enqueued: missing.length }, "variant self-heal: enqueued missing image variants");
  }
  return missing.length;
}
