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

/** Local-dev default when `VITE_COLLAB_URL` is unset (matches COLLAB_PORT 1234). */
export const DEFAULT_COLLAB_URL = "ws://localhost:1234";

/**
 * The auth token, as accepted by Hocuspocus. Prefer the FUNCTION form: it is
 * re-invoked on every (re)connect, so a token refreshed by Supabase in the
 * background is picked up automatically on the next reconnect without any
 * explicit re-wiring. A bare string is a one-shot value (fine for tests).
 */
export type CollabToken = string | (() => string) | (() => Promise<string>);

/** Websocket connection status, mirrors Hocuspocus's `WebSocketStatus` values. */
export type CollabConnectionStatus = "connecting" | "connected" | "disconnected";

/**
 * Resolve the collab websocket URL: an explicit override wins, else the
 * build-time `VITE_COLLAB_URL`, else the local-dev default. An empty/whitespace
 * value is treated as unset so a blank env var never produces a bogus URL.
 */
export function resolveCollabUrl(explicit?: string): string {
  const configured = (explicit ?? import.meta.env.VITE_COLLAB_URL)?.trim();
  return configured && configured.length > 0 ? configured : DEFAULT_COLLAB_URL;
}

export interface CreateCollabProviderOptions {
  /** Page id — the Hocuspocus room name (documentName). */
  pageId: string;
  /** The Y.Doc to sync; the server hydrates it via onLoadDocument on connect. */
  doc: Y.Doc;
  /** Supabase access token (or a function returning one) for onAuthenticate. */
  token: CollabToken;
  /** Explicit URL override; defaults via {@link resolveCollabUrl}. */
  url?: string;
  /** Fired whenever the first (or a re-established) sync completes/lapses. */
  onSynced?: (synced: boolean) => void;
  /** Fired on every websocket status transition. */
  onStatus?: (status: CollabConnectionStatus) => void;
  /** Fired when the server rejects the token/authorization (fails closed). */
  onAuthenticationFailed?: (reason: string) => void;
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
    name: options.pageId,
    document: options.doc,
    token: options.token,
    onSynced: ({ state }) => options.onSynced?.(state),
    onStatus: ({ status }) => options.onStatus?.(status as CollabConnectionStatus),
    onAuthenticationFailed: ({ reason }) => options.onAuthenticationFailed?.(reason),
  });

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
