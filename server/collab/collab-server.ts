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
import { isIP } from "node:net";

import { Server, type Document, type Hocuspocus } from "@hocuspocus/server";
import type { CloseEvent } from "@hocuspocus/common";
import type { SupabaseClient } from "@supabase/supabase-js";
import * as Y from "yjs";
import { z } from "zod";

import {
  createServiceRoleClient,
  CURRENT_YDOC_SCHEMA_VERSION,
  deactivatePageCollaboration,
  getActiveYDocAuthorityEpoch,
  getYDocAuthorityEpoch,
  loadOrHydrateYDoc,
  persistYDoc,
} from "./document-persistence.js";
import { projectYDocToNormalized, type ProjectionResult } from "./projection.js";
import { restorePageFromSnapshot, type RestoreResult } from "./restore.js";
import { getLogger } from "../shared/logger.js";

/** Context attached to an authenticated connection (returned by onAuthenticate). */
export interface CollabContext {
  userId: string;
  accessToken: string;
  authorizedAt: number;
  pageId: string;
  authorityEpoch: number;
  presence: AuthenticatedPresence;
  /** The one Yjs awareness client ID bound to this authenticated socket. */
  awarenessClientId?: number;
}

export interface AuthorizedPageContext {
  userId: string;
  accessToken: string;
  authorizedAt: number;
  pageId: string;
  presence: AuthenticatedPresence;
}

export interface AuthenticatedPresence {
  id: string;
  name: string;
  color: string;
}

/** Signature of the C3a hydrate/load fn — injectable for tests. */
export type LoadDocumentFn = (pageId: string, signal?: AbortSignal) => Promise<Uint8Array>;
/** Signature of the C3a persist fn — injectable for tests. */
export type PersistDocumentFn = (
  pageId: string,
  update: Uint8Array,
  authorityEpoch: number,
  signal?: AbortSignal,
) => Promise<void>;
/**
 * Signature of the C4a projection fn (Y.Doc → normalized rows) — injectable for
 * tests. Returns the discriminated {@link ProjectionResult} so BOTH callers can
 * act on the outcome: the C4b publish flush turns an `aborted`/`error` into a
 * non-2xx (client ABORTs rather than exporting stale rows), and the continuous
 * `onStoreDocument` broadcasts a sync-health warning to connected clients.
 */
export type FlushProjectFn = (
  pageId: string,
  document: Y.Doc,
  signal?: AbortSignal,
) => Promise<ProjectionResult>;
/** Resolve the authoritative doc for a page (null if none can be produced). */
export type GetDocumentFn = (
  pageId: string,
  authorityEpoch: number,
  signal?: AbortSignal,
) => Promise<Y.Doc | null>;
/** The authz gate signature (the value returned by {@link makeOnAuthenticate}). */
export type AuthorizeFn = (payload: {
  token: string;
  documentName: string;
}) => Promise<CollabContext>;
export type AuthorizePageFn = (payload: {
  token: string;
  pageId: string;
}) => Promise<AuthorizedPageContext>;
export type GetAuthorityEpochFn = (pageId: string, signal?: AbortSignal) => Promise<number | null>;
/**
 * Deactivate the page's live collaboration authority (Phase 2 rollback re-seed
 * primitive) and resolve to the NEW authority epoch. Injectable for tests.
 */
export type DeactivateCollaborationFn = (pageId: string, signal?: AbortSignal) => Promise<number>;
/**
 * Restore a page's normalized rows from a `page_snapshots` id (Phase 3 B1).
 * Auto-snapshots the current draft first, then overwrites `pages_v2`. Injectable
 * for tests. Returns the discriminated {@link RestoreResult}.
 */
export type RestorePageSnapshotFn = (
  pageId: string,
  snapshotId: string,
  signal?: AbortSignal,
) => Promise<RestoreResult>;
export type SerializePageOperation = <T>(pageId: string, operation: () => Promise<T>) => Promise<T>;
export type ReadinessFn = () => Promise<void>;

/** Bounded persistence retries before Hocuspocus is told the store failed. */
const DEFAULT_PERSIST_RETRY_DELAYS_MS = [250, 1_000] as const;
const DEFAULT_RECOVERY_RETRY_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000] as const;
const DEFAULT_OPERATION_TIMEOUT_MS = 10_000;
export const DEFAULT_MAX_WEBSOCKET_PAYLOAD_BYTES = 5 * 1024 * 1024;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_KEYS = 10_000;

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface CollabRateLimiter {
  consume: (key: string) => RateLimitDecision;
}

export interface CollabRateLimiters {
  session: CollabRateLimiter;
  flush: CollabRateLimiter;
  socketConnections: CollabRateLimiter;
  socketMessages: CollabRateLimiter;
}

/** In-memory fixed-window limiter; the collab deployment is intentionally single-replica. */
export function createFixedWindowRateLimiter(options: {
  max: number;
  windowMs?: number;
  maxKeys?: number;
  now?: () => number;
}): CollabRateLimiter {
  const windowMs = options.windowMs ?? RATE_LIMIT_WINDOW_MS;
  const maxKeys = options.maxKeys ?? RATE_LIMIT_MAX_KEYS;
  const now = options.now ?? Date.now;
  const entries = new Map<string, { count: number; resetsAt: number }>();
  return {
    consume(key): RateLimitDecision {
      const checkedAt = now();
      let entry = entries.get(key);
      if (entry && entry.resetsAt <= checkedAt) {
        entries.delete(key);
        entry = undefined;
      }
      if (!entry) {
        if (entries.size >= maxKeys) {
          for (const [candidate, value] of entries) {
            if (value.resetsAt <= checkedAt) entries.delete(candidate);
          }
          while (entries.size >= maxKeys) {
            const oldest = entries.keys().next().value;
            if (!oldest) break;
            entries.delete(oldest);
          }
        }
        entry = { count: 0, resetsAt: checkedAt + windowMs };
        entries.set(key, entry);
      }
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetsAt - checkedAt) / 1_000));
      if (entry.count >= options.max) return { allowed: false, retryAfterSeconds };
      entry.count += 1;
      return { allowed: true, retryAfterSeconds };
    },
  };
}

export function createCollabRateLimiters(): CollabRateLimiters {
  return {
    session: createFixedWindowRateLimiter({ max: 60 }),
    flush: createFixedWindowRateLimiter({ max: 12 }),
    socketConnections: createFixedWindowRateLimiter({ max: 30 }),
    socketMessages: createFixedWindowRateLimiter({ max: 1_200 }),
  };
}

type SleepFn = (delayMs: number) => Promise<void>;
type StoreDocumentPayload = { documentName: string; document: Y.Doc };

const sleep: SleepFn = async (delayMs) => {
  await new Promise<void>((resolve) => { setTimeout(resolve, delayMs); });
};

/** Bound server-side probes without leaving a ref'ed timer behind on success. */
async function withServerTimeout<T>(
  operation: PromiseLike<T>,
  timeoutMs: number,
  label = "operation",
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => { reject(new Error(`${label} timeout`)); }, timeoutMs);
    timer.unref();
  });
  try {
    return await Promise.race([operation, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Bound and actively abort one data-plane operation when its deadline expires. */
async function withServerDeadline<T>(
  operation: (signal: AbortSignal) => PromiseLike<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`${label} timeout`);
      controller.abort(error);
      reject(error);
    }, timeoutMs);
    timer.unref();
  });
  try {
    return await Promise.race([operation(controller.signal), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

type AbortableServerQuery<T> = PromiseLike<T> & {
  abortSignal?: (signal: AbortSignal) => PromiseLike<T>;
};

/** Attach the operation signal to a real Supabase builder while supporting simple test promises. */
function executeAbortableQuery<T>(
  query: AbortableServerQuery<T>,
  signal: AbortSignal,
): PromiseLike<T> {
  return query.abortSignal ? query.abortSignal(signal) : query;
}

const PRESENCE_COLORS = [
  "#f97316", "#22c55e", "#3b82f6", "#ec4899",
  "#a855f7", "#14b8a6", "#eab308", "#ef4444",
] as const;

function authenticatedPresence(user: {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}): AuthenticatedPresence {
  const metadataName = typeof user.user_metadata?.name === "string"
    ? user.user_metadata.name
    : typeof user.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : undefined;
  const name = metadataName?.trim() || user.email?.split("@")[0]?.trim() || "Editor";
  let hash = 0;
  for (let index = 0; index < user.id.length; index += 1) {
    hash = (hash * 31 + user.id.charCodeAt(index)) | 0;
  }
  return {
    id: user.id,
    name,
    color: PRESENCE_COLORS[Math.abs(hash) % PRESENCE_COLORS.length] as string,
  };
}

/** Retry failed retained documents until their latest state becomes durable. */
export function makePersistenceRecoveryScheduler(deps: {
  retry: (payload: StoreDocumentPayload) => Promise<void>;
  onRecovered: (payload: StoreDocumentPayload) => Promise<void> | void;
  retryDelaysMs?: readonly number[];
}) {
  const retryDelaysMs = deps.retryDelaysMs?.length
    ? deps.retryDelaysMs
    : DEFAULT_RECOVERY_RETRY_DELAYS_MS;
  const attempts = new Map<string, number>();
  const pending = new Map<string, {
    timer: ReturnType<typeof setTimeout>;
    payload: StoreDocumentPayload;
  }>();

  const cancel = (documentName: string): void => {
    const entry = pending.get(documentName);
    if (entry) clearTimeout(entry.timer);
    pending.delete(documentName);
    attempts.delete(documentName);
  };

  const schedule = (payload: StoreDocumentPayload): void => {
    const current = pending.get(payload.documentName);
    if (current) {
      current.payload = payload;
      return;
    }
    const attempt = attempts.get(payload.documentName) ?? 0;
    const delay = retryDelaysMs[Math.min(attempt, retryDelaysMs.length - 1)] ?? 30_000;
    attempts.set(payload.documentName, attempt + 1);
    const entry = {
      payload,
      timer: null as unknown as ReturnType<typeof setTimeout>,
    };
    entry.timer = setTimeout(() => {
      pending.delete(payload.documentName);
      void deps.retry(entry.payload).then(async () => {
        cancel(payload.documentName);
        await deps.onRecovered(entry.payload);
      }).catch((err: unknown) => {
        getLogger().error(
          { documentName: payload.documentName, attempt: attempt + 1, err },
          "collab background persistence recovery failed — retry remains scheduled",
        );
        if (!pending.has(payload.documentName)) schedule(entry.payload);
      });
    }, Math.max(0, delay));
    entry.timer.unref();
    pending.set(payload.documentName, entry);
  };

  return {
    schedule,
    cancel,
    hasPending: (documentName: string): boolean => attempts.has(documentName),
  };
}

/** HTTP path of the C4b force-flush+project endpoint (POST). */
export const FLUSH_PATH = "/api/flush";
/** HTTP path of the Phase 2 rollback (discard unsaved changes) endpoint (POST). */
export const ROLLBACK_PATH = "/api/rollback";
/** HTTP path of the Phase 3 restore-to-published-version endpoint (POST). */
export const RESTORE_PATH = "/api/restore";
export const SESSION_PATH = "/api/session";
export const READINESS_PATH = "/health/ready";
const ROOM_SEPARATOR = ":";
const ROOM_SCHEMA_PREFIX = "v";
const AUTHORITY_MAP = "__collab_authority";
const AUTHORITY_EPOCH_KEY = "epoch";
const AUTHORITY_SCHEMA_KEY = "schema_version";

/**
 * A room name (documentName) MUST be a strict page UUID. Anything else is
 * rejected BEFORE any DB/network call is made — see makeOnAuthenticate.
 */
const pageIdSchema = z.string().uuid();

/** True iff `documentName` is a strict UUID (a valid page/room id). */
export function isValidPageId(documentName: string): boolean {
  return pageIdSchema.safeParse(documentName).success;
}

export function formatCollabRoomName(pageId: string, authorityEpoch: number): string {
  if (!isValidPageId(pageId) || !Number.isSafeInteger(authorityEpoch) || authorityEpoch < 1) {
    throw new Error("Invalid collaboration room generation");
  }
  return [
    pageId,
    String(authorityEpoch),
    `${ROOM_SCHEMA_PREFIX}${String(CURRENT_YDOC_SCHEMA_VERSION)}`,
  ].join(ROOM_SEPARATOR);
}

export function parseCollabRoomName(documentName: string): {
  pageId: string;
  authorityEpoch: number;
  schemaVersion: number;
} | null {
  const parts = documentName.split(ROOM_SEPARATOR);
  if (parts.length !== 3) return null;
  const [pageId = "", encodedEpoch = "", encodedSchema = ""] = parts;
  const authorityEpoch = Number(encodedEpoch);
  const schemaVersion = encodedSchema.startsWith(ROOM_SCHEMA_PREFIX)
    ? Number(encodedSchema.slice(ROOM_SCHEMA_PREFIX.length))
    : Number.NaN;
  if (!isValidPageId(pageId)
    || !Number.isSafeInteger(authorityEpoch)
    || authorityEpoch < 1
    || schemaVersion !== CURRENT_YDOC_SCHEMA_VERSION) {
    return null;
  }
  return { pageId, authorityEpoch, schemaVersion };
}

type AuthorityRepair = "initialized" | "repaired" | false;

/** Keep server-owned generation/schema metadata out of client control. */
function repairAuthorityMetadata(
  document: Y.Doc,
  room: { authorityEpoch: number },
): AuthorityRepair {
  const authority = document.getMap(AUTHORITY_MAP);
  const epoch = authority.get(AUTHORITY_EPOCH_KEY);
  const schema = authority.get(AUTHORITY_SCHEMA_KEY);
  if (epoch === room.authorityEpoch && schema === CURRENT_YDOC_SCHEMA_VERSION) return false;
  const initialized = epoch === undefined && schema === undefined;
  document.transact(() => {
    authority.set(AUTHORITY_EPOCH_KEY, room.authorityEpoch);
    authority.set(AUTHORITY_SCHEMA_KEY, CURRENT_YDOC_SCHEMA_VERSION);
  }, "server-authority-repair");
  return initialized ? "initialized" : "repaired";
}

/**
 * Close a client that attempted to mutate server-owned Y.Doc metadata, and — on
 * a legitimate edit — mark the page's draft dirty (Phase 1).
 */
export function makeOnChangeValidateAuthority(deps: {
  /**
   * Invoked once per legitimate client edit. Wired to the
   * {@link DraftDirtyRegistry}: it marks the page's draft dirty and broadcasts a
   * `draft-dirty` signal so the editor's Save button lights up. `onChange` fires
   * per applied update, so the callback dedupes internally and only broadcasts on
   * the clean→dirty transition.
   */
  onDirty?: (pageId: string, document: Y.Doc) => void;
} = {}) {
  const { onDirty } = deps;
  return function onChange(payload: {
    documentName: string;
    document: Y.Doc;
    connection?: { close: (event?: CloseEvent) => void };
  }): Promise<void> {
    const room = parseCollabRoomName(payload.documentName);
    if (!room) throw new UnauthorizedError();
    if (repairAuthorityMetadata(payload.document, room) === "repaired") {
      getLogger().warn(
        { documentName: payload.documentName, pageId: room.pageId },
        "collab client attempted to modify protected document metadata",
      );
      payload.connection?.close({ code: 4400, reason: "Invalid collaboration metadata" });
      return Promise.resolve();
    }
    // A legitimate edit landed: the durable Y.Doc now diverges from the last
    // saved pages_v2 projection (which changes only on an explicit Save/flush).
    onDirty?.(room.pageId, payload.document);
    return Promise.resolve();
  };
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
export function makeAuthorizePage(deps: {
  client: SupabaseClient;
  operationTimeoutMs?: number;
}): AuthorizePageFn {
  const { client, operationTimeoutMs = DEFAULT_OPERATION_TIMEOUT_MS } = deps;
  return async function authorizePage(payload): Promise<AuthorizedPageContext> {
    const { token, pageId } = payload;
    const log = getLogger();

    if (!isValidPageId(pageId)) {
      log.warn({ pageId }, "collab auth rejected: pageId is not a uuid");
      throw new UnauthorizedError();
    }

    // b. Validate the token server-side. Never trust its claims unvalidated.
    if (!token) {
      log.warn({ pageId }, "collab auth rejected: missing token");
      throw new UnauthorizedError();
    }
    let userId: string;
    let presence: AuthenticatedPresence;
    try {
      // supabase-js returns a discriminated union: a non-null `error` ⟺ no user.
      const { data, error } = await withServerTimeout(
        client.auth.getUser(token),
        operationTimeoutMs,
        "token validation",
      );
      // Explicit fail-closed: reject on error OR a null user. supabase-js's union
      // TYPES `error` non-null ⟺ no user, so the linter calls `!data?.user`
      // redundant — but this is the sole cross-tenant gate, and we must not rely on
      // an implicit TypeError (from dereferencing a null user) surviving a future
      // supabase-js contract change or refactor. Keep the runtime guard on purpose.
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      if (error || !data?.user) {
        log.warn(
          { pageId, err: error?.message },
          "collab auth rejected: token validation failed",
        );
        throw new UnauthorizedError();
      }
      userId = data.user.id;
      presence = authenticatedPresence(data.user);
    } catch (err) {
      if (err instanceof UnauthorizedError) throw err;
      log.warn({ pageId, err }, "collab auth rejected: token validation threw");
      throw new UnauthorizedError();
    }

    // c. Authorize this user for this page via the SECURITY DEFINER RPC.
    try {
      const { data: canEdit, error } = await withServerDeadline(
        (signal) => executeAbortableQuery(client.rpc("user_can_edit_page", {
          p_page_id: pageId,
          p_user_id: userId,
        }), signal),
        operationTimeoutMs,
        "page authorization",
      ) as { data: unknown; error: { message: string } | null };
      if (error || canEdit !== true) {
        log.warn(
          { pageId, userId, err: error?.message },
          "collab auth rejected: user_can_edit_page denied",
        );
        throw new UnauthorizedError();
      }
    } catch (err) {
      if (err instanceof UnauthorizedError) throw err;
      log.warn({ pageId, userId, err }, "collab auth rejected: authz RPC threw");
      throw new UnauthorizedError();
    }

    // d. Success — attach the authenticated user to the connection context.
    log.info({ pageId, userId }, "collab page auth granted");
    return { userId, accessToken: token, authorizedAt: Date.now(), pageId, presence };
  };
}

export function makeOnAuthenticate(deps: {
  authorizePage: AuthorizePageFn;
  getActiveAuthorityEpoch: GetAuthorityEpochFn;
  operationTimeoutMs?: number;
}) {
  const {
    authorizePage,
    getActiveAuthorityEpoch,
    operationTimeoutMs = DEFAULT_OPERATION_TIMEOUT_MS,
  } = deps;
  return async function onAuthenticate(payload: {
    token: string;
    documentName: string;
  }): Promise<CollabContext> {
    const room = parseCollabRoomName(payload.documentName);
    if (!room) throw new UnauthorizedError();
    const pageContext = await authorizePage({ token: payload.token, pageId: room.pageId });
    const activeEpoch = await withServerDeadline(
      (signal) => getActiveAuthorityEpoch(room.pageId, signal),
      operationTimeoutMs,
      "authority lookup",
    );
    if (activeEpoch !== room.authorityEpoch) {
      getLogger().warn(
        { pageId: room.pageId, requestedEpoch: room.authorityEpoch, activeEpoch },
        "collab auth rejected: stale authority generation",
      );
      throw new UnauthorizedError();
    }
    return { ...pageContext, authorityEpoch: room.authorityEpoch };
  };
}

/** Bound authenticated websocket joins per user/page before a room is allocated. */
export function makeRateLimitedAuthorize(
  authorize: AuthorizeFn,
  limiter: CollabRateLimiter,
): AuthorizeFn {
  return async (payload) => {
    const context = await authorize(payload);
    const decision = limiter.consume(`${context.userId}:${context.pageId}`);
    if (decision.allowed) return context;
    getLogger().warn(
      { pageId: context.pageId, userId: context.userId },
      "collab websocket connection rate limit exceeded",
    );
    throw new UnauthorizedError();
  };
}

/**
 * Revalidate long-lived connections before accepting another inbound message.
 * Successful checks are cached briefly; permission removals and token
 * revocations therefore take effect without waiting for the websocket to drop.
 */
export function makeBeforeHandleMessage(deps: {
  client: SupabaseClient;
  getActiveAuthorityEpoch: GetAuthorityEpochFn;
  reauthorizeMs: number;
  rateLimiter?: CollabRateLimiter;
  operationTimeoutMs?: number;
  now?: () => number;
}) {
  const {
    client,
    getActiveAuthorityEpoch,
    reauthorizeMs,
    rateLimiter,
    operationTimeoutMs = DEFAULT_OPERATION_TIMEOUT_MS,
    now = Date.now,
  } = deps;
  return async function beforeHandleMessage(payload: {
    documentName: string;
    context: CollabContext;
    connection?: { close: (event?: CloseEvent) => void };
  }): Promise<void> {
    const { documentName, context } = payload;
    if (rateLimiter) {
      const decision = rateLimiter.consume(`${context.userId}:${context.pageId}`);
      if (!decision.allowed) {
        getLogger().warn(
          { pageId: context.pageId, userId: context.userId },
          "collab websocket message rate limit exceeded",
        );
        payload.connection?.close({ code: 4429, reason: "Rate limit exceeded" });
        throw new UnauthorizedError();
      }
    }
    const checkedAt = now();
    if (checkedAt - context.authorizedAt < reauthorizeMs) return;
    try {
      const { data, error: userError } = await withServerTimeout(
        client.auth.getUser(context.accessToken),
        operationTimeoutMs,
        "token revalidation",
      );
      // Keep the runtime null check at this tenant boundary even though the
      // current supabase-js discriminated union says error implies no user.
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
      if (userError || !data?.user || data.user.id !== context.userId) {
        throw new UnauthorizedError();
      }
      const room = parseCollabRoomName(documentName);
      if (!room || room.pageId !== context.pageId || room.authorityEpoch !== context.authorityEpoch) {
        throw new UnauthorizedError();
      }
      const { data: canEdit, error } = await withServerDeadline(
        (signal) => executeAbortableQuery(client.rpc("user_can_edit_page", {
          p_page_id: context.pageId,
          p_user_id: context.userId,
        }), signal),
        operationTimeoutMs,
        "page reauthorization",
      ) as { data: unknown; error: { message: string } | null };
      if (error || canEdit !== true) throw new UnauthorizedError();
      const activeEpoch = await withServerDeadline(
        (signal) => getActiveAuthorityEpoch(context.pageId, signal),
        operationTimeoutMs,
        "authority revalidation",
      );
      if (activeEpoch !== context.authorityEpoch) throw new UnauthorizedError();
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

/**
 * Sanitize inbound awareness so a connection can only ever write its OWN presence
 * — WITHOUT closing the socket.
 *
 * A HocuspocusProvider legitimately re-broadcasts its cached view of the room (its
 * own state PLUS every peer it has already seen) as a single multi-client awareness
 * update, most notably right after a reconnect. The previous implementation threw
 * `UnauthorizedError` on any such multi-state update (and on a same-clientID
 * reconnect that briefly overlapped a still-lingering previous connection), and
 * Hocuspocus turns a thrown awareness hook into a socket CLOSE. Because the browser
 * Y.Doc keeps its clientID across the provider's auto-reconnect, that close
 * re-triggered the identical rejection on the very next connect — an unrecoverable
 * connect → close → reconnect storm (which also hammered Supabase with a re-auth on
 * every cycle). Two tabs that had seen each other could never converge.
 *
 * We now DROP the states a connection may not write instead of rejecting. Deleting
 * from the states map is honoured: Hocuspocus re-encodes the awareness update from
 * this exact (scratch) map AFTER the hook runs, so stripped client IDs are never
 * applied or relayed (see hocuspocus-server.esm.js MessageType.Awareness). The
 * security invariant — a client cannot overwrite another live connection's presence
 * — is preserved by stripping those IDs; it just no longer tears down the socket.
 */
export function makeBeforeHandleAwareness() {
  return function beforeHandleAwareness(payload: {
    context: CollabContext | undefined;
    states: Map<number, Record<string, unknown>>;
    document?: Document;
    connection?: Parameters<Document["getClients"]>[0];
  }): Promise<void> {
    // Direct/server-internal awareness writes have no client context.
    if (!payload.context) return Promise.resolve();
    const { document, connection } = payload;

    // Client IDs owned by OTHER live connections on this document. A connection may
    // never write another live connection's presence, so these are always stripped
    // from the update — but stripping (not closing) keeps a benign multi-state
    // broadcast from tearing the socket down.
    const ownedElsewhere = new Set<number>();
    if (document && connection) {
      for (const other of document.getConnections()) {
        if (other === connection) continue;
        for (const id of document.getClients(other) as Set<unknown>) {
          if (typeof id === "number") ownedElsewhere.add(id);
        }
      }
    }

    // This connection's own, stable awareness client ID — from the context once
    // bound, else whatever Yjs has already associated with the socket.
    let boundClientId = payload.context.awarenessClientId;
    if (boundClientId === undefined && document && connection) {
      for (const id of document.getClients(connection) as Set<unknown>) {
        if (typeof id === "number") { boundClientId = id; break; }
      }
    }

    // Strip every state this connection is not allowed to write: any state owned by
    // another live connection, and — once our own ID is known — anything not ours.
    for (const id of [...payload.states.keys()]) {
      if (ownedElsewhere.has(id) || (boundClientId !== undefined && id !== boundClientId)) {
        payload.states.delete(id);
      }
    }

    // First message on a brand-new socket, our own id not yet known (Yjs associates
    // a client id with the connection only AFTER this hook applies the frame). If
    // exactly one candidate remains, adopt it. If several remain — a crafted frame
    // carrying multiple ids, or a reconnect that cached now-defunct peers — we cannot
    // attribute any single id to THIS socket, so we DROP them all rather than relay a
    // client-supplied `user` we did not stamp (presence spoofing) or bind to the wrong
    // id. The connection's next single-id local frame binds cleanly; its own presence
    // is delayed by at most one frame. Dropping keeps the hook storm-safe: an emptied
    // states map re-encodes to a harmless no-op update, never a throw.
    if (boundClientId === undefined) {
      const remaining = [...payload.states.keys()];
      if (remaining.length === 1) {
        const only = remaining[0];
        if (only !== undefined) boundClientId = only;
      } else if (remaining.length > 1) {
        for (const id of remaining) payload.states.delete(id);
      }
    }

    if (boundClientId !== undefined) {
      payload.context.awarenessClientId = boundClientId;
      // Only re-stamp the server-owned identity onto a state the update actually
      // carried. Adding a client id the update did not include would make
      // Hocuspocus's post-hook `encodeAwarenessUpdate` read a missing meta clock
      // and throw — which Hocuspocus turns into a socket close (the very failure
      // this function exists to avoid).
      if (payload.states.has(boundClientId)) {
        const state = payload.states.get(boundClientId) ?? {};
        payload.states.set(boundClientId, { ...state, user: { ...payload.context.presence } });
      }
    }
    return Promise.resolve();
  };
}

/** Reauthorize idle sockets too, so revoked users cannot keep receiving peers' updates. */
export function makeActiveConnectionReauthorization(
  reauthorize: ReturnType<typeof makeBeforeHandleMessage>,
  intervalMs: number,
  tokenRefreshMs = Math.max(60_000, intervalMs),
) {
  interface ActiveConnection {
    documentName: string;
    context: CollabContext;
    connection: {
      close: (event?: CloseEvent) => void;
      requestToken?: () => void;
    };
    timer: ReturnType<typeof setInterval>;
    lastTokenRequestAt: number;
  }
  const active = new Map<string, ActiveConnection>();
  return {
    connected(payload: {
      socketId: string;
      documentName: string;
      context: CollabContext;
      connection: ActiveConnection["connection"];
    }): void {
      const previous = active.get(payload.socketId);
      if (previous) clearInterval(previous.timer);
      payload.connection.requestToken?.();
      const record = {
        documentName: payload.documentName,
        context: payload.context,
        connection: payload.connection,
        timer: null as unknown as ReturnType<typeof setInterval>,
        lastTokenRequestAt: Date.now(),
      } satisfies ActiveConnection;
      const timer = setInterval(() => {
        const now = Date.now();
        if (now - record.lastTokenRequestAt >= tokenRefreshMs) {
          record.lastTokenRequestAt = now;
          record.connection.requestToken?.();
        }
        void reauthorize({
          documentName: record.documentName,
          context: record.context,
        }).catch(() => {
          clearInterval(timer);
          active.delete(payload.socketId);
          record.connection.close({ code: 4403, reason: "Authorization revoked" });
        });
      }, Math.max(1_000, intervalMs));
      record.timer = timer;
      timer.unref();
      active.set(payload.socketId, record);
    },
    updateContext(payload: { socketId: string; context: CollabContext }): void {
      const record = active.get(payload.socketId);
      if (record) record.context = payload.context;
    },
    disconnected(payload: { socketId: string }): void {
      const record = active.get(payload.socketId);
      if (record) clearInterval(record.timer);
      active.delete(payload.socketId);
    },
  };
}

/** Validate a provider-supplied refreshed token and replace the cached context. */
export function makeOnTokenSync(
  authorize: ReturnType<typeof makeOnAuthenticate>,
  onAuthorized?: (socketId: string, context: CollabContext) => void,
) {
  return async function onTokenSync(payload: {
    token: string;
    documentName: string;
    socketId: string;
  }): Promise<CollabContext> {
    const context = await authorize({ token: payload.token, documentName: payload.documentName });
    onAuthorized?.(payload.socketId, context);
    return context;
  };
}

/**
 * Build `onLoadDocument`: hydrate the room's Y.Doc from the durable C3a state.
 * Hocuspocus's `document` is a Y.Doc subclass, so applying the encoded update
 * populates it in place; we return it as the loaded document.
 */
export function makeOnLoadDocument(deps: {
  load: LoadDocumentFn;
  operationTimeoutMs?: number;
}) {
  const { load, operationTimeoutMs = DEFAULT_OPERATION_TIMEOUT_MS } = deps;
  return async function onLoadDocument(payload: {
    documentName: string;
    document: Y.Doc;
  }): Promise<Y.Doc> {
    const { documentName, document } = payload;
    const room = parseCollabRoomName(documentName);
    if (!room) throw new UnauthorizedError();
    const bytes = await withServerDeadline(
      (signal) => load(room.pageId, signal),
      operationTimeoutMs,
      "document load",
    );
    const snapshot = new Y.Doc();
    Y.applyUpdate(snapshot, bytes);
    if (getYDocAuthorityEpoch(snapshot) !== room.authorityEpoch) {
      throw new UnauthorizedError();
    }
    Y.applyUpdate(document, bytes);
    return document;
  };
}

/** Serialize every durable operation for a page, including store hooks and publish flushes. */
export function createPageOperationSerializer(): SerializePageOperation {
  const tails = new Map<string, Promise<void>>();
  return async function serialize<T>(pageId: string, operation: () => Promise<T>): Promise<T> {
    const previous = tails.get(pageId) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const current = previous.then(() => gate);
    tails.set(pageId, current);
    await previous;
    try {
      return await operation();
    } finally {
      release();
      if (tails.get(pageId) === current) tails.delete(pageId);
    }
  };
}

/**
 * Build `onStoreDocument`: durably persist the FULL encoded Y.Doc state.
 * Debounced by Hocuspocus (see COLLAB_STORE_DEBOUNCE_MS) so the write happens on
 * settle, not per-keystroke.
 *
 * PHASE 1: the continuous Y.Doc → normalized-rows projection has been REMOVED.
 * The durable draft (pages_v2/sections/translations) now changes ONLY on an
 * explicit Save (POST /api/flush). This hook still persists the authoritative
 * Y.Doc binary (unchanged crash-durability guarantee); a successful persist
 * alone broadcasts sync-health `ok:true`, which drives the editor's "Synced"
 * indicator AND keeps the publish barrier satisfiable (publish force-projects
 * via /api/flush regardless of this hook).
 */
export function makeOnStoreDocument(deps: {
  persist: PersistDocumentFn;
  serialize?: SerializePageOperation;
  retryDelaysMs?: readonly number[];
  sleep?: SleepFn;
  onPersistenceExhausted?: (payload: StoreDocumentPayload) => void;
  onPersisted?: (payload: StoreDocumentPayload) => void;
  operationTimeoutMs?: number;
}) {
  const {
    persist,
    retryDelaysMs = DEFAULT_PERSIST_RETRY_DELAYS_MS,
    sleep: wait = sleep,
    serialize = async (_pageId, operation) => operation(),
    onPersistenceExhausted,
    onPersisted,
    operationTimeoutMs = DEFAULT_OPERATION_TIMEOUT_MS,
  } = deps;
  return async function onStoreDocument(payload: {
    documentName: string;
    document: Y.Doc;
  }): Promise<void> {
    const { documentName, document } = payload;
    const room = parseCollabRoomName(documentName);
    if (!room) throw new UnauthorizedError();
    const pageId = room.pageId;

    await serialize(pageId, async () => {

    // Durability FIRST. If the Y.Doc binary itself fails to persist, the edits
    // are NOT safe — warn every client (this is the truly dangerous silent
    // failure) and stop; there is nothing consistent to project.
    const repair = repairAuthorityMetadata(document, room);
    if (repair === "repaired") {
      broadcastSyncHealth(document, { ok: false, reason: "invalid-authority-metadata" });
    }
    const update = Y.encodeStateAsUpdate(document);
    const snapshot = new Y.Doc();
    Y.applyUpdate(snapshot, update);
    const authorityEpoch = room.authorityEpoch;
    const durableStateVector = Buffer.from(Y.encodeStateVector(snapshot)).toString("base64");
    for (let attempt = 0; ; attempt += 1) {
      try {
        await withServerDeadline(
          (signal) => persist(pageId, update, authorityEpoch, signal),
          operationTimeoutMs,
          "document persistence",
        );
        break;
      } catch (err) {
        const retryDelayMs = retryDelaysMs[attempt];
        if (retryDelayMs === undefined) {
          getLogger().error(
            { documentName, pageId, attempts: attempt + 1, err },
            "collab persist FAILED — Y.Doc binary not durably stored; warning clients",
          );
          broadcastSyncHealth(document, { ok: false, reason: "persist-failed" });
          onPersistenceExhausted?.(payload);
          // Hocuspocus retains a last-client document when its store hook rejects,
          // leaving the in-memory state recoverable for a later store attempt.
          throw err;
        }
        getLogger().warn(
          { documentName, pageId, attempt: attempt + 1, retryDelayMs, err },
          "collab persist failed transiently — retrying",
        );
        await wait(retryDelayMs);
      }
    }
    onPersisted?.(payload);

    // PHASE 1: no continuous projection. The Y.Doc binary is now durably stored
    // (crash-safe), so signal sync-health `ok:true` from the successful persist
    // ALONE. The normalized draft rows are NOT touched here — they change only on
    // an explicit Save (/api/flush). `durableStateVector` lets the client mark
    // its "Synced" (CRDT-durable) baseline exactly as before.
    broadcastSyncHealth(document, { ok: true, durableStateVector });
    });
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

/** Stateless discriminator for the Phase 1 "unsaved draft exists" signal. */
export const DRAFT_DIRTY_MESSAGE_TYPE = "draft-dirty";

/**
 * Broadcast a Phase 1 {@link DRAFT_DIRTY_MESSAGE_TYPE} message on the SAME
 * stateless channel as sync-health, but on a DISTINCT axis: "there is an unsaved
 * draft" (`dirty:true` on the first edit after a Save) vs "the last edit was
 * saved" (`dirty:false` after a flush). It intentionally does NOT overload
 * sync-health/`saveHealth` (which tracks persist/projection HEALTH). Uses the
 * same `broadcastStateless` narrowing + no-op-if-absent guard.
 */
function broadcastDraftDirty(document: Y.Doc, dirty: boolean): void {
  const broadcaster = document as unknown as {
    broadcastStateless?: (payload: string) => void;
  };
  broadcaster.broadcastStateless?.(
    JSON.stringify({ type: DRAFT_DIRTY_MESSAGE_TYPE, dirty }),
  );
}

/**
 * Per-page "unsaved draft exists" flag (Phase 1). `true` once an edit lands after
 * the last Save; `false` after a successful flush (/api/flush). The map lives in
 * the collab-server process scope.
 *
 * RESTART-RECOMPUTE: the map is empty after a collab-server restart, so an unseen
 * page is treated as DIRTY (`isDirty` returns `true` for unknown). This is the
 * conservative choice: the worst case is a harmless extra Save (a no-op
 * re-projection of the current, unchanged Y.Doc) — never data loss. It is also
 * strictly simpler than probing `page_ydoc.updated_at > pages_v2.updated_at`.
 */
export interface DraftDirtyRegistry {
  /** Whether the page has an unsaved draft (unknown ⇒ `true`, conservative). */
  isDirty(pageId: string): boolean;
  /** Record an unsaved edit; returns `true` only on the clean→dirty transition. */
  markDirty(pageId: string): boolean;
  /** Record a completed Save; returns `true` only on the dirty→clean transition. */
  markClean(pageId: string): boolean;
}

export function createDraftDirtyRegistry(): DraftDirtyRegistry {
  const state = new Map<string, boolean>();
  return {
    isDirty: (pageId) => state.get(pageId) ?? true,
    markDirty(pageId) {
      if (state.get(pageId) === true) return false;
      state.set(pageId, true);
      return true;
    },
    markClean(pageId) {
      if (state.get(pageId) === false) return false;
      state.set(pageId, false);
      return true;
    },
  };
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

/** Byte-equality of two encoded Y.Doc state vectors — did the doc advance? */
function stateVectorsEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

/**
 * Success shape of {@link forceFlushLiveDoc}: the committed version, the live doc
 * it projected, and whether an edit landed on the live doc DURING the async
 * persist+project window (its state vector advanced past the flush snapshot).
 */
type ForceFlushResult =
  | { ok: true; version: number; doc: Y.Doc; advancedDuringFlush: boolean }
  | { ok: false; httpStatus: number; reason: string };

/**
 * The shared force-flush primitive: resolve the live authoritative doc, persist
 * its binary, and project it into `pages_v2` SYNCHRONOUSLY. Used by BOTH the C4b
 * publish flush and the Phase 3 restore's pre-restore force-flush (so the restore
 * baseline reflects live-but-unsaved edits, not just the last Save). The caller
 * MUST already hold the per-page `serialize` lock and have re-checked the epoch.
 *
 * On a committed (`written`) projection it also records whether the live doc's
 * state vector advanced between the snapshot (T1) and the post-commit read — i.e.
 * an edit arrived mid-flush, so `pages_v2` does NOT yet include it and the draft
 * is still dirty. A non-`written` projection (A-21 abort / load-save failure) or a
 * stale epoch maps to a NON-2xx result so the caller never treats it as saved.
 */
async function forceFlushLiveDoc(
  deps: {
    getDoc: GetDocumentFn;
    persist: PersistDocumentFn;
    project: FlushProjectFn;
    operationTimeoutMs: number;
  },
  pageId: string,
  authorityEpoch: number,
): Promise<ForceFlushResult> {
  const { getDoc, persist, project, operationTimeoutMs } = deps;
  const log = getLogger();
  const doc = await withServerDeadline(
    (signal) => getDoc(pageId, authorityEpoch, signal),
    operationTimeoutMs,
    "document resolution",
  );
  if (!doc) {
    log.error({ pageId }, "collab flush: no live document could be resolved for the page");
    return { ok: false, httpStatus: 500, reason: "no-document" };
  }
  // Capture only after entering the page queue: a delayed older store can never
  // commit after this publish snapshot. The T1 state vector lets us detect edits
  // that land on the live doc during the async persist+project below.
  const stateVectorBeforeFlush = Y.encodeStateVector(doc);
  const update = Y.encodeStateAsUpdate(doc);
  const snapshot = new Y.Doc();
  Y.applyUpdate(snapshot, update);
  if (getYDocAuthorityEpoch(snapshot) !== authorityEpoch) {
    return { ok: false, httpStatus: 409, reason: "stale-generation" };
  }
  await withServerDeadline(
    (signal) => persist(pageId, update, authorityEpoch, signal),
    operationTimeoutMs,
    "flush persistence",
  );
  const result = await withServerDeadline(
    (signal) => project(pageId, snapshot, signal),
    operationTimeoutMs,
    "flush projection",
  );
  if (result.status === "written") {
    broadcastSyncHealth(doc, {
      ok: true,
      durableStateVector: Buffer.from(Y.encodeStateVector(snapshot)).toString("base64"),
    });
    // The live doc is mutated on the main thread by inbound websocket updates,
    // which the awaited persist/project above let run. If its state vector moved
    // past T1, an edit landed mid-flush and pages_v2 is already stale for it.
    const advancedDuringFlush = !stateVectorsEqual(
      Y.encodeStateVector(doc),
      stateVectorBeforeFlush,
    );
    return { ok: true, version: result.version, doc, advancedDuringFlush };
  }
  log.error({ pageId, result }, "collab flush: projection did not commit — aborting publish");
  return {
    ok: false,
    httpStatus: result.status === "aborted" ? 409 : 502,
    reason: result.reason,
  };
}

/**
 * Build the C4b flush handler — the pure core of the `POST /api/flush` endpoint,
 * with its collaborators injected (mirrors the `makeOn*` factories) so the accept
 * /reject/abort matrix is unit-testable without a running websocket server.
 *
 * The 3-step publish barrier's SERVER half (§4.6 / HARD REQUIREMENT):
 *   1. AUTHN/AUTHZ — reuse the EXACT onAuthenticate gate (uuid → `getUser` →
 *      `user_can_edit_page`). Fails closed with a GENERIC reason; the specific
 *      cause is logged inside {@link makeOnAuthenticate}, never returned.
 *   2. Force-flush — resolve the in-memory authoritative doc when its room is
 *      active, otherwise load the durable binary directly; persist that binary,
 *      then project it → normalized rows SYNCHRONOUSLY (single transactional
 *      `save_full_page_service`), waiting for the commit.
 *   3. A non-`written` projection (A-21 abort, page-not-found, load/save failure)
 *      or any unexpected throw ⇒ a NON-2xx result so the client never exports.
 */
export function makeFlushHandler(deps: {
  authorizePage: AuthorizePageFn;
  getActiveAuthorityEpoch: GetAuthorityEpochFn;
  getDoc: GetDocumentFn;
  persist: PersistDocumentFn;
  project: FlushProjectFn;
  serialize?: SerializePageOperation;
  operationTimeoutMs?: number;
  /**
   * Phase 1: invoked after a SUCCESSFUL (`written`) projection — i.e. the draft
   * has just been saved. Wired to the {@link DraftDirtyRegistry} to clear the
   * page's dirty flag and broadcast `draft-dirty:false`. `/api/flush` IS the Save
   * action, so this is the authoritative dirty→clean edge — UNLESS an edit landed
   * DURING the flush (`advancedDuringFlush`), in which case `pages_v2` does not yet
   * include it and the page must stay dirty (broadcast `draft-dirty:true`).
   */
  onFlushed?: (pageId: string, document: Y.Doc, advancedDuringFlush: boolean) => void;
}) {
  const {
    authorizePage,
    getActiveAuthorityEpoch,
    getDoc,
    persist,
    project,
    serialize = async (_pageId, operation) => operation(),
    operationTimeoutMs = DEFAULT_OPERATION_TIMEOUT_MS,
    onFlushed,
  } = deps;
  return async function flush(input: {
    pageId: string;
    authorityEpoch: number;
    token: string;
  }): Promise<FlushResult> {
    const log = getLogger();
    const { pageId, authorityEpoch, token } = input;

    // 1. AUTHN/AUTHZ — same gate as the socket. Any failure ⇒ generic 401.
    try {
      await withServerTimeout(authorizePage({ token, pageId }), operationTimeoutMs, "flush authorization");
      if (await withServerDeadline(
        (signal) => getActiveAuthorityEpoch(pageId, signal),
        operationTimeoutMs,
        "flush authority lookup",
      ) !== authorityEpoch) {
        return { ok: false, httpStatus: 409, reason: "stale-generation" };
      }
    } catch {
      return { ok: false, httpStatus: 401, reason: "unauthorized" };
    }

    // 2. Force-flush + project the LIVE doc. Any unexpected throw ⇒ abort (500);
    //    never export stale/partial data.
    try {
      return await serialize(pageId, async () => {
        if (await withServerDeadline(
          (signal) => getActiveAuthorityEpoch(pageId, signal),
          operationTimeoutMs,
          "queued flush authority lookup",
        ) !== authorityEpoch) {
          return { ok: false, httpStatus: 409, reason: "stale-generation" };
        }
        const flushed = await forceFlushLiveDoc(
          { getDoc, persist, project, operationTimeoutMs },
          pageId,
          authorityEpoch,
        );
        if (!flushed.ok) return flushed;
        // Phase 1: the draft just landed in pages_v2. Clear the dirty flag and
        // broadcast draft-dirty:false — UNLESS an edit landed during the flush,
        // in which case pages_v2 is already stale for it: keep the page dirty and
        // broadcast draft-dirty:true instead (handled by onFlushed).
        onFlushed?.(pageId, flushed.doc, flushed.advancedDuringFlush);
        log.info({ pageId, version: flushed.version }, "collab flush: projection committed");
        return { ok: true, version: flushed.version };
      });
    } catch (err) {
      log.error({ pageId, err }, "collab flush: unexpected error — aborting publish");
      return { ok: false, httpStatus: 500, reason: "flush-failed" };
    }
  };
}

/**
 * Outcome of the Phase 2 rollback ("discard unsaved changes"). `ok:true` carries
 * the NEW authority epoch minted by {@link deactivatePageCollaboration}; `ok:false`
 * carries the HTTP status + a COARSE reason, mirroring {@link FlushResult}.
 */
export type RollbackResult =
  | { ok: true; authorityEpoch: number }
  | { ok: false; httpStatus: number; reason: string };

/**
 * Build the `POST /api/rollback` handler — the pure, unit-testable core of the
 * Phase 2 "discard unsaved changes" action. It reuses the EXACT flush authz gate
 * (`authorizePage` + epoch check), then, under the same per-page `serialize` lock
 * that flush/store hold, calls {@link deactivatePageCollaboration}. That RPC flips
 * `active=false, authority_epoch+1`, which:
 *   - EVICTS every connected client (close 4403), and
 *   - forces the next `loadOrHydrateYDoc` to re-hydrate a FRESH doc from
 *     `pages_v2` — i.e. the last saved draft (Phase 1 removed the continuous
 *     projection, so `pages_v2` holds exactly the last Save).
 *
 * Ordering (deactivate → re-hydrate) is what makes rollback restore the last
 * saved draft: nothing writes `pages_v2` here, and the epoch bump only breaks the
 * fast path so the durable saved rows are re-read on the next open.
 */
export function makeRollbackHandler(deps: {
  authorizePage: AuthorizePageFn;
  getActiveAuthorityEpoch: GetAuthorityEpochFn;
  deactivate: DeactivateCollaborationFn;
  serialize?: SerializePageOperation;
  operationTimeoutMs?: number;
  /**
   * Invoked after a SUCCESSFUL deactivate. Wired to the {@link DraftDirtyRegistry}
   * to clear the page's dirty flag: the re-seeded doc equals the saved draft, so
   * the next `/api/session` bootstrap serves `draftDirty:false`.
   */
  onRolledBack?: (pageId: string) => void;
}) {
  const {
    authorizePage,
    getActiveAuthorityEpoch,
    deactivate,
    serialize = async (_pageId, operation) => operation(),
    operationTimeoutMs = DEFAULT_OPERATION_TIMEOUT_MS,
    onRolledBack,
  } = deps;
  return async function rollback(input: {
    pageId: string;
    authorityEpoch: number;
    token: string;
  }): Promise<RollbackResult> {
    const log = getLogger();
    const { pageId, authorityEpoch, token } = input;

    // 1. AUTHN/AUTHZ — same gate as flush. Any failure ⇒ generic 401.
    try {
      await withServerTimeout(authorizePage({ token, pageId }), operationTimeoutMs, "rollback authorization");
      if (await withServerDeadline(
        (signal) => getActiveAuthorityEpoch(pageId, signal),
        operationTimeoutMs,
        "rollback authority lookup",
      ) !== authorityEpoch) {
        return { ok: false, httpStatus: 409, reason: "stale-generation" };
      }
    } catch {
      return { ok: false, httpStatus: 401, reason: "unauthorized" };
    }

    // 2. Under the per-page lock (never interleave with a concurrent Save/store),
    //    re-check the epoch then deactivate. Any unexpected throw ⇒ 500.
    try {
      return await serialize(pageId, async () => {
        if (await withServerDeadline(
          (signal) => getActiveAuthorityEpoch(pageId, signal),
          operationTimeoutMs,
          "queued rollback authority lookup",
        ) !== authorityEpoch) {
          return { ok: false, httpStatus: 409, reason: "stale-generation" };
        }
        const nextEpoch = await withServerDeadline(
          (signal) => deactivate(pageId, signal),
          operationTimeoutMs,
          "rollback deactivate",
        );
        // The draft is clean again: the re-seed re-hydrates from pages_v2 (the
        // last Save), so clear the dirty flag. The client re-session then reads
        // draftDirty:false from the /api/session bootstrap — no live broadcast is
        // needed because the current room is about to be evicted.
        onRolledBack?.(pageId);
        log.info(
          { pageId, authorityEpoch, nextEpoch },
          "collab rollback: collaboration deactivated — clients re-seed from last saved draft",
        );
        return { ok: true, authorityEpoch: nextEpoch };
      });
    } catch (err) {
      log.error({ pageId, err }, "collab rollback: unexpected error — aborting");
      return { ok: false, httpStatus: 500, reason: "rollback-failed" };
    }
  };
}

/**
 * Outcome of the Phase 3 restore ("restore to a published version"). `ok:true`
 * carries the NEW authority epoch minted by {@link deactivatePageCollaboration}
 * (so evicted clients re-seed from the just-restored `pages_v2`); `ok:false`
 * carries the HTTP status + a COARSE reason, mirroring {@link RollbackResult}.
 */
export type RestoreOutcome =
  | { ok: true; authorityEpoch: number }
  | { ok: false; httpStatus: number; reason: string };

/** Map a non-success {@link RestoreResult} to an HTTP status. */
function restoreFailureStatus(result: Exclude<RestoreResult, { status: "restored" }>): number {
  if (result.status === "aborted") {
    // A missing/foreign snapshot or missing page ⇒ 404; a wipe-guard abort ⇒ 409.
    return result.reason === "empty-sections" ? 409 : 404;
  }
  return 502; // load/save/snapshot failure — nothing was published stale.
}

/**
 * Build the `POST /api/restore` handler — the pure, unit-testable core of the
 * Phase 3 "restore to a published version" action. It reuses the EXACT rollback
 * authz gate (`authorizePage` + epoch check), then, under the same per-page
 * `serialize` lock that flush/store/rollback hold:
 *   1. FORCE-FLUSH the live Y.Doc into `pages_v2` ({@link forceFlushLiveDoc}),
 *      so the restore's baseline (and its reversibility auto-snapshot) reflects
 *      live-but-unsaved edits — not just the last Save. Without this the auto-
 *      snapshot would capture the last save and the live edits would be lost.
 *   2. {@link restorePageFromSnapshot} — auto-snapshot the (now current) draft,
 *      then overwrite `pages_v2` from the chosen snapshot (service-role save), and
 *   3. {@link deactivatePageCollaboration} — bump the epoch, which EVICTS every
 *      connected client so the next `loadOrHydrateYDoc` re-hydrates a FRESH doc
 *      from the just-restored `pages_v2` (Phase 0 re-session). This step is
 *      RETRIED (bounded) because it runs AFTER `pages_v2` was overwritten: if the
 *      epoch never bumps, connected clients keep the pre-restore doc and their
 *      next `/api/flush` would overwrite the restored rows. If it still fails, we
 *      return `reseed-failed` (5xx) and log loudly that a re-seed is pending.
 *
 * Ordering (force-flush → restore-write → deactivate) is what makes the restore
 * land correctly: everything runs while the lock is held, so no concurrent Save
 * can interleave, and the epoch bump only breaks the fast path so the restored
 * rows are re-read on reopen.
 */
export function makeRestoreHandler(deps: {
  authorizePage: AuthorizePageFn;
  getActiveAuthorityEpoch: GetAuthorityEpochFn;
  /** Resolve the live authoritative doc for the pre-restore force-flush. */
  getDoc: GetDocumentFn;
  /** Persist the live doc binary during the pre-restore force-flush. */
  persist: PersistDocumentFn;
  /** Project the live doc → pages_v2 during the pre-restore force-flush. */
  project: FlushProjectFn;
  restore: RestorePageSnapshotFn;
  deactivate: DeactivateCollaborationFn;
  serialize?: SerializePageOperation;
  operationTimeoutMs?: number;
  /** Bounded retry delays for the post-write deactivate/re-seed step. */
  deactivateRetryDelaysMs?: readonly number[];
  sleep?: SleepFn;
  /**
   * Invoked after a SUCCESSFUL restore + deactivate. Wired to the
   * {@link DraftDirtyRegistry} to clear the page's dirty flag: the re-seeded doc
   * equals the just-restored `pages_v2`, so the next `/api/session` bootstrap
   * serves `draftDirty:false`.
   */
  onRestored?: (pageId: string) => void;
}) {
  const {
    authorizePage,
    getActiveAuthorityEpoch,
    getDoc,
    persist,
    project,
    restore,
    deactivate,
    serialize = async (_pageId, operation) => operation(),
    operationTimeoutMs = DEFAULT_OPERATION_TIMEOUT_MS,
    deactivateRetryDelaysMs = DEFAULT_PERSIST_RETRY_DELAYS_MS,
    sleep: wait = sleep,
    onRestored,
  } = deps;
  return async function handleRestore(input: {
    pageId: string;
    authorityEpoch: number;
    snapshotId: string;
    token: string;
  }): Promise<RestoreOutcome> {
    const log = getLogger();
    const { pageId, authorityEpoch, snapshotId, token } = input;

    // 1. AUTHN/AUTHZ — same gate as flush/rollback. Any failure ⇒ generic 401.
    try {
      await withServerTimeout(authorizePage({ token, pageId }), operationTimeoutMs, "restore authorization");
      if (await withServerDeadline(
        (signal) => getActiveAuthorityEpoch(pageId, signal),
        operationTimeoutMs,
        "restore authority lookup",
      ) !== authorityEpoch) {
        return { ok: false, httpStatus: 409, reason: "stale-generation" };
      }
    } catch {
      return { ok: false, httpStatus: 401, reason: "unauthorized" };
    }

    // 2. Under the per-page lock (never interleave with a concurrent Save/store),
    //    re-check the epoch, force-flush live edits into pages_v2, restore the
    //    rows, then deactivate. Any unexpected throw ⇒ 500.
    try {
      return await serialize(pageId, async () => {
        if (await withServerDeadline(
          (signal) => getActiveAuthorityEpoch(pageId, signal),
          operationTimeoutMs,
          "queued restore authority lookup",
        ) !== authorityEpoch) {
          return { ok: false, httpStatus: 409, reason: "stale-generation" };
        }
        // Force-flush the live doc FIRST so the baseline the restore reads (and
        // auto-snapshots for reversibility) includes live-but-unsaved edits. If
        // this fails, abort rather than snapshot a stale baseline.
        const flushed = await forceFlushLiveDoc(
          { getDoc, persist, project, operationTimeoutMs },
          pageId,
          authorityEpoch,
        );
        if (!flushed.ok) {
          log.error(
            { pageId, snapshotId, reason: flushed.reason },
            "collab restore: pre-restore force-flush failed — aborting to avoid a stale baseline",
          );
          return flushed;
        }
        const result = await withServerDeadline(
          (signal) => restore(pageId, snapshotId, signal),
          operationTimeoutMs,
          "restore write",
        );
        if (result.status !== "restored") {
          log.error({ pageId, snapshotId, result }, "collab restore: overwrite did not commit");
          return { ok: false, httpStatus: restoreFailureStatus(result), reason: result.reason };
        }
        // Re-seed: the epoch bump evicts clients so they re-hydrate from the
        // restored pages_v2 (the last thing written above). This runs AFTER the
        // overwrite, so a failure here is dangerous — retry (bounded) before
        // giving up, and if it still fails surface a DISTINCT reseed-failed error.
        let nextEpoch: number | undefined;
        for (let attempt = 0; ; attempt += 1) {
          try {
            nextEpoch = await withServerDeadline(
              (signal) => deactivate(pageId, signal),
              operationTimeoutMs,
              "restore deactivate",
            );
            break;
          } catch (err) {
            const retryDelayMs = deactivateRetryDelaysMs[attempt];
            if (retryDelayMs === undefined) {
              log.error(
                { pageId, snapshotId, attempts: attempt + 1, err },
                "collab restore: pages_v2 RESTORED but deactivate/re-seed FAILED after retries — "
                + "connected clients still serve the pre-restore doc and a live flush could "
                + "overwrite the restored rows; a manual re-seed is required",
              );
              return { ok: false, httpStatus: 500, reason: "reseed-failed" };
            }
            log.warn(
              { pageId, snapshotId, attempt: attempt + 1, retryDelayMs, err },
              "collab restore: deactivate/re-seed failed transiently — retrying",
            );
            await wait(retryDelayMs);
          }
        }
        onRestored?.(pageId);
        log.info(
          { pageId, snapshotId, authorityEpoch, nextEpoch, version: result.version },
          "collab restore: rows restored + collaboration deactivated — clients re-seed",
        );
        return { ok: true, authorityEpoch: nextEpoch };
      });
    } catch (err) {
      log.error({ pageId, snapshotId, err }, "collab restore: unexpected error — aborting");
      return { ok: false, httpStatus: 500, reason: "restore-failed" };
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
 * Resolve the authoritative Y.Doc for `pageId`. If a client is connected the
 * in-memory room reflects its synced edits and wins. Otherwise load the durable
 * binary directly. Do not open a Hocuspocus direct connection here: disconnecting
 * it invokes onStoreDocument, which needs the same per-page serializer already
 * held by the flush and deadlocks until the request timeout.
 */
async function resolveLiveDoc(
  instance: Hocuspocus<CollabContext>,
  pageId: string,
  authorityEpoch: number,
  load: LoadDocumentFn,
  signal?: AbortSignal,
): Promise<Y.Doc | null> {
  const roomName = formatCollabRoomName(pageId, authorityEpoch);
  const live = instance.documents.get(roomName);
  if (live) return live;

  const snapshot = new Y.Doc();
  Y.applyUpdate(snapshot, await load(pageId, signal));
  return snapshot;
}

/**
 * Build the Hocuspocus `onRequest` hook that serves the authenticated session
 * bootstrap and `POST /api/flush` publish barrier on the websocket port. Other paths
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
  authorizePage: AuthorizePageFn;
  getActiveAuthorityEpoch: GetAuthorityEpochFn;
  load: LoadDocumentFn;
  persist: PersistDocumentFn;
  project: FlushProjectFn;
  serialize?: SerializePageOperation;
  readiness?: ReadinessFn;
  operationTimeoutMs?: number;
  rateLimiters?: Pick<CollabRateLimiters, "session" | "flush">;
  trustRailwayProxy?: boolean;
  /** CORS allow-list (editor origin(s)) for the flush endpoint. See COLLAB_ALLOWED_ORIGINS. */
  allowedOrigins: Set<string>;
  /** Phase 1: forwarded to {@link makeFlushHandler} — clears the page's dirty flag after Save (or keeps it dirty if an edit landed mid-flush). */
  onFlushed?: (pageId: string, document: Y.Doc, advancedDuringFlush: boolean) => void;
  /** Phase 1: initial "unsaved draft exists" state served in the /api/session bootstrap. */
  getDraftDirty?: (pageId: string) => boolean;
  /** Phase 2: deactivate the live authority (rollback re-seed). See {@link makeRollbackHandler}. */
  deactivate: DeactivateCollaborationFn;
  /** Phase 2: forwarded to {@link makeRollbackHandler} — clears the dirty flag after rollback. */
  onRolledBack?: (pageId: string) => void;
  /** Phase 3: restore a page from a snapshot (see {@link makeRestoreHandler}). */
  restore: RestorePageSnapshotFn;
  /** Phase 3: forwarded to {@link makeRestoreHandler} — clears the dirty flag after restore. */
  onRestored?: (pageId: string) => void;
}) {
  const {
    authorizePage,
    getActiveAuthorityEpoch,
    load,
    persist,
    project,
    serialize,
    readiness = async () => {},
    operationTimeoutMs = DEFAULT_OPERATION_TIMEOUT_MS,
    rateLimiters = createCollabRateLimiters(),
    trustRailwayProxy = Boolean(process.env.RAILWAY_ENVIRONMENT_ID),
    allowedOrigins,
    onFlushed,
    getDraftDirty,
    deactivate,
    onRolledBack,
    restore,
    onRestored,
  } = deps;
  return async function onRequest(payload: {
    request: IncomingMessage;
    response: ServerResponse;
    instance: Hocuspocus<CollabContext>;
  }): Promise<void> {
    const { request, response, instance } = payload;
    const url = new URL(request.url ?? "/", "http://collab.local");

    if (url.pathname === READINESS_PATH) {
      let status = 200;
      let body = JSON.stringify({ ok: true });
      try {
        await withServerTimeout(readiness(), 5_000);
      } catch (err) {
        status = 503;
        body = JSON.stringify({ ok: false, reason: "database-unavailable" });
        getLogger().warn({ err }, "collab readiness check failed");
      }
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(body);
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      return Promise.reject();
    }

    const isFlush = url.pathname === FLUSH_PATH;
    const isSession = url.pathname === SESSION_PATH;
    const isRollback = url.pathname === ROLLBACK_PATH;
    const isRestore = url.pathname === RESTORE_PATH;
    if (!isFlush && !isSession && !isRollback && !isRestore) {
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

    // Railway overwrites X-Real-IP at its edge. Trust it only when the platform
    // marker confirms that runtime; local/direct deployments use the socket
    // peer and cannot spoof their way into a fresh quota.
    const railwayIpHeader = request.headers["x-real-ip"];
    const railwayIp = typeof railwayIpHeader === "string" ? railwayIpHeader.trim() : "";
    const clientKey = trustRailwayProxy && isIP(railwayIp)
      ? railwayIp
      : request.socket.remoteAddress ?? "unknown";
    const rateLimit = (isSession ? rateLimiters.session : rateLimiters.flush)
      .consume(clientKey);
    if (!rateLimit.allowed) {
      const responseHeaders: Record<string, string> = {
        "Content-Type": "application/json",
        "Retry-After": String(rateLimit.retryAfterSeconds),
      };
      if (allowOrigin) {
        responseHeaders["Access-Control-Allow-Origin"] = allowOrigin;
        responseHeaders.Vary = "Origin";
      }
      response.writeHead(429, responseHeaders);
      response.end(JSON.stringify({ ok: false, reason: "rate-limited" }));
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      return Promise.reject();
    }

    const pageId = url.searchParams.get("pageId") ?? "";
    const token = extractBearerToken(request.headers.authorization);
    if (isSession) {
      try {
        await authorizePage({ token, pageId });
      } catch {
        const responseHeaders: Record<string, string> = { "Content-Type": "application/json" };
        if (allowOrigin) {
          responseHeaders["Access-Control-Allow-Origin"] = allowOrigin;
          responseHeaders.Vary = "Origin";
        }
        response.writeHead(401, responseHeaders);
        response.end(JSON.stringify({ ok: false, reason: "unauthorized" }));
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
        return Promise.reject();
      }
      let httpStatus = 200;
      let body: string;
      try {
        const bytes = await withServerDeadline(
          (signal) => load(pageId, signal),
          operationTimeoutMs,
          "session document load",
        );
        const snapshot = new Y.Doc();
        Y.applyUpdate(snapshot, bytes);
        const authorityEpoch = getYDocAuthorityEpoch(snapshot);
        body = JSON.stringify({
          ok: true,
          authorityEpoch,
          schemaVersion: CURRENT_YDOC_SCHEMA_VERSION,
          // Phase 1: seed the client's Save-button state on connect. Unknown ⇒
          // dirty (conservative) via the registry's default.
          draftDirty: getDraftDirty ? getDraftDirty(pageId) : true,
        });
      } catch (err) {
        getLogger().error({ pageId, err }, "collab session bootstrap failed");
        httpStatus = 503;
        body = JSON.stringify({ ok: false, reason: "session-unavailable" });
      }
      const responseHeaders: Record<string, string> = { "Content-Type": "application/json" };
      if (allowOrigin) {
        responseHeaders["Access-Control-Allow-Origin"] = allowOrigin;
        responseHeaders.Vary = "Origin";
      }
      response.writeHead(httpStatus, responseHeaders);
      response.end(body);
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      return Promise.reject();
    }

    if (isRollback) {
      const rollbackEpoch = Number(url.searchParams.get("authorityEpoch"));
      const rollback = makeRollbackHandler({
        authorizePage,
        getActiveAuthorityEpoch,
        deactivate,
        serialize,
        operationTimeoutMs,
        onRolledBack,
      });
      const result = await rollback({ pageId, authorityEpoch: rollbackEpoch, token });
      const httpStatus = result.ok ? 200 : result.httpStatus;
      const body = result.ok
        ? JSON.stringify({ ok: true, authorityEpoch: result.authorityEpoch })
        : JSON.stringify({ ok: false, reason: result.reason });
      const responseHeaders: Record<string, string> = { "Content-Type": "application/json" };
      if (allowOrigin) {
        responseHeaders["Access-Control-Allow-Origin"] = allowOrigin;
        responseHeaders["Vary"] = "Origin";
      }
      response.writeHead(httpStatus, responseHeaders);
      response.end(body);
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      return Promise.reject();
    }

    if (isRestore) {
      const restoreEpoch = Number(url.searchParams.get("authorityEpoch"));
      const snapshotId = url.searchParams.get("snapshotId") ?? "";
      const responseHeaders: Record<string, string> = { "Content-Type": "application/json" };
      if (allowOrigin) {
        responseHeaders["Access-Control-Allow-Origin"] = allowOrigin;
        responseHeaders["Vary"] = "Origin";
      }
      // A non-uuid snapshotId can never match a row: reject it before any authz
      // or DB work (mirrors the web route + onAuthenticate uuid-first ordering).
      if (!isValidPageId(snapshotId)) {
        response.writeHead(400, responseHeaders);
        response.end(JSON.stringify({ ok: false, reason: "invalid-snapshot" }));
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
        return Promise.reject();
      }
      const handleRestore = makeRestoreHandler({
        authorizePage,
        getActiveAuthorityEpoch,
        getDoc: (id, epoch, signal) => resolveLiveDoc(instance, id, epoch, load, signal),
        persist,
        project,
        restore,
        deactivate,
        serialize,
        operationTimeoutMs,
        onRestored,
      });
      const result = await handleRestore({ pageId, authorityEpoch: restoreEpoch, snapshotId, token });
      const httpStatus = result.ok ? 200 : result.httpStatus;
      const body = result.ok
        ? JSON.stringify({ ok: true, authorityEpoch: result.authorityEpoch })
        : JSON.stringify({ ok: false, reason: result.reason });
      response.writeHead(httpStatus, responseHeaders);
      response.end(body);
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      return Promise.reject();
    }

    const authorityEpoch = Number(url.searchParams.get("authorityEpoch"));
    const flush = makeFlushHandler({
      authorizePage,
      getActiveAuthorityEpoch,
      getDoc: (id, epoch, signal) => resolveLiveDoc(instance, id, epoch, load, signal),
      persist,
      project,
      serialize,
      operationTimeoutMs,
      onFlushed,
    });
    const result = await flush({ pageId, authorityEpoch, token });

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
  /** Deadline for one auth/load/store/project data-plane operation. */
  operationTimeoutMs?: number;
  /** Maximum accepted websocket frame payload in bytes. */
  maxPayloadBytes?: number;
  /** Service-role Supabase client (auth + authz). Defaults to the real factory. */
  client?: SupabaseClient;
  /** Hydrate/load fn. Defaults to the C3a {@link loadOrHydrateYDoc}. */
  load?: LoadDocumentFn;
  /** Read the active authority generation without activating an inactive page. */
  getActiveAuthorityEpoch?: GetAuthorityEpochFn;
  /** Deactivate the live authority (Phase 2 rollback). Defaults to {@link deactivatePageCollaboration}. */
  deactivate?: DeactivateCollaborationFn;
  /** Restore a page from a snapshot (Phase 3). Defaults to {@link restorePageFromSnapshot}. */
  restore?: RestorePageSnapshotFn;
  /** Persist fn. Defaults to the C3a {@link persistYDoc}. */
  persist?: PersistDocumentFn;
  /** Bounded retry delays for transient Y.Doc persistence failures. */
  persistRetryDelaysMs?: readonly number[];
  /** Background retry cadence after the bounded store-hook attempts are exhausted. */
  persistRecoveryDelaysMs?: readonly number[];
  /** Flush projection fn (Y.Doc → normalized rows, returns {@link ProjectionResult}). Defaults to {@link projectYDocToNormalized}. */
  flushProject?: FlushProjectFn;
  /** CORS allow-list (editor origin(s)) for POST /api/flush. See COLLAB_ALLOWED_ORIGINS. */
  allowedOrigins: Set<string>;
  /** Database-aware readiness probe used by deployment health checks. */
  readiness?: ReadinessFn;
}

/**
 * Construct (but do NOT start) the Hocuspocus collab `Server`. The caller
 * (server/collab/index.ts) invokes `.listen()`. Inbound awareness identity is
 * replaced with the authenticated server context before broadcast. Importing
 * this module has no side effects, which keeps the hooks unit-testable.
 */
export function createCollabServer(options: CreateCollabServerOptions): Server<CollabContext> {
  const operationTimeoutMs = options.operationTimeoutMs ?? DEFAULT_OPERATION_TIMEOUT_MS;
  const client = options.client ?? createServiceRoleClient();
  const load = options.load
    ?? ((pageId: string, signal?: AbortSignal) => loadOrHydrateYDoc(pageId, client, signal));
  const getActiveAuthorityEpoch = options.getActiveAuthorityEpoch
    ?? ((pageId: string, signal?: AbortSignal) =>
      getActiveYDocAuthorityEpoch(pageId, client, signal));
  const deactivate = options.deactivate
    ?? ((pageId: string, signal?: AbortSignal) =>
      deactivatePageCollaboration(pageId, client, signal));
  const restore = options.restore
    ?? ((pageId: string, snapshotId: string, signal?: AbortSignal) =>
      restorePageFromSnapshot(pageId, snapshotId, client, undefined, signal));
  const persist = options.persist
    ?? ((pageId: string, update: Uint8Array, authorityEpoch: number, signal?: AbortSignal) =>
      persistYDoc(pageId, update, authorityEpoch, client, signal));
  // The flush endpoint needs the RESULT-returning projection so it can turn an
  // aborted/failed projection into a non-2xx. Phase 1 removed the continuous
  // store-time projection, so this is now the ONLY Y.Doc → pages_v2 path.
  const flushProject: FlushProjectFn =
    options.flushProject ?? ((pageId, document, signal) =>
      projectYDocToNormalized(pageId, document, client, undefined, signal));
  // ONE authz gate, shared by the socket (onAuthenticate) and the flush endpoint
  // (onRequest) so the two can never drift.
  const authorizePage = makeAuthorizePage({ client, operationTimeoutMs });
  const authorize = makeOnAuthenticate({
    authorizePage,
    getActiveAuthorityEpoch,
    operationTimeoutMs,
  });
  const rateLimiters = createCollabRateLimiters();
  const rateLimitedAuthorize = makeRateLimitedAuthorize(authorize, rateLimiters.socketConnections);
  const reauthorizeMs = options.reauthorizeMs ?? 5_000;
  const reauthorize = makeBeforeHandleMessage({
    client,
    getActiveAuthorityEpoch,
    reauthorizeMs,
    operationTimeoutMs,
  });
  const handleInboundMessage = makeBeforeHandleMessage({
    client,
    getActiveAuthorityEpoch,
    reauthorizeMs,
    rateLimiter: rateLimiters.socketMessages,
    operationTimeoutMs,
  });
  const activeReauthorization = makeActiveConnectionReauthorization(reauthorize, reauthorizeMs);
  const serialize = createPageOperationSerializer();
  // Phase 1: per-page "unsaved draft exists" flag, flipped true on edit
  // (onChange) and false after Save (/api/flush). Both edges broadcast a
  // `draft-dirty` stateless message so every connected editor's Save button agrees.
  const draftDirty = createDraftDirtyRegistry();
  const readiness = options.readiness ?? (async () => {
    const { error } = await client
      .from("page_ydoc")
      .select("page_id", { head: true })
      .limit(1)
      .abortSignal(AbortSignal.timeout(5_000));
    if (error) throw new Error(error.message);
  });

  // Assigned after the mutually-referential recovery callbacks are constructed.
  // eslint-disable-next-line prefer-const
  let server!: Server<CollabContext>;
  // eslint-disable-next-line prefer-const
  let storeDocument!: ReturnType<typeof makeOnStoreDocument>;
  const recovery = makePersistenceRecoveryScheduler({
    retryDelaysMs: options.persistRecoveryDelaysMs,
    retry: async (payload) => {
      const room = parseCollabRoomName(payload.documentName);
      if (!room) throw new UnauthorizedError();
      const activeEpoch = await withServerDeadline(
        (signal) => getActiveAuthorityEpoch(room.pageId, signal),
        operationTimeoutMs,
        "recovery authority lookup",
      );
      if (activeEpoch !== room.authorityEpoch) {
        getLogger().warn(
          { pageId: room.pageId, roomEpoch: room.authorityEpoch, activeEpoch },
          "collab persistence recovery abandoned for a stale generation",
        );
        return;
      }
      await storeDocument(payload);
    },
    onRecovered: async ({ document }) => {
      const liveDocument = document as Document;
      // A client may reconnect while background persistence is retrying. The
      // recovery has made the latest bytes durable, but unloading a live room
      // would still disconnect active editors and force an unnecessary resync.
      if (liveDocument.getConnectionsCount() === 0) {
        await server.hocuspocus.unloadDocument(liveDocument);
      }
    },
  });

  storeDocument = makeOnStoreDocument({
    persist,
    serialize,
    retryDelaysMs: options.persistRetryDelaysMs,
    onPersistenceExhausted: recovery.schedule,
    onPersisted: ({ documentName }) => { recovery.cancel(documentName); },
    operationTimeoutMs,
  });

  server = new Server<CollabContext>({
    name: "collab",
    port: options.port,
    websocketOptions: {
      maxPayload: options.maxPayloadBytes ?? DEFAULT_MAX_WEBSOCKET_PAYLOAD_BYTES,
    },
    // Persist on settle, not per keystroke.
    debounce: options.debounceMs,
    // No ASCII start screen — we log our own structured listen line.
    quiet: true,
    // index.ts owns graceful drain + durability-aware shutdown.
    stopOnSignals: false,
    onAuthenticate: rateLimitedAuthorize,
    onTokenSync: makeOnTokenSync(authorize, (socketId, context) => {
      activeReauthorization.updateContext({ socketId, context });
    }),
    beforeHandleMessage: handleInboundMessage,
    beforeHandleAwareness: makeBeforeHandleAwareness(),
    onChange: makeOnChangeValidateAuthority({
      onDirty: (pageId, document) => {
        if (draftDirty.markDirty(pageId)) broadcastDraftDirty(document, true);
      },
    }),
    connected: (payload) => {
      activeReauthorization.connected(payload);
      return Promise.resolve();
    },
    onDisconnect: (payload) => {
      activeReauthorization.disconnected(payload);
      return Promise.resolve();
    },
    onLoadDocument: makeOnLoadDocument({ load, operationTimeoutMs }),
    onStoreDocument: storeDocument,
    beforeUnloadDocument: ({ documentName }) => {
      if (recovery.hasPending(documentName)) {
        throw new Error("Document still has non-durable collaboration updates");
      }
      return Promise.resolve();
    },
    // C4b: the publish force-flush+project endpoint, on the same port.
    onRequest: makeOnRequest({
      authorizePage,
      getActiveAuthorityEpoch,
      load,
      persist,
      project: flushProject,
      serialize,
      readiness,
      rateLimiters,
      allowedOrigins: options.allowedOrigins,
      operationTimeoutMs,
      onFlushed: (pageId, document, advancedDuringFlush) => {
        if (advancedDuringFlush) {
          // An edit landed during the flush window; pages_v2 does NOT include it,
          // so the draft is still dirty. Keep the flag set (onChange already
          // marked it dirty) and correct any client that optimistically cleared.
          broadcastDraftDirty(document, true);
          return;
        }
        draftDirty.markClean(pageId);
        broadcastDraftDirty(document, false);
      },
      getDraftDirty: (pageId) => draftDirty.isDirty(pageId),
      deactivate,
      // Phase 2: after a rollback re-seeds from the last saved draft, the page is
      // clean again. Clear the registry so the evicted clients' re-session reads
      // draftDirty:false from the /api/session bootstrap.
      onRolledBack: (pageId) => { draftDirty.markClean(pageId); },
      restore,
      // Phase 3: after a restore overwrites pages_v2 and re-seeds, the live doc
      // equals the just-written rows — clean. Clear the registry so the evicted
      // clients' re-session reads draftDirty:false from /api/session.
      onRestored: (pageId) => { draftDirty.markClean(pageId); },
    }),
  });
  return server;
}
