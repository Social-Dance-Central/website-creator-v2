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

import { Server, type Document, type Hocuspocus } from "@hocuspocus/server";
import type { CloseEvent } from "@hocuspocus/common";
import type { SupabaseClient } from "@supabase/supabase-js";
import * as Y from "yjs";
import { z } from "zod";

import {
  createServiceRoleClient,
  CURRENT_YDOC_SCHEMA_VERSION,
  getActiveYDocAuthorityEpoch,
  getYDocAuthorityEpoch,
  loadOrHydrateYDoc,
  persistYDoc,
  resolveSessionAuthority,
} from "./document-persistence.js";
import { AUTHORITY_REPAIR_ORIGIN, guardAdminOnlyFields } from "./admin-only-fields.js";
import { projectYDocToNormalized, type ProjectionResult } from "./projection.js";
import {
  DRAFT_EDITS_MAX_BODY_BYTES,
  DRAFT_EDITS_PATH,
  DRAFT_FIELDS_PATH,
  makeDraftEditsHandler,
  DraftDocBusyError,
  makeDraftFieldsHandler,
  parseDraftEditsBody,
  readBody,
} from "./draft-edits.js";
import { captureCollabOnce } from "./telemetry.js";
import { abortable, withDeadline, type AbortableQuery } from "../shared/deadline.js";
import { nodeClientIpRequest, resolveClientIp, type ClientIpPolicy } from "../shared/client-ip.js";
import { limiterKey } from "../shared/limiter-key.js";
import { getLogger } from "../shared/logger.js";

/** Context attached to an authenticated connection (returned by onAuthenticate). */
export interface CollabContext {
  userId: string;
  /** SDC admin (`user_roles`), resolved server-side at authentication; false when the lookup fails. */
  isAdmin: boolean;
  accessToken: string;
  authorizedAt: number;
  pageId: string;
  authorityEpoch: number;
  presence: AuthenticatedPresence;
}

export interface AuthorizedPageContext {
  userId: string;
  isAdmin: boolean;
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
/**
 * Signature of the lightweight `/api/session` authority resolver — returns the
 * room generation without loading/decoding the whole Y.Doc on the warm path.
 * Injectable for tests.
 */
export type ResolveSessionAuthorityFn = (
  pageId: string,
  signal?: AbortSignal,
) => Promise<{ authorityEpoch: number; schemaVersion: number }>;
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
export type SerializePageOperation = <T>(pageId: string, operation: () => Promise<T>) => Promise<T>;
export type ReadinessFn = () => Promise<void>;

/** Bounded persistence retries before Hocuspocus is told the store failed. */
export const DEFAULT_PERSIST_RETRY_DELAYS_MS = [250, 1_000] as const;
const DEFAULT_RECOVERY_RETRY_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000] as const;
const DEFAULT_OPERATION_TIMEOUT_MS = 30_000;

/**
 * Worst-case wall-clock a single onStoreDocument persist may consume before it
 * either succeeds or exhausts its retries and rejects. Every attempt can burn a
 * full operationTimeoutMs, and between attempts we sleep the retry delays:
 *
 *   attempts        = retryDelays.length + 1
 *   worst-case time = operationTimeoutMs * attempts + sum(retryDelays)
 *
 * Graceful shutdown must OUTLAST this — see deriveShutdownDurabilityTimeoutMs.
 */
export function worstCasePersistBudgetMs(
  operationTimeoutMs: number,
  retryDelaysMs: readonly number[] = DEFAULT_PERSIST_RETRY_DELAYS_MS,
): number {
  const attempts = retryDelaysMs.length + 1;
  const retrySleepMs = retryDelaysMs.reduce((sum, delay) => sum + delay, 0);
  return operationTimeoutMs * attempts + retrySleepMs;
}

/** Headroom over the worst-case persist so shutdown never races the final attempt. */
export const SHUTDOWN_DURABILITY_MARGIN_MS = 5_000;

/**
 * Derive the graceful-shutdown durability budget from the persist budget so the
 * two can never drift apart.
 *
 * INVARIANT: shutdown must outlast a full persist + retry sequence in
 * onStoreDocument. If it does not, server.destroy() is force-timed-out mid-write
 * and the in-flight edit is lost on redeploy during a DB slowdown (audit H2).
 */
export function deriveShutdownDurabilityTimeoutMs(
  operationTimeoutMs: number,
  retryDelaysMs: readonly number[] = DEFAULT_PERSIST_RETRY_DELAYS_MS,
): number {
  return worstCasePersistBudgetMs(operationTimeoutMs, retryDelaysMs) + SHUTDOWN_DURABILITY_MARGIN_MS;
}
export const DEFAULT_MAX_WEBSOCKET_PAYLOAD_BYTES = 16 * 1024 * 1024;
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
  /**
   * Claude's draft reads/edits (server/collab/draft-edits.ts). They come from the web
   * server's connector, so many people share one address: a roomy pre-auth bucket per
   * address, and the real budget per user after the token is checked.
   */
  draft: CollabRateLimiter;
  draftPreAuth: CollabRateLimiter;
  socketConnections: CollabRateLimiter;
  socketMessages: CollabRateLimiter;
}

/**
 * In-memory fixed-window limiter; the collab deployment is intentionally single-replica.
 *
 * Bounded without ever refusing a caller for being NEW (same policy as the exported
 * server's `makeWindowLimiter` in core.mjs): every bucket has the same window, so Map
 * insertion order is also expiry order. Expired buckets are swept off the front on each
 * call and, when `maxKeys` live buckets are tracked, the OLDEST one is evicted to admit
 * the new key. Flooding the table with fake keys (a routed /48 gives 65,536 /64 keys) can
 * only make old counters start over; it cannot lock new editors out of `/session` and
 * `/flush`, which this limiter guards per visitor before auth and per user after it
 * (see makeOnRequest).
 */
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
      for (const [candidate, value] of entries) {
        if (value.resetsAt > checkedAt) break;
        entries.delete(candidate);
      }
      let entry = entries.get(key);
      if (!entry) {
        if (entries.size >= maxKeys) {
          const oldest = entries.keys().next();
          if (!oldest.done) entries.delete(oldest.value);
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
    draft: createFixedWindowRateLimiter({ max: 30 }),
    draftPreAuth: createFixedWindowRateLimiter({ max: 600 }),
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
  return withDeadline(operation, timeoutMs, label, { message: `${label} timeout` });
}

/** Bound and actively abort one data-plane operation when its deadline expires. */
async function withServerDeadline<T>(
  operation: (signal: AbortSignal) => PromiseLike<T>,
  timeoutMs: number,
  label: string,
): Promise<T> {
  const controller = new AbortController();
  return withDeadline(operation(controller.signal), timeoutMs, label, {
    message: `${label} timeout`,
    onTimeout: (error) => { controller.abort(error); },
  });
}

/** Attach the operation signal to a Supabase builder (fails closed without `abortSignal`). */
function executeAbortableQuery<T>(
  query: AbortableQuery<T>,
  signal: AbortSignal,
): PromiseLike<T> {
  return abortable(query, signal);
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
const pageIdSchema = z.guid();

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
  }, AUTHORITY_REPAIR_ORIGIN);
  return initialized ? "initialized" : "repaired";
}

/** Close a client that attempted to mutate server-owned Y.Doc metadata. */
export function makeOnChangeValidateAuthority() {
  return function onChange(payload: {
    documentName: string;
    document: Y.Doc;
    connection?: { close: (event?: CloseEvent) => void };
  }): Promise<void> {
    const room = parseCollabRoomName(payload.documentName);
    if (!room) throw new UnauthorizedError();
    if (repairAuthorityMetadata(payload.document, room) !== "repaired") return Promise.resolve();
    getLogger().warn(
      { documentName: payload.documentName, pageId: room.pageId },
      "collab client attempted to modify protected document metadata",
    );
    payload.connection?.close({ code: 4400, reason: "Invalid collaboration metadata" });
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
 * Resolve whether `userId` is an SDC admin (`user_roles`), for the admin-only
 * page fields (admin-only-fields.ts). Never throws: a failed or timed-out lookup
 * resolves to `false` (fail closed to a non-admin; editing rights are separate).
 * Used at authentication and again on every periodic reauthorization, so a
 * demoted admin loses admin-field rights on a live connection.
 */
async function resolveIsAdmin(
  client: SupabaseClient,
  ids: { pageId: string; userId: string },
  operationTimeoutMs: number,
): Promise<boolean> {
  const log = getLogger();
  try {
    const { data, error } = await withServerDeadline(
      (signal) => executeAbortableQuery(
        client.from("user_roles").select("role").eq("user_id", ids.userId).eq("role", "admin").maybeSingle(),
        signal,
      ),
      operationTimeoutMs,
      "admin role lookup",
    ) as { data: unknown; error: { message: string } | null };
    if (error) log.warn({ ...ids, err: error.message }, "collab admin role lookup failed");
    return !error && data != null;
  } catch (err) {
    log.warn({ ...ids, err }, "collab admin role lookup threw");
    return false;
  }
}

/**
 * Copy a freshly resolved admin role onto the connection's context. Hocuspocus
 * keeps the context object the connection was created with on
 * `connection.context` (what the admin-field guard reads from the transaction
 * origin), while a token sync swaps the hook payload's context for a new object;
 * update both so the guard sees the current role.
 */
function applyAdminRole(
  context: CollabContext,
  connection: { context?: unknown } | undefined,
  isAdmin: boolean,
): void {
  context.isAdmin = isAdmin;
  const live = connection?.context;
  if (typeof live === "object" && live !== null && live !== context) {
    (live as { isAdmin?: unknown }).isAdmin = isAdmin;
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

    // d. Admin role, for the admin-only page fields (admin-only-fields.ts). Fails
    // closed to a non-admin: the connection is still allowed to edit the page.
    const isAdmin = await resolveIsAdmin(client, { pageId, userId }, operationTimeoutMs);

    // e. Success — attach the authenticated user to the connection context.
    log.info({ pageId, userId, isAdmin }, "collab page auth granted");
    return { userId, isAdmin, accessToken: token, authorizedAt: Date.now(), pageId, presence };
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

/**
 * The pre-auth rate-limit key of an HTTP `/api/session` or `/api/flush` request, or
 * `null` when the request carries no per-visitor address.
 *
 * The address comes from the editor host's one client-IP rule
 * (server/shared/client-ip.ts): Cloudflare's `CF-Connecting-IP` behind the origin secret,
 * else Railway's `X-Real-IP`, else the socket peer. Railway's `X-Real-IP` is the address
 * Railway's edge received the connection from, and this service sits behind Cloudflare,
 * so that is the shared Cloudflare EDGE address: keying on it collapsed every editor
 * behind one edge into one bucket (#512, reverted in #514), and one unauthenticated
 * client could then 429 publishing and page switching for all of them. Such
 * a request gets NO pre-auth bucket (`null`); it is still limited per authenticated user
 * after the token is validated (see makeOnRequest). A verified Cloudflare address or a
 * direct peer (local/self-hosted runs) is per visitor and is keyed through `limiterKey`
 * (IPv6 by its /64, IPv4-mapped as IPv4), the same rule as every editor limiter.
 */
export function derivePreAuthClientKey(
  request: Pick<IncomingMessage, "headers" | "socket"> | undefined,
  policy: ClientIpPolicy,
): string | null {
  if (!request) return limiterKey("unknown");
  const { ip, source } = resolveClientIp(nodeClientIpRequest(request), policy);
  if (source === "railway") return null;
  return limiterKey(ip);
}

/**
 * Bound authenticated websocket joins per user/page before a room is allocated.
 *
 * Keyed by the authenticated `${userId}:${pageId}` so it throttles a genuine
 * per-user reconnect storm without punishing unrelated users.
 *
 * NOTE: a pre-auth, IP-keyed connect throttle was tried (H2) but reverted — behind
 * the Cloudflare→Railway proxy chain `X-Real-IP` is the shared Cloudflare edge IP,
 * so every user collapsed into one bucket and legitimate collab connects were
 * rejected (editor showed "Failed to load page"). Re-add unauthenticated-flood
 * protection at the edge (Cloudflare WS rate limiting), where the per-IP key is real.
 */
export function makeRateLimitedAuthorize(
  authorize: AuthorizeFn,
  limiter: CollabRateLimiter,
): AuthorizeFn {
  return async (payload: { token: string; documentName: string; request?: IncomingMessage }) => {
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
    connection?: { close: (event?: CloseEvent) => void; context?: unknown };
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
      // Re-resolve the admin role too: a demoted admin must lose the
      // admin-only page fields on a live connection, not keep them until reconnect.
      applyAdminRole(
        context,
        payload.connection,
        await resolveIsAdmin(client, { pageId: context.pageId, userId: context.userId }, operationTimeoutMs),
      );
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
 * Sanitize inbound awareness so a connection can only ever present its OWN
 * authenticated identity — WITHOUT closing the socket and WITHOUT dropping a
 * legitimate presence frame.
 *
 * Two hard requirements, learned the hard way:
 *  1. NEVER throw. Hocuspocus turns a thrown awareness hook into a socket CLOSE,
 *     and because the browser Y.Doc keeps its clientID across the provider's
 *     auto-reconnect, a close re-fires the same rejection on the next connect — an
 *     unrecoverable connect → close → reconnect storm that also hammers Supabase.
 *  2. NEVER drop a state this connection is allowed to write. Clients here send
 *     MULTI-ID awareness frames as the steady state (a stable client id plus a
 *     rotating one), so any "ambiguous ⇒ drop" heuristic drops every frame and
 *     presence never accumulates (roomStateCount stays 0) — the empty-banner bug.
 *
 * So: strip only the client ids owned by ANOTHER live connection (a client may not
 * hijack a peer's presence), and OVERWRITE the client-supplied `user` on every
 * remaining state with this connection's server-authenticated identity
 * (`context.presence`). A client therefore can never forge a different user's
 * name/color, and can never overwrite a live peer — but its own presence always
 * flows. Mutating the states map is honoured because Hocuspocus re-encodes the
 * awareness update from this exact (scratch) map AFTER the hook (see
 * hocuspocus-server.esm.js MessageType.Awareness). We only ever delete keys or
 * replace the value of a key already in the frame, so we never introduce a
 * meta-less client id (which would make `encodeAwarenessUpdate` throw → close).
 * `derivePresenceList` on the client dedupes by user id, so the several client ids
 * one connection may carry collapse to a single avatar.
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
    // A socket-driven awareness write always carries both document and connection;
    // server-internal writes have no context and already returned above. If we can't
    // identify our own connection we cannot tell self from a peer — stamp nothing
    // rather than risk stamping (hijacking) a peer's id. Fail safe, never throw.
    if (!document || !connection) return Promise.resolve();

    // Client IDs owned by OTHER live connections on this document — a connection may
    // never write another live connection's presence, so these are stripped.
    const ownedElsewhere = new Set<number>();
    for (const other of document.getConnections()) {
      if (other === connection) continue;
      for (const id of document.getClients(other) as Set<unknown>) {
        if (typeof id === "number") ownedElsewhere.add(id);
      }
    }

    // Strip foreign (peer-owned) ids; stamp the authenticated identity onto every
    // remaining state so a client can never present as a different user. Never throw,
    // never drop a non-foreign state.
    for (const id of [...payload.states.keys()]) {
      if (ownedElsewhere.has(id)) {
        payload.states.delete(id);
        continue;
      }
      const state = payload.states.get(id) ?? {};
      payload.states.set(id, { ...state, user: { ...payload.context.presence } });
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
      /** Hocuspocus's own context object (read by the admin-field guard). */
      context?: unknown;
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
          connection: record.connection,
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
    connection?: { context?: unknown };
  }): Promise<CollabContext> {
    const context = await authorize({ token: payload.token, documentName: payload.documentName });
    // The fresh context carries a freshly resolved admin role; mirror it onto the
    // connection's own context, which the admin-field guard reads.
    applyAdminRole(context, payload.connection, context.isAdmin);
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
  /**
   * The per-page serializer. The durable read waits for a running draft edit
   * (server/collab/draft-edits.ts) to persist, so a room that opens meanwhile starts
   * from the edited binary instead of storing an older one over it.
   */
  serialize?: SerializePageOperation;
}) {
  const {
    load,
    operationTimeoutMs = DEFAULT_OPERATION_TIMEOUT_MS,
    serialize = async (_pageId, operation) => operation(),
  } = deps;
  return async function onLoadDocument(payload: {
    documentName: string;
    document: Y.Doc;
  }): Promise<Y.Doc> {
    const { documentName, document } = payload;
    const room = parseCollabRoomName(documentName);
    if (!room) throw new UnauthorizedError();
    let bytes: Uint8Array;
    try {
      bytes = await serialize(room.pageId, () => withServerDeadline(
        (signal) => load(room.pageId, signal),
        operationTimeoutMs,
        "document load",
      ));
    } catch (err) {
      // A real hydrate/activate failure = the page WON'T OPEN. Rare + terminal + currently
      // invisible; surface it (deduped per page). UnauthorizedError (bad room/epoch) never
      // reaches here — it's thrown around this block, not by load().
      captureCollabOnce(`hydrate:${room.pageId}`, err, {
        source: "collab-hydrate",
        pageId: room.pageId,
        reason: "hydrate-failed",
      });
      throw err;
    }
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
  serialize?: SerializePageOperation;
  retryDelaysMs?: readonly number[];
  sleep?: SleepFn;
  onPersistenceExhausted?: (payload: StoreDocumentPayload) => void;
  onPersisted?: (payload: StoreDocumentPayload) => void;
  operationTimeoutMs?: number;
}) {
  const {
    persist,
    project,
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

    // C4a: project the authoritative Y.Doc back into the normalized
    // pages_v2/sections/translations rows so get_full_page_service (publish /
    // preview / export) stays current. Best-effort — never let it crash the
    // hook — but its OUTCOME is broadcast so a silent projection failure (stale
    // rows behind a "Synced" doc) becomes visible in the editor's indicator.
    try {
      const result = await withServerDeadline(
        (signal) => project(pageId, snapshot, signal),
        operationTimeoutMs,
        "document projection",
      );
      if (result.status === "written") {
        broadcastSyncHealth(document, { ok: true, durableStateVector });
      } else {
        getLogger().warn(
          { documentName, pageId, status: result.status, reason: result.reason },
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
        { documentName, pageId, err },
        "collab projection threw unexpectedly — normalized rows are stale; warning clients",
      );
      broadcastSyncHealth(document, {
        ok: false,
        reason: "projection-error",
        durableStateVector,
      });
    }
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

/**
 * Outcome of the C4b publish flush. `ok:true` ⇒ the normalized rows are now a
 * byte-exact projection of the live Y.Doc at flush time (the client may export);
 * `ok:false` carries the HTTP status the endpoint returns + a COARSE reason
 * (never internal detail) so the client ABORTS publish rather than export stale
 * or partial data.
 */
export type FlushResult =
  | { ok: true; version: number }
  | { ok: false; httpStatus: number; reason: string; retryAfterSeconds?: number };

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
  /** Count one flush against the authenticated user's budget (after the token is validated). */
  limitUser?: (userId: string) => RateLimitDecision;
}) {
  const {
    authorizePage,
    getActiveAuthorityEpoch,
    getDoc,
    persist,
    project,
    serialize = async (_pageId, operation) => operation(),
    operationTimeoutMs = DEFAULT_OPERATION_TIMEOUT_MS,
    limitUser,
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
      const { userId } = await withServerTimeout(
        authorizePage({ token, pageId }),
        operationTimeoutMs,
        "flush authorization",
      );
      // Per-user budget, counted only once the caller is a validated editor, so it can
      // never be exhausted on someone else's behalf.
      const decision = limitUser?.(userId);
      if (decision && !decision.allowed) {
        return {
          ok: false,
          httpStatus: 429,
          reason: "rate-limited",
          retryAfterSeconds: decision.retryAfterSeconds,
        };
      }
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
        const doc = await withServerDeadline(
          (signal) => getDoc(pageId, authorityEpoch, signal),
          operationTimeoutMs,
          "document resolution",
        );
        if (!doc) {
          log.error({ pageId }, "collab flush: no live document could be resolved for the page");
          return { ok: false, httpStatus: 500, reason: "no-document" };
        }
        // Capture only after entering the page queue: a delayed older store can
        // never commit after this publish snapshot.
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
          log.info({ pageId, version: result.version }, "collab flush: projection committed");
          return { ok: true, version: result.version };
        }
        log.error({ pageId, result }, "collab flush: projection did not commit — aborting publish");
        return {
          ok: false,
          httpStatus: result.status === "aborted" ? 409 : 502,
          reason: result.reason,
        };
      });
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
 * The doc a draft edit writes to: the live room, else the durable binary. A room that is
 * still loading is "busy" (the caller retries): its load may have read the binary before
 * this edit, and the room would later store that older state over the edit. Called under
 * the page serializer, which `onLoadDocument` also takes for its read, so no new load can
 * start reading until the edit is persisted.
 */
async function resolveDraftDoc(
  instance: Hocuspocus<CollabContext>,
  pageId: string,
  authorityEpoch: number,
  load: LoadDocumentFn,
  signal?: AbortSignal,
): Promise<Y.Doc | null> {
  if (instance.loadingDocuments.has(formatCollabRoomName(pageId, authorityEpoch))) {
    throw new DraftDocBusyError();
  }
  return resolveLiveDoc(instance, pageId, authorityEpoch, load, signal);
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
  resolveSessionAuthority: ResolveSessionAuthorityFn;
  persist: PersistDocumentFn;
  project: FlushProjectFn;
  serialize?: SerializePageOperation;
  readiness?: ReadinessFn;
  operationTimeoutMs?: number;
  rateLimiters?: Pick<CollabRateLimiters, "session" | "flush"> & Partial<Pick<CollabRateLimiters, "draft" | "draftPreAuth">>;
  trustRailwayProxy?: boolean;
  /**
   * The Cloudflare origin secret. When set and a request carries it, Cloudflare's
   * `CF-Connecting-IP` is the per-visitor pre-auth key (server/shared/client-ip.ts).
   */
  cloudflareOriginSecret?: string;
  /** CORS allow-list (editor origin(s)) for the flush endpoint. See COLLAB_ALLOWED_ORIGINS. */
  allowedOrigins: Set<string>;
}) {
  const {
    authorizePage,
    getActiveAuthorityEpoch,
    load,
    resolveSessionAuthority,
    persist,
    project,
    serialize,
    readiness = async () => {},
    operationTimeoutMs = DEFAULT_OPERATION_TIMEOUT_MS,
    rateLimiters = createCollabRateLimiters(),
    trustRailwayProxy = Boolean(process.env.RAILWAY_ENVIRONMENT_ID),
    cloudflareOriginSecret,
    allowedOrigins,
  } = deps;
  const draftLimiter = rateLimiters.draft ?? createFixedWindowRateLimiter({ max: 30 });
  const draftPreAuthLimiter = rateLimiters.draftPreAuth ?? createFixedWindowRateLimiter({ max: 600 });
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
    const isDraftEdits = url.pathname === DRAFT_EDITS_PATH;
    const isDraftFields = url.pathname === DRAFT_FIELDS_PATH;
    if (!isFlush && !isSession && !isDraftEdits && !isDraftFields) {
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

    const isDraft = isDraftEdits || isDraftFields;
    const limiter = isSession ? rateLimiters.session : isDraft ? draftLimiter : rateLimiters.flush;
    const preAuthLimiter = isDraft ? draftPreAuthLimiter : limiter;
    const rejectRateLimited = (retryAfterSeconds: number): Promise<void> => {
      const responseHeaders: Record<string, string> = {
        "Content-Type": "application/json",
        "Retry-After": String(retryAfterSeconds),
      };
      if (allowOrigin) {
        responseHeaders["Access-Control-Allow-Origin"] = allowOrigin;
        responseHeaders.Vary = "Origin";
      }
      response.writeHead(429, responseHeaders);
      response.end(JSON.stringify({ ok: false, reason: "rate-limited" }));
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      return Promise.reject();
    };

    // Two budgets of the same size. Before auth, a per-VISITOR address
    // bounds unauthenticated work; a request whose only address is the shared
    // Cloudflare edge gets no pre-auth bucket, so one client can never lock every
    // editor behind that edge out of /session and /flush (#512). After the token is
    // validated, each editor has their own budget whatever the address.
    const preAuthKey = derivePreAuthClientKey(request, {
      onRailway: trustRailwayProxy,
      cloudflareOriginSecret,
    });
    if (preAuthKey !== null) {
      const visitorLimit = preAuthLimiter.consume(`ip:${preAuthKey}`);
      if (!visitorLimit.allowed) return rejectRateLimited(visitorLimit.retryAfterSeconds);
    }
    const limitUser = (userId: string): RateLimitDecision => limiter.consume(`user:${userId}`);

    const pageId = url.searchParams.get("pageId") ?? "";
    const token = extractBearerToken(request.headers.authorization);
    if (isSession) {
      let userId: string;
      try {
        ({ userId } = await authorizePage({ token, pageId }));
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
      const userLimit = limitUser(userId);
      if (!userLimit.allowed) return rejectRateLimited(userLimit.retryAfterSeconds);
      let httpStatus = 200;
      let body: string;
      try {
        // Resolve the room generation WITHOUT loading + decoding the whole Y.Doc
        // on the warm path: the epoch is an indexed column and is the same value
        // the WS onAuthenticate/onLoadDocument checks already trust. A cold or
        // stale-schema page still falls through to a full hydrate/migrate inside
        // resolveSessionAuthority.
        const { authorityEpoch, schemaVersion } = await withServerDeadline(
          (signal) => resolveSessionAuthority(pageId, signal),
          operationTimeoutMs,
          "session authority resolve",
        );
        body = JSON.stringify({
          ok: true,
          authorityEpoch,
          schemaVersion,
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

    // Claude's draft edits (server/collab/draft-edits.ts): a server-to-server call from the
    // connector with the person's own token. Same gate and per-user budget as a flush.
    if (isDraftEdits || isDraftFields) {
      const respond = (status: number, payload: unknown, retryAfterSeconds?: number): Promise<void> => {
        const responseHeaders: Record<string, string> = { "Content-Type": "application/json" };
        if (retryAfterSeconds !== undefined) responseHeaders["Retry-After"] = String(retryAfterSeconds);
        if (allowOrigin) {
          responseHeaders["Access-Control-Allow-Origin"] = allowOrigin;
          responseHeaders.Vary = "Origin";
        }
        response.writeHead(status, responseHeaders);
        response.end(JSON.stringify(payload));
        // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
        return Promise.reject();
      };
      const resolveAuthorityEpoch = async (id: string): Promise<number> => (await withServerDeadline(
        (signal) => resolveSessionAuthority(id, signal),
        operationTimeoutMs,
        "draft authority resolve",
      )).authorityEpoch;
      // Room names use the lowercase id the editor sends; "ABC…" would miss the live room.
      const draftPageId = pageId.toLowerCase();
      const readDraftDoc = (id: string, epoch: number): Promise<Y.Doc | null> => withServerDeadline(
        (signal) => resolveLiveDoc(instance, id, epoch, load, signal),
        operationTimeoutMs,
        "draft document resolution",
      );
      const authorizeDraft = (payload: { token: string; pageId: string }) =>
        withServerTimeout(authorizePage(payload), operationTimeoutMs, "draft authorization");
      if (isDraftFields) {
        const fields = await makeDraftFieldsHandler({
          authorizePage: authorizeDraft,
          resolveAuthorityEpoch,
          getDoc: readDraftDoc,
          limitUser,
        })({ pageId: draftPageId, token });
        return fields.ok
          ? respond(200, { ok: true, fields: fields.fields })
          : respond(fields.httpStatus, { ok: false, reason: fields.reason }, fields.retryAfterSeconds);
      }
      const raw = await readBody(request, DRAFT_EDITS_MAX_BODY_BYTES);
      let edits: ReturnType<typeof parseDraftEditsBody> = null;
      try {
        edits = raw === null ? null : parseDraftEditsBody(JSON.parse(raw));
      } catch {
        edits = null;
      }
      if (!edits) return respond(400, { ok: false, reason: "bad-request" });
      const applyEdits = makeDraftEditsHandler({
        authorizePage: authorizeDraft,
        resolveAuthorityEpoch,
        getActiveAuthorityEpoch: (id) => withServerDeadline(
          (signal) => getActiveAuthorityEpoch(id, signal),
          operationTimeoutMs,
          "draft edit authority lookup",
        ),
        getDoc: (id, epoch) => withServerDeadline(
          (signal) => resolveDraftDoc(instance, id, epoch, load, signal),
          operationTimeoutMs,
          "draft edit document resolution",
        ),
        persist: (id, update, epoch) => withServerDeadline(
          (signal) => persist(id, update, epoch, signal),
          operationTimeoutMs,
          "draft edit persistence",
        ),
        project: async (id, doc) => (await withServerDeadline(
          (signal) => project(id, doc, signal),
          operationTimeoutMs,
          "draft edit projection",
        )).status === "written",
        serialize,
        limitUser,
      });
      const result = await applyEdits({ pageId: draftPageId, token, edits });
      return result.ok
        ? respond(200, { ok: true, results: result.results, saved: result.saved })
        : respond(result.httpStatus, { ok: false, reason: result.reason }, result.retryAfterSeconds);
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
      limitUser,
    });
    const result = await flush({ pageId, authorityEpoch, token });

    const httpStatus = result.ok ? 200 : result.httpStatus;
    const body = result.ok
      ? JSON.stringify({ ok: true, version: result.version })
      : JSON.stringify({ ok: false, reason: result.reason });
    const responseHeaders: Record<string, string> = { "Content-Type": "application/json" };
    if (!result.ok && result.retryAfterSeconds !== undefined) {
      responseHeaders["Retry-After"] = String(result.retryAfterSeconds);
    }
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
  /** Enable permessage-deflate so a large Y.Doc sync frame is compressed on the
   *  wire (keeps it under an upstream proxy's websocket message ceiling). Default true. */
  wsCompression?: boolean;
  /** Service-role Supabase client (auth + authz). Defaults to the real factory. */
  client?: SupabaseClient;
  /** Hydrate/load fn. Defaults to the C3a {@link loadOrHydrateYDoc}. */
  load?: LoadDocumentFn;
  /** Read the active authority generation without activating an inactive page. */
  getActiveAuthorityEpoch?: GetAuthorityEpochFn;
  /**
   * Resolve the `/api/session` room generation without decoding the whole Y.Doc
   * on the warm path. Defaults to {@link resolveSessionAuthority}.
   */
  resolveSessionAuthority?: ResolveSessionAuthorityFn;
  /** Persist fn. Defaults to the C3a {@link persistYDoc}. */
  persist?: PersistDocumentFn;
  /** Bounded retry delays for transient Y.Doc persistence failures. */
  persistRetryDelaysMs?: readonly number[];
  /** Background retry cadence after the bounded store-hook attempts are exhausted. */
  persistRecoveryDelaysMs?: readonly number[];
  /** C4a projection fn (Y.Doc → normalized rows). Defaults to {@link projectYDocToNormalized}. */
  project?: FlushProjectFn;
  /** C4b flush projection fn (returns {@link ProjectionResult}). Defaults to {@link projectYDocToNormalized}. */
  flushProject?: FlushProjectFn;
  /** CORS allow-list (editor origin(s)) for POST /api/flush. See COLLAB_ALLOWED_ORIGINS. */
  allowedOrigins: Set<string>;
  /** Database-aware readiness probe used by deployment health checks. */
  readiness?: ReadinessFn;
  /** Cloudflare origin secret (CLOUDFLARE_ORIGIN_SECRET); see makeOnRequest. */
  cloudflareOriginSecret?: string;
}

/**
 * Construct (but do NOT start) the Hocuspocus collab `Server`. The caller
 * (server/collab/index.ts) invokes `.listen()`. Inbound awareness identity is
 * replaced with the authenticated server context before broadcast. Importing
 * this module has no side effects, which keeps the hooks unit-testable.
 */
/**
 * Server→client keepalive cadence. A {@link HocuspocusProvider} force-reconnects
 * after `messageReconnectTimeout` (30s) of receiving NO message, and Hocuspocus
 * sends no periodic application ping — so a solo or idle editor's socket would drop
 * and reconnect every ~30s (a visible sync-status flicker, plus a fresh Y.Doc
 * clientID each reconnect). We broadcast a tiny stateless payload to every live room
 * WELL BELOW that 30s window; the client ignores the payload but any inbound message
 * resets its reconnect timer. Must stay < 30s with margin for jitter/one miss.
 */
const COLLAB_KEEPALIVE_INTERVAL_MS = 20_000;
/**
 * The keepalive payload. Deliberately NOT a `sync-health` message, so the client's
 * `parseSyncHealthMessage` returns null and it is ignored (the reconnect-timer reset
 * is the only effect). Shape mirrors other stateless traffic (a `type` tag).
 */
export const COLLAB_KEEPALIVE_PAYLOAD = JSON.stringify({ type: "keepalive" });

/** One keepalive sweep: broadcast the no-op payload to every live room, never
 * letting a room mid-teardown abort the rest of the sweep. Exported for testing. */
export function sweepCollabKeepalive(
  documents: Iterable<{ broadcastStateless?: (payload: string) => void }>,
): void {
  for (const document of documents) {
    try {
      document.broadcastStateless?.(COLLAB_KEEPALIVE_PAYLOAD);
    } catch {
      // Ignore — a room mid-teardown must not abort the rest of the sweep.
    }
  }
}

export function createCollabServer(options: CreateCollabServerOptions): Server<CollabContext> {
  const operationTimeoutMs = options.operationTimeoutMs ?? DEFAULT_OPERATION_TIMEOUT_MS;
  const client = options.client ?? createServiceRoleClient();
  const load = options.load
    ?? ((pageId: string, signal?: AbortSignal) => loadOrHydrateYDoc(pageId, client, signal));
  const getActiveAuthorityEpoch = options.getActiveAuthorityEpoch
    ?? ((pageId: string, signal?: AbortSignal) =>
      getActiveYDocAuthorityEpoch(pageId, client, signal));
  const resolveSessionAuthorityFn = options.resolveSessionAuthority
    ?? ((pageId: string, signal?: AbortSignal) =>
      resolveSessionAuthority(pageId, client, signal));
  const persist = options.persist
    ?? ((pageId: string, update: Uint8Array, authorityEpoch: number, signal?: AbortSignal) =>
      persistYDoc(pageId, update, authorityEpoch, client, signal));
  const project =
    options.project ?? ((pageId: string, document: Y.Doc, signal?: AbortSignal) =>
      projectYDocToNormalized(pageId, document, client, undefined, signal));
  // The flush endpoint needs the RESULT-returning projection so it can turn an
  // aborted/failed projection into a non-2xx; default to the C4a fn directly.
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
  const rateLimitedAuthorize = makeRateLimitedAuthorize(
    authorize,
    rateLimiters.socketConnections,
  );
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
    project,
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
      // Compress on the wire so a large page's multi-MB initial sync frame stays
      // under an upstream proxy's (Cloudflare) websocket message ceiling. `threshold`
      // skips the CPU cost for small frames. Set wsCompression=false to disable.
      perMessageDeflate:
        (options.wsCompression ?? true) ? { threshold: 1024 } : false,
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
    onChange: makeOnChangeValidateAuthority(),
    connected: (payload) => {
      activeReauthorization.connected(payload);
      return Promise.resolve();
    },
    onDisconnect: (payload) => {
      activeReauthorization.disconnected(payload);
      return Promise.resolve();
    },
    onLoadDocument: makeOnLoadDocument({ load, operationTimeoutMs, serialize }),
    // Non-admins can't change app mode / plugin switches (admin-only-fields.ts).
    afterLoadDocument: ({ document }) => {
      guardAdminOnlyFields(document);
      return Promise.resolve();
    },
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
      resolveSessionAuthority: resolveSessionAuthorityFn,
      persist,
      project: flushProject,
      serialize,
      readiness,
      rateLimiters,
      cloudflareOriginSecret: options.cloudflareOriginSecret,
      allowedOrigins: options.allowedOrigins,
      operationTimeoutMs,
    }),
  });

  // Keepalive sweep: broadcast a no-op stateless message to every live room every
  // COLLAB_KEEPALIVE_INTERVAL_MS so an otherwise-idle/solo editor's socket keeps
  // receiving traffic and never trips the client's 30s reconnect timer (see the
  // constant's doc). Unref'd so it never keeps the process alive; index.ts owns the
  // graceful drain + shutdown. A document tearing down mid-sweep must not crash it.
  const keepaliveTimer = setInterval(() => {
    sweepCollabKeepalive(
      server.hocuspocus.documents.values() as Iterable<{
        broadcastStateless?: (payload: string) => void;
      }>,
    );
  }, COLLAB_KEEPALIVE_INTERVAL_MS);
  keepaliveTimer.unref();

  return server;
}
