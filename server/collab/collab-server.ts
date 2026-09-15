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
 * SECURITY — `onAuthenticate` is the ONLY gate.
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
import { Server } from "@hocuspocus/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import * as Y from "yjs";
import { z } from "zod";

import {
  createServiceRoleClient,
  loadOrHydrateYDoc,
  persistYDoc,
} from "./document-persistence.js";
import { projectYDocToNormalized } from "./projection.js";
import { getLogger } from "../shared/logger.js";

/** Context attached to an authenticated connection (returned by onAuthenticate). */
export interface CollabContext {
  userId: string;
}

/** Signature of the C3a hydrate/load fn — injectable for tests. */
export type LoadDocumentFn = (pageId: string) => Promise<Uint8Array>;
/** Signature of the C3a persist fn — injectable for tests. */
export type PersistDocumentFn = (pageId: string, update: Uint8Array) => Promise<void>;
/** Signature of the C4a projection fn (Y.Doc → normalized rows) — injectable for tests. */
export type ProjectDocumentFn = (pageId: string, document: Y.Doc) => Promise<unknown>;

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
    return { userId };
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
  project: ProjectDocumentFn;
}) {
  const { persist, project } = deps;
  return async function onStoreDocument(payload: {
    documentName: string;
    document: Y.Doc;
  }): Promise<void> {
    const { documentName, document } = payload;
    await persist(documentName, Y.encodeStateAsUpdate(document));

    // C4a: project the authoritative Y.Doc back into the normalized
    // pages_v2/sections/translations rows so get_full_page_service (publish /
    // preview / export) stays current. Best-effort — never let it crash the hook.
    try {
      await project(documentName, document);
    } catch (err) {
      getLogger().error(
        { documentName, err },
        "collab projection threw unexpectedly — normalized rows will catch up on the next store",
      );
    }
  };
}

export interface CreateCollabServerOptions {
  /** Websocket listen port. */
  port: number;
  /** onStoreDocument debounce in ms (persist on settle, not per-keystroke). */
  debounceMs: number;
  /** Service-role Supabase client (auth + authz). Defaults to the real factory. */
  client?: SupabaseClient;
  /** Hydrate/load fn. Defaults to the C3a {@link loadOrHydrateYDoc}. */
  load?: LoadDocumentFn;
  /** Persist fn. Defaults to the C3a {@link persistYDoc}. */
  persist?: PersistDocumentFn;
  /** C4a projection fn (Y.Doc → normalized rows). Defaults to {@link projectYDocToNormalized}. */
  project?: ProjectDocumentFn;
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
  const persist = options.persist ?? ((pageId: string, update: Uint8Array) => persistYDoc(pageId, update));
  const project =
    options.project ?? ((pageId: string, document: Y.Doc) => projectYDocToNormalized(pageId, document));

  return new Server<CollabContext>({
    name: "collab",
    port: options.port,
    // Persist on settle, not per keystroke.
    debounce: options.debounceMs,
    // No ASCII start screen — we log our own structured listen line.
    quiet: true,
    onAuthenticate: makeOnAuthenticate({ client }),
    onLoadDocument: makeOnLoadDocument({ load }),
    onStoreDocument: makeOnStoreDocument({ persist, project }),
  });
}
