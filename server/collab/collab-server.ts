/**
 * @file server/collab/collab-server.ts
 * @description Hocuspocus collaboration service + socket authentication (C3b).
 *
 * This constructs the Hocuspocus `Server` that serves each page's authoritative
 * Y.Doc (one room per page id) over websockets. It sits on the C3a persistence
 * core (server/collab/document-persistence.ts): `onLoadDocument` hydrates from
 * {@link loadOrHydrateYDoc}, `onStoreDocument` durably writes via
 * {@link persistYDoc}.
 *
 * SECURITY — `onAuthenticate` is the initial gate and `beforeHandleMessage`
 * periodically revalidates the same token + page permission for live sockets.
 * This is a long-lived process holding the SUPABASE_SERVICE_ROLE_KEY (bypasses
 * RLS) and serving EVERY tenant's documents. `onAuthenticate` is the single
 * thing preventing cross-tenant access, so it FAILS CLOSED: any validation or
 * authorization failure throws, and Hocuspocus rejects the connection. Internal
 * error details are logged server-side only — never surfaced to the client.
 *
 * The hooks are exposed as factory functions (`makeOnAuthenticate`,
 * `makeOnLoadDocument`, `makeOnStoreDocument`) that take their collaborators
 * (the service-role Supabase client + the persistence fns) as injected
 * arguments, so the auth accept/reject matrix and the load/store behavior can be
 * unit-tested without a running websocket server or a real database.
 */
import type { IncomingMessage, ServerResponse } from "node:http";

import { Server, type Hocuspocus } from "@hocuspocus/server";
import type { CloseEvent } from "@hocuspocus/common";
import type { SupabaseClient } from "@supabase/supabase-js";
import * as Y from "yjs";
import { z } from "zod";

import {
  createServiceRoleClient,
  getYDocAuthorityEpoch,
  loadOrHydrateYDoc,
  persistYDoc,
} from "./document-persistence.js";
import { projectYDocToNormalized, type ProjectionResult } from "./projection.js";
import { getLogger } from "../shared/logger.js";

/** Context attached to an authenticated connection (returned by onAuthenticate). */
export interface CollabContext {
  userId: string;
  accessToken: string;
  authorizedAt: number;
}

/** Signature of the C3a hydrate/load fn — injectable for tests. */
export type LoadDocumentFn = (pageId: string) => Promise<Uint8Array>;
/** Signature of the C3a persist fn — injectable for tests. */
export type PersistDocumentFn = (
  pageId: string,
  update: Uint8Array,
  authorityEpoch: number,
) => Promise<void>;
/**
 * Signature of the C4a projection fn (Y.Doc → normalized rows) — injectable for
 * tests. Returns the discriminated {@link ProjectionResult} so BOTH callers can
 * act on the outcome: the C4b publish flush turns an `aborted`/`error` into a
 * non-2xx (client ABORTs rather than exporting stale rows), and the continuous
 * `onStoreDocument` broadcasts a sync-health warning to connected clients.
 */
export type FlushProjectFn = (pageId: string, document: Y.Doc) => Promise<ProjectionResult>;
/** Resolve the LIVE authoritative doc for a page (null if none can be produced). */
export type GetDocumentFn = (pageId: string) => Promise<Y.Doc | null>;
/** The authz gate signature (the value returned by {@link makeOnAuthenticate}). */
export type AuthorizeFn = (payload: {
  token: string;
  documentName: string;
}) => Promise<CollabContext>;

/** Bounded persistence retries before Hocuspocus is told the store failed. */
const DEFAULT_PERSIST_RETRY_DELAYS_MS = [250, 1_000] as const;

type SleepFn = (delayMs: number) => Promise<void>;

const sleep: SleepFn = async (delayMs) => {
  await new Promise<void>((resolve) => { setTimeout(resolve, delayMs); });
};

/** HTTP path of the C4b force-flush+project endpoint (POST). */
export const FLUSH_PATH = "/api/flush";

/**
 * A room name (documentName) MUST be a strict page UUID. Anything else is
 * rejected BEFORE any DB/network call is made — see makeOnAuthenticate.
 */
const pageIdSchema = z.string().uuid();

/** True iff `documentName` is a strict UUID (a valid page/room id). */
export function isValidPageId(documentName: string): boolean {
  return pageIdSchema.safeParse(documentName).success;
}

/**
 * Thrown on ANY auth/authorization failure. Carries a generic message so no
 * internal detail leaks to the client; the real reason is logged server-side.
 */
class UnauthorizedError extends Error {
  constructor() {
    super("Unauthorized");
    this.name = "UnauthorizedError";
  }
}

/**
 * Build the `onAuthenticate` gate. Order is load-bearing and FAILS CLOSED:
 *
 *   a. `documentName` must be a strict page UUID — validated FIRST, so a bogus
 *      room never triggers a DB or network call.
 *   b. The token is validated SERVER-SIDE via the service-role client's
 *      `auth.getUser(token)` — its claims are never trusted unvalidated. Reject
 *      on missing token, error, or no user.
 *   c. Authorize via the SECURITY DEFINER `user_can_edit_page(pageId, userId)`
 *      RPC — reject if it errors or does not return exactly `true`.
 *
 * On success returns `{ userId }`. On any failure throws UnauthorizedError
 * (Hocuspocus rejects the connection); the specific reason is logged, not sent.
 */
export function makeOnAuthenticate(deps: { client: SupabaseClient }) {
  const { client } = deps;
  return async function onAuthenticate(payload: {
    token: string;
    documentName: string;
  }): Promise<CollabContext> {
    const { token, documentName } = payload;
    const log = getLogger();

    // a. Validate the room id BEFORE any DB/network call.
    if (!isValidPageId(documentName)) {
      log.warn({ documentName }, "collab auth rejected: documentName is not a page uuid");
      throw new UnauthorizedError();
    }

    // b. Validate the token server-side. Never trust its claims unvalidated.
    if (!token) {
      log.warn({ documentName }, "collab auth rejected: missing token");
      throw new UnauthorizedError();
    }
    let userId: string;
    try {
      // supabase-js returns a discriminated union: a non-null `error` ⟺ no user.
      const { data, error } = await client.auth.getUser(token);
      // Explicit fail-closed: reject on error OR a null user. supabase-js's union
      // TYPES `error` non-null ⟺ no user, so the linter calls `!data?.user`
      // redundant — but this is the sole cross-tenant gate, and we must not rely on
      // an implicit TypeError (from dereferencing a null user) surviving a future
      // supabase-js contract change or refactor. Keep the runtime guard on purpose.
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      if (error || !data?.user) {
        log.warn(
          { documentName, err: error?.message },
          "collab auth rejected: token validation failed",
        );
        throw new UnauthorizedError();
      }
      userId = data.user.id;
    } catch (err) {
      if (err instanceof UnauthorizedError) throw err;
      log.warn({ documentName, err }, "collab auth rejected: token validation threw");
      throw new UnauthorizedError();
    }

    // c. Authorize this user for this page via the SECURITY DEFINER RPC.
    try {
      const { data: canEdit, error } = (await client.rpc("user_can_edit_page", {
        p_page_id: documentName,
        p_user_id: userId,
      })) as { data: unknown; error: { message: string } | null };
      if (error || canEdit !== true) {
        log.warn(
          { documentName, userId, err: error?.message },
          "collab auth rejected: user_can_edit_page denied",
        );
        throw new UnauthorizedError();
      }
    } catch (err) {
      if (err instanceof UnauthorizedError) throw err;
      log.warn({ documentName, userId, err }, "collab auth rejected: authz RPC threw");
      throw new UnauthorizedError();
    }

    // d. Success — attach the authenticated user to the connection context.
    log.info({ documentName, userId }, "collab auth granted");
    return { userId, accessToken: token, authorizedAt: Date.now() };
  };
}

/**
 * Revalidate long-lived connections before accepting another inbound message.
 * Successful checks are cached briefly; permission removals and token
 * revocations therefore take effect without waiting for the websocket to drop.
 */
export function makeBeforeHandleMessage(deps: {
  client: SupabaseClient;
  reauthorizeMs: number;
  now?: () => number;
}) {
  const { client, reauthorizeMs, now = Date.now } = deps;
  return async function beforeHandleMessage(payload: {
    documentName: string;
    context: CollabContext;
  }): Promise<void> {
    const { documentName, context } = payload;
    const checkedAt = now();
    if (checkedAt - context.authorizedAt < reauthorizeMs) return;
    try {
      const { data, error: userError } = await client.auth.getUser(context.accessToken);
      if (userError || data.user.id !== context.userId) throw new UnauthorizedError();
      const { data: canEdit, error } = (await client.rpc("user_can_edit_page", {
        p_page_id: documentName,
        p_user_id: context.userId,
      })) as { data: unknown; error: { message: string } | null };
      if (error || canEdit !== true) throw new UnauthorizedError();
      context.authorizedAt = checkedAt;
    } catch (err) {
      getLogger().warn(
        { documentName, userId: context.userId, err },
        "collab active-session authorization revoked",
      );
      throw new UnauthorizedError();
    }
  };
}

/** Reauthorize idle sockets too, so revoked users cannot keep receiving peers' updates. */
export function makeActiveConnectionReauthorization(
  reauthorize: ReturnType<typeof makeBeforeHandleMessage>,
  intervalMs: number,
) {
  const timers = new Map<string, ReturnType<typeof setInterval>>();
  return {
    connected(payload: {
      socketId: string;
      documentName: string;
      context: CollabContext;
      connection: { close: (event?: CloseEvent) => void };
    }): void {
      const previous = timers.get(payload.socketId);
      if (previous) clearInterval(previous);
      const timer = setInterval(() => {
        void reauthorize({
          documentName: payload.documentName,
          context: payload.context,
        }).catch(() => {
          clearInterval(timer);
          timers.delete(payload.socketId);
          payload.connection.close({ code: 4403, reason: "Authorization revoked" });
        });
      }, Math.max(1_000, intervalMs));
      timer.unref();
      timers.set(payload.socketId, timer);
    },
    disconnected(payload: { socketId: string }): void {
      const timer = timers.get(payload.socketId);
      if (timer) clearInterval(timer);
      timers.delete(payload.socketId);
    },
  };
}

/** Validate a provider-supplied refreshed token and replace the cached context. */
export function makeOnTokenSync(authorize: ReturnType<typeof makeOnAuthenticate>) {
  return async function onTokenSync(payload: {
    token: string;
    documentName: string;
  }): Promise<CollabContext> {
    return authorize({ token: payload.token, documentName: payload.documentName });
  };
}

/**
 * Build `onLoadDocument`: hydrate the room's Y.Doc from the durable C3a state.
 * Hocuspocus's `document` is a Y.Doc subclass, so applying the encoded update
 * populates it in place; we return it as the loaded document.
 */
export function makeOnLoadDocument(deps: { load: LoadDocumentFn }) {
  const { load } = deps;
  return async function onLoadDocument(payload: {
    documentName: string;
    document: Y.Doc;
  }): Promise<Y.Doc> {
    const { documentName, document } = payload;
    const bytes = await load(documentName);
    Y.applyUpdate(document, bytes);
    return document;
  };
}

/**
 * Build `onStoreDocument`: durably persist the FULL encoded Y.Doc state, then
 * project it back into the normalized rows (C4a). Debounced by Hocuspocus (see
 * COLLAB_STORE_DEBOUNCE_MS) so both writes happen on settle, not per-keystroke.
 *
 * ORDER IS LOAD-BEARING: the Y.Doc binary is persisted FIRST (the authoritative
 * durable state), then the normalized rows are projected from it. The projection
 * is BEST-EFFORT — it returns a result rather than throwing, and any unexpected
 * throw is caught here so a projection failure can never crash the store hook or
 * lose the just-persisted binary; the normalized rows simply catch up on the next
 * store (or are force-flushed at publish — C4b).
 */
export function makeOnStoreDocument(deps: {
  persist: PersistDocumentFn;
  project: FlushProjectFn;
  retryDelaysMs?: readonly number[];
  sleep?: SleepFn;
}) {
  const {
    persist,
    project,
    retryDelaysMs = DEFAULT_PERSIST_RETRY_DELAYS_MS,
    sleep: wait = sleep,
  } = deps;
  return async function onStoreDocument(payload: {
    documentName: string;
    document: Y.Doc;
  }): Promise<void> {
    const { documentName, document } = payload;

    // Durability FIRST. If the Y.Doc binary itself fails to persist, the edits
    // are NOT safe — warn every client (this is the truly dangerous silent
    // failure) and stop; there is nothing consistent to project.
    const update = Y.encodeStateAsUpdate(document);
    const snapshot = new Y.Doc();
    Y.applyUpdate(snapshot, update);
    const authorityEpoch = getYDocAuthorityEpoch(snapshot);
    const durableStateVector = Buffer.from(Y.encodeStateVector(snapshot)).toString("base64");
    for (let attempt = 0; ; attempt += 1) {
      try {
        await persist(documentName, update, authorityEpoch);
        break;
      } catch (err) {
        const retryDelayMs = retryDelaysMs[attempt];
        if (retryDelayMs === undefined) {
          getLogger().error(
            { documentName, attempts: attempt + 1, err },
            "collab persist FAILED — Y.Doc binary not durably stored; warning clients",
          );
          broadcastSyncHealth(document, { ok: false, reason: "persist-failed" });
          // Hocuspocus retains a last-client document when its store hook rejects,
          // leaving the in-memory state recoverable for a later store attempt.
          throw err;
        }
        getLogger().warn(
          { documentName, attempt: attempt + 1, retryDelayMs, err },
          "collab persist failed transiently — retrying",
        );
        await wait(retryDelayMs);
      }
    }

    // C4a: project the authoritative Y.Doc back into the normalized
    // pages_v2/sections/translations rows so get_full_page_service (publish /
    // preview / export) stays current. Best-effort — never let it crash the
    // hook — but its OUTCOME is broadcast so a silent projection failure (stale
    // rows behind a "Synced" doc) becomes visible in the editor's indicator.
    try {
      const result = await project(documentName, snapshot);
      if (result.status === "written") {
        broadcastSyncHealth(document, { ok: true, durableStateVector });
      } else {
        getLogger().warn(
          { documentName, status: result.status, reason: result.reason },
          "collab projection did not commit — normalized rows are stale; warning clients",
        );
        broadcastSyncHealth(document, {
          ok: false,
          reason: result.reason,
          durableStateVector,
        });
      }
    } catch (err) {
      getLogger().error(
        { documentName, err },
        "collab projection threw unexpectedly — normalized rows are stale; warning clients",
      );
      broadcastSyncHealth(document, {
        ok: false,
        reason: "projection-error",
        durableStateVector,
      });
    }
  };
}

/**
 * Broadcast a durability {@link https://tiptap.dev/hocuspocus | stateless}
 * "sync-health" message to every client connected to the document, so the
 * editor's sync indicator can warn when server-side persistence/projection fails
 * instead of showing a false "Synced". The reason is COARSE (a ProjectionResult
 * discriminant or a fixed tag) — never raw internal error detail. The Hocuspocus
 * `Document` passed to store hooks carries `broadcastStateless`; the parameter is
 * typed as `Y.Doc` (its base), so narrow to the broadcast-capable shape and
 * no-op if it is ever absent (e.g. a plain doc in a unit test).
 */
function broadcastSyncHealth(
  document: Y.Doc,
  signal: { ok: boolean; reason?: string; durableStateVector?: string },
): void {
  const broadcaster = document as unknown as {
    broadcastStateless?: (payload: string) => void;
  };
  broadcaster.broadcastStateless?.(
    JSON.stringify({
      type: "sync-health",
      ok: signal.ok,
      reason: signal.reason,
      durableStateVector: signal.durableStateVector,
    }),
  );
}

/**
 * Outcome of the C4b publish flush. `ok:true` ⇒ the normalized rows are now a
 * byte-exact projection of the live Y.Doc at flush time (the client may export);
 * `ok:false` carries the HTTP status the endpoint returns + a COARSE reason
 * (never internal detail) so the client ABORTS publish rather than export stale
 * or partial data.
 */
export type FlushResult =
  | { ok: true; version: number }
  | { ok: false; httpStatus: number; reason: string };

/**
 * Build the C4b flush handler — the pure core of the `POST /api/flush` endpoint,
 * with its collaborators injected (mirrors the `makeOn*` factories) so the accept
 * /reject/abort matrix is unit-testable without a running websocket server.
 *
 * The 3-step publish barrier's SERVER half (§4.6 / HARD REQUIREMENT):
 *   1. AUTHN/AUTHZ — reuse the EXACT onAuthenticate gate (uuid → `getUser` →
 *      `user_can_edit_page`). Fails closed with a GENERIC reason; the specific
 *      cause is logged inside {@link makeOnAuthenticate}, never returned.
 *   2. Force-flush — resolve the LIVE in-memory authoritative doc, persist its
 *      binary, then project it → normalized rows SYNCHRONOUSLY (single
 *      transactional `save_full_page_service`), waiting for the commit.
 *   3. A non-`written` projection (A-21 abort, page-not-found, load/save failure)
 *      or any unexpected throw ⇒ a NON-2xx result so the client never exports.
 */
export function makeFlushHandler(deps: {
  authorize: AuthorizeFn;
  getDoc: GetDocumentFn;
  persist: PersistDocumentFn;
  project: FlushProjectFn;
}) {
  const { authorize, getDoc, persist, project } = deps;
  return async function flush(input: { pageId: string; token: string }): Promise<FlushResult> {
    const log = getLogger();
    const { pageId, token } = input;

    // 1. AUTHN/AUTHZ — same gate as the socket. Any failure ⇒ generic 401.
    try {
      await authorize({ token, documentName: pageId });
    } catch {
      return { ok: false, httpStatus: 401, reason: "unauthorized" };
    }

    // 2. Force-flush + project the LIVE doc. Any unexpected throw ⇒ abort (500);
    //    never export stale/partial data.
    try {
      const doc = await getDoc(pageId);
      if (!doc) {
        log.error({ pageId }, "collab flush: no live document could be resolved for the page");
        return { ok: false, httpStatus: 500, reason: "no-document" };
      }
      // Persist the live binary FIRST (durable source of truth), then project.
      const update = Y.encodeStateAsUpdate(doc);
      const snapshot = new Y.Doc();
      Y.applyUpdate(snapshot, update);
      await persist(pageId, update, getYDocAuthorityEpoch(snapshot));
      const result = await project(pageId, snapshot);
      if (result.status === "written") {
        broadcastSyncHealth(doc, {
          ok: true,
          durableStateVector: Buffer.from(Y.encodeStateVector(snapshot)).toString("base64"),
        });
        log.info({ pageId, version: result.version }, "collab flush: projection committed");
        // A successful publish flush means the normalized rows are current — tell
        // connected clients so a stale "Not saved — retrying" (from an earlier
        // failed continuous projection) clears instead of sticking (M4).
        broadcastSyncHealth(doc, { ok: true });
        return { ok: true, version: result.version };
      }
      // A-21 / not-found ⇒ 409; load/save failure ⇒ 502. Either way the client
      // MUST abort publish — the export path would otherwise read stale rows.
      log.error({ pageId, result }, "collab flush: projection did not commit — aborting publish");
      return {
        ok: false,
        httpStatus: result.status === "aborted" ? 409 : 502,
        reason: result.reason,
      };
    } catch (err) {
      log.error({ pageId, err }, "collab flush: unexpected error — aborting publish");
      return { ok: false, httpStatus: 500, reason: "flush-failed" };
    }
  };
}

/** Extract the bearer token from an `Authorization` header (`""` if absent/malformed). */
export function extractBearerToken(header: string | undefined): string {
  if (!header) return "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() ?? "";
}

/**
 * Resolve the LIVE authoritative Y.Doc for `pageId` from the running Hocuspocus
 * instance. If a client is connected the doc is already in memory
 * (`instance.documents`) and reflects that client's synced edits — project THAT.
 * If none is loaded (publishing without an active socket) open a short-lived
 * direct connection to load-or-hydrate it, snapshot its state, and release so the
 * doc can unload normally.
 */
async function resolveLiveDoc(
  instance: Hocuspocus<CollabContext>,
  pageId: string,
): Promise<Y.Doc | null> {
  const live = instance.documents.get(pageId);
  if (live) return live;

  const connection = await instance.openDirectConnection(pageId);
  try {
    const doc = connection.document;
    if (!doc) return null;
    // Detach a snapshot so the direct connection can be released immediately
    // without the doc unloading out from under the caller.
    const snapshot = new Y.Doc();
    Y.applyUpdate(snapshot, Y.encodeStateAsUpdate(doc));
    return snapshot;
  } finally {
    await connection.disconnect();
  }
}

/**
 * Build the Hocuspocus `onRequest` hook that serves `POST /api/flush` (the C4b
 * publish barrier endpoint) on the SAME port as the websocket. Every other path
 * (including the default liveness `/`) falls through to Hocuspocus's built-in
 * handler by resolving without touching the response.
 *
 * CORS: the editor calls this endpoint CROSS-ORIGIN from the browser (editor
 * origin e.g. http://localhost:8095 → collab service origin e.g.
 * http://localhost:1234) and sends `Authorization`, so the allow-list is
 * reflected as a SPECIFIC origin (never `*`) — reflecting `*` with credentials
 * is both invalid per the fetch spec and would defeat the allow-list. An origin
 * NOT in `allowedOrigins` gets no `Access-Control-Allow-Origin` header at all
 * (fail closed — the browser blocks the response/preflight itself).
 */
export function makeOnRequest(deps: {
  authorize: AuthorizeFn;
  persist: PersistDocumentFn;
  project: FlushProjectFn;
  /** CORS allow-list (editor origin(s)) for the flush endpoint. See COLLAB_ALLOWED_ORIGINS. */
  allowedOrigins: Set<string>;
}) {
  const { authorize, persist, project, allowedOrigins } = deps;
  return async function onRequest(payload: {
    request: IncomingMessage;
    response: ServerResponse;
    instance: Hocuspocus<CollabContext>;
  }): Promise<void> {
    const { request, response, instance } = payload;
    const url = new URL(request.url ?? "/", "http://collab.local");

    // Only the flush endpoint is handled here; anything else falls through.
    if (url.pathname !== FLUSH_PATH) {
      return;
    }

    // Reflect the specific request Origin only if it's allow-listed; otherwise
    // omit the header entirely (fail closed).
    const origin = request.headers.origin;
    const allowOrigin = origin && allowedOrigins.has(origin) ? origin : undefined;

    // Preflight: browsers send OPTIONS ahead of the real POST because it
    // carries an Authorization header. Answer it here, before any auth/flush
    // work, using the SAME "handled" convention as the POST path below.
    if (request.method === "OPTIONS") {
      const preflightHeaders: Record<string, string> = {
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Max-Age": "600",
      };
      if (allowOrigin) {
        preflightHeaders["Access-Control-Allow-Origin"] = allowOrigin;
        preflightHeaders["Vary"] = "Origin";
      }
      response.writeHead(204, preflightHeaders);
      response.end();
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      return Promise.reject();
    }

    if (request.method !== "POST") {
      return;
    }

    const pageId = url.searchParams.get("pageId") ?? "";
    const token = extractBearerToken(request.headers.authorization);
    const flush = makeFlushHandler({
      authorize,
      getDoc: (id) => resolveLiveDoc(instance, id),
      persist,
      project,
    });
    const result = await flush({ pageId, token });

    const httpStatus = result.ok ? 200 : result.httpStatus;
    const body = result.ok
      ? JSON.stringify({ ok: true, version: result.version })
      : JSON.stringify({ ok: false, reason: result.reason });
    const responseHeaders: Record<string, string> = { "Content-Type": "application/json" };
    if (allowOrigin) {
      responseHeaders["Access-Control-Allow-Origin"] = allowOrigin;
      responseHeaders["Vary"] = "Origin";
    }
    response.writeHead(httpStatus, responseHeaders);
    response.end(body);

    // Signal "handled" to Hocuspocus per its onRequest contract: reject with NO
    // value. The hooks reducer only logs `error?.message`, so an undefined
    // rejection is silent, and the default requestHandler then skips writing its
    // "Welcome" body. A thrown Error would be truthy → logged AND rethrown as an
    // unhandled rejection, so an empty reject is the intended, cleanest signal.
    // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
    return Promise.reject();
  };
}

export interface CreateCollabServerOptions {
  /** Websocket listen port. */
  port: number;
  /** onStoreDocument debounce in ms (persist on settle, not per-keystroke). */
  debounceMs: number;
  /** Maximum interval before an active editor is reauthorized. */
  reauthorizeMs?: number;
  /** Service-role Supabase client (auth + authz). Defaults to the real factory. */
  client?: SupabaseClient;
  /** Hydrate/load fn. Defaults to the C3a {@link loadOrHydrateYDoc}. */
  load?: LoadDocumentFn;
  /** Persist fn. Defaults to the C3a {@link persistYDoc}. */
  persist?: PersistDocumentFn;
  /** Bounded retry delays for transient Y.Doc persistence failures. */
  persistRetryDelaysMs?: readonly number[];
  /** C4a projection fn (Y.Doc → normalized rows). Defaults to {@link projectYDocToNormalized}. */
  project?: FlushProjectFn;
  /** C4b flush projection fn (returns {@link ProjectionResult}). Defaults to {@link projectYDocToNormalized}. */
  flushProject?: FlushProjectFn;
  /** CORS allow-list (editor origin(s)) for POST /api/flush. See COLLAB_ALLOWED_ORIGINS. */
  allowedOrigins: Set<string>;
}

/**
 * Construct (but do NOT start) the Hocuspocus collab `Server`. The caller
 * (server/collab/index.ts) invokes `.listen()`. Awareness/presence is left at
 * Hocuspocus defaults. Importing this module has no side effects, which keeps
 * the hooks unit-testable.
 */
export function createCollabServer(options: CreateCollabServerOptions): Server<CollabContext> {
  const client = options.client ?? createServiceRoleClient();
  const load = options.load ?? ((pageId: string) => loadOrHydrateYDoc(pageId));
  const persist = options.persist
    ?? ((pageId: string, update: Uint8Array, authorityEpoch: number) =>
      persistYDoc(pageId, update, authorityEpoch));
  const project =
    options.project ?? ((pageId: string, document: Y.Doc) => projectYDocToNormalized(pageId, document));
  // The flush endpoint needs the RESULT-returning projection so it can turn an
  // aborted/failed projection into a non-2xx; default to the C4a fn directly.
  const flushProject: FlushProjectFn =
    options.flushProject ?? ((pageId, document) => projectYDocToNormalized(pageId, document));
  // ONE authz gate, shared by the socket (onAuthenticate) and the flush endpoint
  // (onRequest) so the two can never drift.
  const authorize = makeOnAuthenticate({ client });
  const reauthorizeMs = options.reauthorizeMs ?? 5_000;
  const reauthorize = makeBeforeHandleMessage({ client, reauthorizeMs });
  const activeReauthorization = makeActiveConnectionReauthorization(reauthorize, reauthorizeMs);

  return new Server<CollabContext>({
    name: "collab",
    port: options.port,
    // Persist on settle, not per keystroke.
    debounce: options.debounceMs,
    // No ASCII start screen — we log our own structured listen line.
    quiet: true,
    onAuthenticate: authorize,
    onTokenSync: makeOnTokenSync(authorize),
    beforeHandleMessage: reauthorize,
    connected: (payload) => {
      activeReauthorization.connected(payload);
      return Promise.resolve();
    },
    onDisconnect: (payload) => {
      activeReauthorization.disconnected(payload);
      return Promise.resolve();
    },
    onLoadDocument: makeOnLoadDocument({ load }),
    onStoreDocument: makeOnStoreDocument({
      persist,
      project,
      retryDelaysMs: options.persistRetryDelaysMs,
    }),
    // C4b: the publish force-flush+project endpoint, on the same port.
    onRequest: makeOnRequest({
      authorize,
      persist,
      project: flushProject,
      allowedOrigins: options.allowedOrigins,
    }),
  });
}
