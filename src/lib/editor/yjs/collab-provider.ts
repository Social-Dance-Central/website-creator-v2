/**
 * @file collab-provider.ts
 * @description Client-side HocuspocusProvider factory (C3c) — the seam that
 * binds a flag-ON editor's Y.Doc to the C3b collab service over websockets.
 *
 * This is a THIN, pure wrapper around `@hocuspocus/provider`'s
 * {@link HocuspocusProvider}: it resolves the collab URL, wires the auth token,
 * and surfaces the sync/connection state through plain callbacks. It holds NO
 * editor-store knowledge, so it can be unit-tested with the provider module
 * mocked (no running websocket server required). The store-facing lifecycle
 * (status slice, connect/disconnect, page switching) lives in the Y.Doc store
 * (`src/store/editor-store.yjs.ts`), which owns the doc this binds to.
 *
 * FLAG-OFF NOTE: nothing on the default (Immer) editor path imports this module,
 * so the `@hocuspocus/provider` dependency never reaches a default build.
 */
import { HocuspocusProvider } from "@hocuspocus/provider";
import type * as Y from "yjs";
import {
  buildAwarenessIdentity,
  derivePresenceList,
  type AwarenessStateEntry,
  type PresenceUser,
} from "@/lib/editor/yjs/presence";
import { resolveCollabHttpUrl, resolveCollabUrl } from "@/lib/editor/yjs/collab-url";
import { COLLAB_YDOC_SCHEMA_VERSION } from "@/lib/editor/yjs/page-ydoc";
export {
  DEFAULT_COLLAB_URL,
  resolveCollabHttpUrl,
  resolveCollabUrl,
} from "@/lib/editor/yjs/collab-url";

/**
 * The auth token, as accepted by Hocuspocus. Prefer the FUNCTION form: it is
 * re-invoked on every (re)connect, so a token refreshed by Supabase in the
 * background is picked up automatically on the next reconnect without any
 * explicit re-wiring. A bare string is a one-shot value (fine for tests).
 */
export type CollabToken = string | (() => string) | (() => Promise<string>);
export const COLLAB_HTTP_TIMEOUT_MS = 15_000;
export { COLLAB_YDOC_SCHEMA_VERSION };

export async function resolveCollabToken(token: CollabToken): Promise<string> {
  return typeof token === "string" ? token : await token();
}

/** Await a token or request while respecting the shared bootstrap abort signal. */
function withAbortSignal<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  const abortError = (): Error => signal.reason instanceof Error
    ? signal.reason
    : new Error(String(signal.reason ?? "Collaboration bootstrap aborted"));
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<T>((resolve, reject) => {
    const abort = (): void => { reject(abortError()); };
    signal.addEventListener("abort", abort, { once: true });
    void promise.then(
      (value) => {
        signal.removeEventListener("abort", abort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", abort);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

/** Authorize and activate a page before opening its generation-specific room. */
export async function fetchCollabSession(options: {
  pageId: string;
  token: CollabToken;
  url?: string;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<{ authorityEpoch: number; schemaVersion: number; draftDirty: boolean }> {
  const timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? COLLAB_HTTP_TIMEOUT_MS);
  const signal = options.signal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : timeoutSignal;
  let response: Response;
  try {
    const accessToken = await withAbortSignal(resolveCollabToken(options.token), signal);
    if (!accessToken) throw new Error("Collaboration authentication failed");
    const request = options.fetchImpl ?? fetch;
    response = await request(
      `${resolveCollabHttpUrl(options.url)}/api/session?pageId=${encodeURIComponent(options.pageId)}`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        signal,
      },
    );
  } catch (error) {
    const errorName = error !== null && typeof error === "object" && "name" in error
      ? String(error.name)
      : "";
    if (errorName === "AbortError" || errorName === "TimeoutError") {
      throw new Error("The collaboration service did not respond. Check your connection and try again.");
    }
    throw error;
  }
  if (!response.ok) {
    if (response.status === 503) throw new Error("Collaboration service is temporarily unavailable");
    throw new Error("Collaboration authentication failed");
  }
  const body = await response.json() as {
    authorityEpoch?: unknown;
    schemaVersion?: unknown;
    draftDirty?: unknown;
  };
  if (typeof body.authorityEpoch !== "number"
    || !Number.isSafeInteger(body.authorityEpoch)
    || body.authorityEpoch < 1) {
    throw new Error("Collaboration service returned an invalid generation");
  }
  if (body.schemaVersion !== COLLAB_YDOC_SCHEMA_VERSION) {
    throw new Error("This editor version is incompatible with the collaboration service. Reload to update.");
  }
  return {
    authorityEpoch: body.authorityEpoch,
    schemaVersion: body.schemaVersion,
    // Phase 1: initial Save-button state. Absent (older server during a rolling
    // deploy) ⇒ dirty (conservative) — a redundant Save is a harmless no-op.
    draftDirty: typeof body.draftDirty === "boolean" ? body.draftDirty : true,
  };
}

/** Websocket connection status, mirrors Hocuspocus's `WebSocketStatus` values. */
export type CollabConnectionStatus = "connecting" | "connected" | "disconnected";

/**
 * WebSocket close code the collab server uses to EVICT a live socket whose
 * authority generation was bumped (rollback/restore) or whose access was
 * revoked — `connection.close({ code, reason })` in
 * `server/collab/collab-server.ts`. Both cases surface here; the client re-runs
 * its session bootstrap to learn whether a NEW generation is available
 * (recoverable epoch bump) or access is gone (genuine, permanent failure).
 */
export const COLLAB_AUTHORITY_REVOKED_CLOSE_CODE = 4403;
/** Close reason paired with {@link COLLAB_AUTHORITY_REVOKED_CLOSE_CODE}. */
export const COLLAB_AUTHORITY_REVOKED_REASON = "Authorization revoked";

/**
 * True when a socket close signals an authority-revoked eviction. On this case
 * the client should re-run its `connect()` bootstrap rather than terminating in
 * `status:"error"`: a fresh `POST /api/session` either learns the new authority
 * generation (recover, no reload) or fails closed (a real revocation then
 * surfaces as an error). Matches on the close CODE or the exact REASON string,
 * since the server always sends both together.
 */
export function isAuthorityRevokedClose(reason: string, code?: number): boolean {
  return code === COLLAB_AUTHORITY_REVOKED_CLOSE_CODE
    || reason === COLLAB_AUTHORITY_REVOKED_REASON;
}

/**
 * Server→client durability signal, carried over Hocuspocus's stateless-message
 * channel. The collab server broadcasts one after every store: `ok:true` when
 * the Y.Doc persisted AND projected into the normalized Supabase rows, else
 * `ok:false` with a COARSE reason (never raw error detail). Lets the client warn
 * that edits aren't reaching the database instead of showing a false "Synced".
 */
export interface SyncHealthSignal {
  ok: boolean;
  reason?: string;
  /** Base64 Yjs state vector for the exact binary durably stored by the server. */
  durableStateVector?: string;
}

/** Discriminator marking a stateless payload as a sync-health broadcast. */
export const SYNC_HEALTH_MESSAGE_TYPE = "sync-health";

/**
 * Parse a raw stateless payload into a {@link SyncHealthSignal}, or `null` if it
 * is not a well-formed sync-health message (any other stateless traffic, or
 * malformed JSON, is ignored rather than throwing).
 */
export function parseSyncHealthMessage(payload: string): SyncHealthSignal | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object") return null;
  const msg = parsed as Record<string, unknown>;
  if (msg.type !== SYNC_HEALTH_MESSAGE_TYPE || typeof msg.ok !== "boolean") return null;
  return {
    ok: msg.ok,
    reason: typeof msg.reason === "string" ? msg.reason : undefined,
    durableStateVector: typeof msg.durableStateVector === "string"
      ? msg.durableStateVector
      : undefined,
  };
}

/** Discriminator marking a stateless payload as a draft-dirty broadcast (Phase 1). */
export const DRAFT_DIRTY_MESSAGE_TYPE = "draft-dirty";

/**
 * Parse a raw stateless payload into a draft-dirty boolean, or `null` if it is
 * not a well-formed draft-dirty message. This is a DISTINCT axis from
 * sync-health: `true` ⇒ an unsaved draft exists (an edit landed since the last
 * Save), `false` ⇒ the draft was just saved (flushed to pages_v2). Any other
 * stateless traffic or malformed JSON returns `null` (ignored, never throws).
 */
export function parseDraftDirtyMessage(payload: string): boolean | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return null;
  }
  if (parsed === null || typeof parsed !== "object") return null;
  const msg = parsed as Record<string, unknown>;
  if (msg.type !== DRAFT_DIRTY_MESSAGE_TYPE || typeof msg.dirty !== "boolean") return null;
  return msg.dirty;
}

/**
 * Resolve the collab websocket URL: an explicit override wins, else the
 * build-time `VITE_COLLAB_URL`, else the local-dev default. An empty/whitespace
 * value is treated as unset so a blank env var never produces a bogus URL.
 */
export interface CreateCollabProviderOptions {
  /** Page id — the Hocuspocus room name (documentName). */
  pageId: string;
  /** Database-fenced generation; forms part of the room identity. */
  authorityEpoch: number;
  /** The Y.Doc to sync; the server hydrates it via onLoadDocument on connect. */
  doc: Y.Doc;
  /** Supabase access token (or a function returning one) for onAuthenticate. */
  token: CollabToken;
  /** Explicit URL override; defaults via {@link resolveCollabUrl}. */
  url?: string;
  /**
   * The local Supabase identity (C4d). When provided, it is written ONCE right
   * after the provider is constructed to the Yjs Awareness local state, as
   * `{ user: { id, name, color } }` — see {@link buildAwarenessIdentity}. Omit
   * to skip the awareness write entirely (e.g. tests that don't exercise
   * presence, or a caller with no resolved session).
   */
  user?: { id: string; email?: string | null; name?: string | null };
  /** Fired whenever the first (or a re-established) sync completes/lapses. */
  onSynced?: (synced: boolean) => void;
  /** Fired on every websocket status transition. */
  onStatus?: (status: CollabConnectionStatus) => void;
  /**
   * Fired when the server or transport closes this document connection. The
   * close `code` is forwarded alongside the reason so the store can detect an
   * authority-revoked eviction (see {@link isAuthorityRevokedClose}).
   */
  onClose?: (reason: string, code?: number) => void;
  /**
   * Fired when the count of LOCAL edits not yet acknowledged by the server
   * changes (`0` ⇒ everything is flushed). Drives the transient "Saving…"
   * indicator distinct from a connection drop.
   */
  onUnsyncedChanges?: (pending: number) => void;
  /** Fired when the server rejects the token/authorization (fails closed). */
  onAuthenticationFailed?: (reason: string) => void;
  /**
   * Fired on every Awareness change with the OTHER connected collaborators —
   * self excluded, deduped by user id (see {@link derivePresenceList}).
   */
  onPresenceChange?: (users: PresenceUser[]) => void;
  /**
   * Fired when the server broadcasts a {@link SyncHealthSignal} (durability of
   * the server-side persist + Supabase projection). Non-sync-health stateless
   * traffic is filtered out before this fires.
   */
  onSyncHealth?: (signal: SyncHealthSignal) => void;
  /**
   * Fired when the server broadcasts a draft-dirty signal (Phase 1): `true` when
   * an unsaved draft exists, `false` after a Save flushes it to pages_v2. Drives
   * the explicit Save button — a DISTINCT axis from {@link onSyncHealth}.
   */
  onDraftDirty?: (dirty: boolean) => void;
}

/** A live provider binding: the raw provider, its sync flag, and teardown. */
export interface CollabProviderHandle {
  provider: HocuspocusProvider;
  /** True once the first server handshake + sync has completed. */
  readonly synced: boolean;
  /** Disconnect + release the socket, document listeners, and awareness. */
  destroy: () => void;
}

/**
 * Construct a {@link HocuspocusProvider} bound to `doc` for the page's room and
 * connect immediately (Hocuspocus connects on construction). The returned handle
 * exposes the sync flag and a `destroy()`; ongoing state is delivered through the
 * `onSynced`/`onStatus`/`onAuthenticationFailed` callbacks.
 */
export function createCollabProvider(options: CreateCollabProviderOptions): CollabProviderHandle {
  const url = resolveCollabUrl(options.url);
  const provider = new HocuspocusProvider({
    url,
    // Versioning the room name is the socket-level compatibility fence: an old
    // client cannot enter a v6 room, and a v6 client cannot enter an old room.
    name: `${options.pageId}:${String(options.authorityEpoch)}:v${String(COLLAB_YDOC_SCHEMA_VERSION)}`,
    document: options.doc,
    token: options.token,
    onSynced: ({ state }) => options.onSynced?.(state),
    onStatus: ({ status }) => options.onStatus?.(status as CollabConnectionStatus),
    onClose: ({ event }) => options.onClose?.(event.reason, event.code),
    onUnsyncedChanges: ({ number }) => options.onUnsyncedChanges?.(number),
    onAuthenticationFailed: ({ reason }) => options.onAuthenticationFailed?.(reason),
    // Awareness (C4d): the local client id used to exclude "self" is the doc's
    // own clientID — Hocuspocus constructs its Awareness as `new Awareness(doc)`,
    // which seeds `awareness.clientID` from `doc.clientID` directly, so this is
    // stable without waiting on the (also-available) `provider.awareness` getter.
    onAwarenessChange: ({ states }) => {
      options.onPresenceChange?.(
        derivePresenceList(states as AwarenessStateEntry[], options.doc.clientID),
      );
    },
    // Server-side durability health (C4e): the collab server broadcasts a
    // stateless "sync-health" message after each store. Ignore any other
    // stateless traffic (parseSyncHealthMessage returns null for it).
    onStateless: ({ payload }) => {
      const signal = parseSyncHealthMessage(payload);
      if (signal) {
        options.onSyncHealth?.(signal);
        return;
      }
      // Phase 1: draft-dirty is a separate stateless message on the same channel.
      const dirty = parseDraftDirtyMessage(payload);
      if (dirty !== null) options.onDraftDirty?.(dirty);
    },
  });

  // Write the local identity once per connection. A reconnect goes through a
  // fresh createCollabProvider() call (the `.collab` slice tears down + rebuilds
  // on page switch), so this naturally re-fires rather than needing its own
  // "session changed" listener.
  if (options.user) {
    provider.setAwarenessField("user", buildAwarenessIdentity(options.user));
  }

  return {
    provider,
    get synced() {
      return provider.synced;
    },
    destroy() {
      provider.destroy();
    },
  };
}
