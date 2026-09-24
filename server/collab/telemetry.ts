/**
 * @file server/collab/telemetry.ts
 * @description Clinical, low-noise Sentry capture for the collab SAVE/HYDRATE path.
 *
 * The projection retries on every debounced store (~2s), so a permanently-wedged page
 * would spam the same error thousands of times/hour. On the free Sentry tier that is a
 * quota killer even though Sentry GROUPS them into one issue (each event still counts).
 * So every collab capture goes through {@link captureCollabOnce}, which DEDUPES by a
 * caller-supplied key held in an in-memory Set for the process lifetime: a stuck page
 * emits ONE event per distinct failure signature until the collab process restarts
 * (deploys re-alert, which is useful). Sentry itself is DSN-gated (initSentry no-ops
 * without SENTRY_DSN), so `captureException` here is a safe no-op in dev/tests.
 *
 * Deliberately NOT instrumented: expected `persist_page_ydoc` "authority changed"
 * rejections (normal during operator drains), 4xx/validation, and any client path.
 */
import * as Sentry from "@sentry/node";

const seen = new Set<string>();
const MAX_SEEN = 10_000;

/**
 * Capture a collab save/hydrate failure to Sentry at most once per `dedupeKey` (per
 * process lifetime). `tags.source` defaults to "collab"; `undefined` tag values are dropped.
 */
export function captureCollabOnce(
  dedupeKey: string,
  error: unknown,
  tags: Record<string, string | undefined>,
): void {
  if (seen.has(dedupeKey)) return;
  if (seen.size >= MAX_SEEN) seen.clear(); // bound memory; worst case = re-alert once
  seen.add(dedupeKey);

  const cleanTags: Record<string, string> = { source: "collab" };
  for (const [k, v] of Object.entries(tags)) if (v !== undefined) cleanTags[k] = v;

  Sentry.captureException(error instanceof Error ? error : new Error(String(error)), {
    level: "error",
    tags: cleanTags,
  });
}
