import * as Sentry from "@sentry/node";

/** The Cloudflare → web origin credential header; must never reach Sentry. */
const ORIGIN_SECRET_HEADER = "x-sdc-origin-verify";
/** The same header as a span attribute key (`-` or `_` separators, any case). */
const ORIGIN_SECRET_ATTRIBUTE = /x[-_]sdc[-_]origin[-_]verify/i;

/** The streamed-span payload `beforeSendSpan` receives (not re-exported by @sentry/node). */
type StreamedSpan = Parameters<NonNullable<Sentry.NodeOptions["beforeSendSpan"]>>[0];

function stripEditorOriginSecret<T extends Sentry.Event>(event: T): T {
  // Header collection is off (dataCollection below), but an error event can still
  // carry request headers from other sources. Keep the editor's origin credential
  // out of every error payload regardless.
  if (event.request?.headers) {
    event.request.headers = Object.fromEntries(
      Object.entries(event.request.headers).filter(([name]) => name.toLowerCase() !== ORIGIN_SECRET_HEADER),
    );
  }
  return event;
}

/**
 * Span-side twin of {@link stripEditorOriginSecret}. Sentry 11 streams spans by
 * default and ignores `beforeSendTransaction`, so a header captured as a span
 * attribute (`http.request.header.x-sdc-origin-verify` / `…x_sdc_origin_verify`)
 * is dropped here instead. Tracing is off in production today (sample rate 0); this
 * keeps the credential safe if it is ever enabled.
 */
function stripOriginSecretFromSpan(span: StreamedSpan): StreamedSpan {
  span.attributes = Object.fromEntries(
    Object.entries(span.attributes).filter(([key]) => !ORIGIN_SECRET_ATTRIBUTE.test(key)),
  );
  return span;
}

/**
 * Sentry 11 replaced `sendDefaultPii: false` with per-category data collection
 * whose defaults collect MORE than before (user info, cookies, headers, bodies,
 * query strings, …). Keep the previous privacy posture explicitly: none of these
 * leave the process.
 */
const NO_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: false,
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
} satisfies Sentry.NodeOptions["dataCollection"];

/**
 * Shared Sentry initializer for the Node services (web + worker + collab + stats).
 *
 * Reads `process.env` DIRECTLY rather than the zod-parsed `env` objects on
 * purpose: this must run as the very first thing a service does (preloaded with
 * `node --import`, before route/express imports, so auto-instrumentation can hook
 * them), and the worker degrades to "stub mode" when its env fails to validate —
 * reading process.env here keeps Sentry live even in that branch, so a boot/env
 * crash still reports.
 *
 * No-ops when `SENTRY_DSN` is unset (local dev, tests), so nothing is sent and
 * no network handles are opened.
 *
 * @param component Which service this is, attached as a `component` tag so one
 *   shared Sentry project can distinguish web vs worker vs collab events.
 */
export function initSentry(component: "web" | "worker" | "collab" | "stats"): void {
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;

  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV ?? "development",
    // Railway injects the deploy commit SHA; use it as the release when present
    // so events are attributable to a specific deploy (undefined is fine).
    release: process.env.RAILWAY_GIT_COMMIT_SHA,
    // Errors-only by default; opt into performance tracing via env, no code change.
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? "0"),
    dataCollection: NO_DATA_COLLECTION,
    initialScope: { tags: { component } },
    ...(component === "web" ? {
      beforeSend: stripEditorOriginSecret,
      beforeSendSpan: stripOriginSecretFromSpan,
    } : {}),
  });
}
