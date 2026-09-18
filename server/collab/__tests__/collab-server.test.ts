// @vitest-environment node
import type { IncomingMessage, ServerResponse } from "node:http";

import { describe, it, expect, vi } from "vitest";
import * as Y from "yjs";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Connection, Document, Hocuspocus } from "@hocuspocus/server";

import {
  extractBearerToken,
  createCollabServer,
  createFixedWindowRateLimiter,
  createPageOperationSerializer,
  formatCollabRoomName,
  isValidPageId,
  makeFlushHandler,
  makeRollbackHandler,
  makeRestoreHandler,
  makeActiveConnectionReauthorization,
  makeBeforeHandleAwareness,
  makeBeforeHandleMessage,
  makeAuthorizePage,
  makeOnAuthenticate,
  makeOnLoadDocument,
  makeOnChangeValidateAuthority,
  makeOnRequest,
  makeRateLimitedAuthorize,
  makeOnStoreDocument,
  makeOnTokenSync,
  createDraftDirtyRegistry,
  DRAFT_DIRTY_MESSAGE_TYPE,
  FLUSH_PATH,
  ROLLBACK_PATH,
  RESTORE_PATH,
  SESSION_PATH,
  READINESS_PATH,
  DEFAULT_MAX_WEBSOCKET_PAYLOAD_BYTES,
  type AuthorizePageFn,
  type CollabContext,
  type FlushProjectFn,
  type GetDocumentFn,
  type PersistDocumentFn,
} from "../collab-server.js";
import type { ProjectionResult } from "../projection.js";

const PAGE_ID = "11111111-1111-1111-1111-111111111111";
const AUTHORITY_EPOCH = 1;
const ROOM_NAME = formatCollabRoomName(PAGE_ID, AUTHORITY_EPOCH);
const USER_ID = "22222222-2222-2222-2222-222222222222";
const PRESENCE = { id: USER_ID, name: "Editor", color: "#f97316" } as const;

// ---------------------------------------------------------------------------
// Supabase service-role mock: only the two calls onAuthenticate makes —
// `auth.getUser(token)` and `.rpc("user_can_edit_page", …)`.
// ---------------------------------------------------------------------------
function makeClient(opts: {
  getUser?: {
    data: { user: { id: string; email?: string; user_metadata?: Record<string, unknown> } } | null;
    error: { message: string } | null;
  };
  canEdit?: { data: unknown; error: { message: string } | null };
}): { client: SupabaseClient; getUser: ReturnType<typeof vi.fn>; rpc: ReturnType<typeof vi.fn> } {
  const getUser = vi.fn(async () =>
    opts.getUser ?? { data: { user: { id: USER_ID } }, error: null },
  );
  const rpc = vi.fn(async () => opts.canEdit ?? { data: true, error: null });
  const client = {
    auth: { getUser },
    rpc,
  } as unknown as SupabaseClient;
  return { client, getUser, rpc };
}

function makeAuthenticator(client: SupabaseClient) {
  return makeOnAuthenticate({
    authorizePage: makeAuthorizePage({ client }),
    getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
  });
}

describe("isValidPageId", () => {
  it("accepts a strict uuid and rejects anything else", () => {
    expect(isValidPageId(PAGE_ID)).toBe(true);
    expect(isValidPageId("not-a-uuid")).toBe(false);
    expect(isValidPageId("")).toBe(false);
    // Path-traversal / injection shaped room names must not pass.
    expect(isValidPageId("../../etc/passwd")).toBe(false);
    expect(isValidPageId(`${PAGE_ID}; drop table pages`)).toBe(false);
  });
});

describe("versioned collaboration rooms", () => {
  it("rejects pre-v6 and future wire formats before authentication", async () => {
    const { client, getUser } = makeClient({});
    const authenticate = makeAuthenticator(client);

    await expect(authenticate({
      token: "good-token",
      documentName: `${PAGE_ID}:${String(AUTHORITY_EPOCH)}`,
    })).rejects.toThrow("Unauthorized");
    await expect(authenticate({
      token: "good-token",
      documentName: `${PAGE_ID}:${String(AUTHORITY_EPOCH)}:v999`,
    })).rejects.toThrow("Unauthorized");
    expect(getUser).not.toHaveBeenCalled();
  });
});

describe("makeOnAuthenticate — the gate (fails closed)", () => {
  it("valid token + authorized ⇒ returns context { userId }", async () => {
    const { client, getUser, rpc } = makeClient({});
    const onAuthenticate = makeAuthenticator(client);

    const ctx = await onAuthenticate({ token: "good-token", documentName: ROOM_NAME });

    expect(ctx).toEqual({
      userId: USER_ID,
      accessToken: "good-token",
      authorizedAt: expect.any(Number),
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    });
    expect(getUser).toHaveBeenCalledWith("good-token");
    expect(rpc).toHaveBeenCalledWith("user_can_edit_page", {
      p_page_id: PAGE_ID,
      p_user_id: USER_ID,
    });
  });

  it("absent token ⇒ reject (no getUser/rpc call)", async () => {
    const { client, getUser, rpc } = makeClient({});
    const onAuthenticate = makeAuthenticator(client);

    await expect(onAuthenticate({ token: "", documentName: ROOM_NAME })).rejects.toThrow();
    expect(getUser).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("invalid token (getUser error) ⇒ reject, no authz call", async () => {
    const { client, rpc } = makeClient({
      getUser: { data: null, error: { message: "invalid JWT" } },
    });
    const onAuthenticate = makeAuthenticator(client);

    await expect(
      onAuthenticate({ token: "bad-token", documentName: ROOM_NAME }),
    ).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("valid token but user_can_edit_page=false ⇒ reject", async () => {
    const { client } = makeClient({ canEdit: { data: false, error: null } });
    const onAuthenticate = makeAuthenticator(client);

    await expect(
      onAuthenticate({ token: "good-token", documentName: ROOM_NAME }),
    ).rejects.toThrow();
  });

  it("authz RPC error ⇒ reject", async () => {
    const { client } = makeClient({
      canEdit: { data: null, error: { message: "boom" } },
    });
    const onAuthenticate = makeAuthenticator(client);

    await expect(
      onAuthenticate({ token: "good-token", documentName: ROOM_NAME }),
    ).rejects.toThrow();
  });

  it("non-uuid documentName ⇒ reject BEFORE any DB/network call", async () => {
    const { client, getUser, rpc } = makeClient({});
    const onAuthenticate = makeAuthenticator(client);

    await expect(
      onAuthenticate({ token: "good-token", documentName: "../secret-room" }),
    ).rejects.toThrow();
    // The gate must validate the room id first — no token validation, no authz.
    expect(getUser).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("does not leak internal error detail to the client", async () => {
    const { client } = makeClient({
      getUser: { data: null, error: { message: "SECRET internal detail" } },
    });
    const onAuthenticate = makeAuthenticator(client);

    await expect(
      onAuthenticate({ token: "bad-token", documentName: ROOM_NAME }),
    ).rejects.toThrow("Unauthorized");
  });

  it("rejects a stale generation before the client can join or sync the room", async () => {
    const { client } = makeClient({});
    const onAuthenticate = makeOnAuthenticate({
      authorizePage: makeAuthorizePage({ client }),
      getActiveAuthorityEpoch: async () => 2,
    });

    await expect(
      onAuthenticate({ token: "good-token", documentName: ROOM_NAME }),
    ).rejects.toThrow("Unauthorized");
  });
});

describe("makeBeforeHandleMessage — active-session authorization", () => {
  it("rechecks after the TTL and rejects a collaborator whose access was removed", async () => {
    const { client, rpc } = makeClient({ canEdit: { data: false, error: null } });
    const beforeHandleMessage = makeBeforeHandleMessage({
      client,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      reauthorizeMs: 5_000,
      now: () => 10_000,
    });
    const context: CollabContext = {
      userId: USER_ID,
      accessToken: "validated-token",
      authorizedAt: 0,
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    };

    await expect(beforeHandleMessage({ documentName: ROOM_NAME, context })).rejects.toThrow(
      "Unauthorized",
    );
    expect(rpc).toHaveBeenCalledWith("user_can_edit_page", {
      p_page_id: PAGE_ID,
      p_user_id: USER_ID,
    });
  });

  it("uses the short successful-check cache before querying Supabase again", async () => {
    const { client, getUser, rpc } = makeClient({});
    const beforeHandleMessage = makeBeforeHandleMessage({
      client,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      reauthorizeMs: 5_000,
      now: () => 10_000,
    });
    const context: CollabContext = {
      userId: USER_ID,
      accessToken: "validated-token",
      authorizedAt: 9_000,
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    };

    await beforeHandleMessage({ documentName: ROOM_NAME, context });
    expect(getUser).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("closes a connection that exceeds the inbound-message quota", async () => {
    const { client } = makeClient({});
    const close = vi.fn();
    const beforeHandleMessage = makeBeforeHandleMessage({
      client,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      reauthorizeMs: 5_000,
      now: () => 1_000,
      rateLimiter: createFixedWindowRateLimiter({ max: 1 }),
    });
    const context: CollabContext = {
      userId: USER_ID,
      accessToken: "validated-token",
      authorizedAt: 1_000,
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    };

    await beforeHandleMessage({ documentName: ROOM_NAME, context, connection: { close } });
    await expect(beforeHandleMessage({
      documentName: ROOM_NAME,
      context,
      connection: { close },
    })).rejects.toThrow("Unauthorized");
    expect(close).toHaveBeenCalledWith({ code: 4429, reason: "Rate limit exceeded" });
  });
});

describe("collaboration rate limiting", () => {
  it("resets a bounded fixed window", () => {
    let now = 1_000;
    const limiter = createFixedWindowRateLimiter({ max: 2, windowMs: 100, now: () => now });
    expect(limiter.consume("editor").allowed).toBe(true);
    expect(limiter.consume("editor").allowed).toBe(true);
    expect(limiter.consume("editor").allowed).toBe(false);
    now += 100;
    expect(limiter.consume("editor").allowed).toBe(true);
  });

  it("limits authenticated room joins per user and page", async () => {
    const authorize = vi.fn(async () => ({
      userId: USER_ID,
      accessToken: "token",
      authorizedAt: 0,
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    }));
    const limited = makeRateLimitedAuthorize(
      authorize,
      createFixedWindowRateLimiter({ max: 1 }),
    );

    await expect(limited({ token: "token", documentName: ROOM_NAME })).resolves.toBeDefined();
    await expect(limited({ token: "token", documentName: ROOM_NAME }))
      .rejects.toThrow("Unauthorized");
  });
});

describe("makeBeforeHandleAwareness — authenticated presence", () => {
  it("overwrites spoofed awareness identity with the authenticated context", async () => {
    const states = new Map<number, Record<string, unknown>>([
      [7, { user: { id: "victim", name: "Owner", color: "#000000" }, cursor: 3 }],
    ]);
    await makeBeforeHandleAwareness()({
      context: {
        userId: USER_ID,
        accessToken: "token",
        authorizedAt: 0,
        pageId: PAGE_ID,
        authorityEpoch: AUTHORITY_EPOCH,
        presence: PRESENCE,
      },
      states,
    });

    expect(states.get(7)).toEqual({ user: PRESENCE, cursor: 3 });
  });

  it("binds one awareness client id and strips a later foreign id WITHOUT closing", async () => {
    const context: CollabContext = {
      userId: USER_ID,
      accessToken: "token",
      authorizedAt: 0,
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    };
    const handle = makeBeforeHandleAwareness();
    await handle({ context, states: new Map([[7, { cursor: 1 }]]) });
    expect(context.awarenessClientId).toBe(7);

    // A later update carrying a DIFFERENT id is sanitized (the id is dropped), not
    // rejected. Rejecting here is exactly what closed the socket and drove the
    // connect → close → reconnect storm; the bound identity must survive.
    const states = new Map<number, Record<string, unknown>>([[8, { cursor: 2 }]]);
    await expect(handle({ context, states })).resolves.toBeUndefined();
    expect(states.has(8)).toBe(false);
    expect(context.awarenessClientId).toBe(7);
  });

  it("strips a peer's live id from a self+peer rebroadcast WITHOUT closing (storm regression)", async () => {
    // The exact two-tabs-same-account failure: a HocuspocusProvider re-broadcasts
    // its own state (9) PLUS a cached peer it has seen (7, owned by another live
    // connection) as ONE multi-state update — most often right after a reconnect.
    // The old hook threw here, Hocuspocus closed the socket, and because the Y.Doc
    // keeps its clientID the next connect rebroadcast the same pair → endless storm.
    const handle = makeBeforeHandleAwareness();
    const context: CollabContext = {
      userId: USER_ID,
      accessToken: "token",
      authorizedAt: 0,
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    };
    const self = {} as Connection<CollabContext>;
    const peer = {} as Connection<CollabContext>;
    const clients = new Map<Connection<CollabContext>, Set<number>>([
      [peer, new Set([7])],
      [self, new Set([9])],
    ]);
    const document = {
      getClients: (connection: Connection<CollabContext>) => clients.get(connection) ?? new Set(),
      getConnections: () => [peer, self],
    } as unknown as Document;

    const states = new Map<number, Record<string, unknown>>([
      [9, { cursor: 1 }],
      [7, { user: { id: "victim" }, cursor: 99 }],
    ]);
    await expect(
      handle({ context, document, connection: self, states }),
    ).resolves.toBeUndefined();
    expect(states.has(7)).toBe(false); // peer's presence cannot be overwritten
    expect(states.get(9)).toEqual({ user: PRESENCE, cursor: 1 }); // self kept, re-stamped
    expect(context.awarenessClientId).toBe(9);
  });

  it("strips a foreign id an unbound connection does not own, WITHOUT closing", async () => {
    const handle = makeBeforeHandleAwareness();
    const context: CollabContext = {
      userId: USER_ID,
      accessToken: "token",
      authorizedAt: 0,
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    };
    const owner = {} as Connection<CollabContext>;
    const attacker = {} as Connection<CollabContext>;
    const clients = new Map<Connection<CollabContext>, Set<number>>([
      [owner, new Set([7])],
      [attacker, new Set()],
    ]);
    const document = {
      getClients: (connection: Connection<CollabContext>) => clients.get(connection) ?? new Set(),
      getConnections: () => [owner, attacker],
    } as unknown as Document;

    const states = new Map<number, Record<string, unknown>>([[7, { cursor: 3 }]]);
    await expect(
      handle({ context, document, connection: attacker, states }),
    ).resolves.toBeUndefined();
    expect(states.has(7)).toBe(false); // attacker cannot write the owner's id
    expect(context.awarenessClientId).toBeUndefined(); // nothing legitimate to bind
  });

  it("drops an ambiguous multi-id first frame instead of relaying forged identities", async () => {
    // Anti-spoof: an authenticated client's FIRST awareness frame (before Yjs has
    // associated any client id with the socket) carrying several fabricated ids with
    // forged `user` fields must NOT be relayed — we cannot tell which id is this
    // connection's, so none may pass through unstamped, and none may be bound.
    const handle = makeBeforeHandleAwareness();
    const context: CollabContext = {
      userId: USER_ID,
      accessToken: "token",
      authorizedAt: 0,
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    };
    const attacker = {} as Connection<CollabContext>;
    const document = {
      getClients: () => new Set<number>(), // socket not yet associated with any id
      getConnections: () => [attacker],
    } as unknown as Document;

    const states = new Map<number, Record<string, unknown>>([
      [900001, { user: { id: "owner", name: "Rodrigo (Owner)", color: "#000000" }, cursor: 5 }],
      [900002, { user: { id: "spoof2", name: "Admin" } }],
    ]);
    await expect(
      handle({ context, document, connection: attacker, states }),
    ).resolves.toBeUndefined();
    expect(states.size).toBe(0); // both forged identities dropped, nothing relayed
    expect(context.awarenessClientId).toBeUndefined(); // no binding to a foreign id
  });
});

describe("createCollabServer websocket limits", () => {
  it("sets a bounded websocket payload instead of inheriting the 100 MB default", () => {
    const { client } = makeClient({});
    const server = createCollabServer({
      port: 0,
      debounceMs: 0,
      client,
      load: async () => new Uint8Array(),
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      persist: async () => undefined,
      allowedOrigins: new Set(),
    });

    expect(server.configuration.websocketOptions?.maxPayload)
      .toBe(DEFAULT_MAX_WEBSOCKET_PAYLOAD_BYTES);
  });
});

describe("makeOnLoadDocument", () => {
  it("applies the hydrated bytes onto the room document", async () => {
    // Encode a source doc, then hydrate a fresh document from its bytes.
    const source = new Y.Doc();
    source.getMap("page").set("title", "Hydrated Home");
    source.getMap("__collab_authority").set("epoch", AUTHORITY_EPOCH);
    const bytes = Y.encodeStateAsUpdate(source);

    const load = vi.fn(async () => bytes);
    const onLoadDocument = makeOnLoadDocument({ load });

    const document = new Y.Doc();
    const result = await onLoadDocument({ documentName: ROOM_NAME, document });

    expect(load).toHaveBeenCalledWith(PAGE_ID, expect.any(AbortSignal));
    expect(result).toBe(document);
    expect(document.getMap("page").get("title")).toBe("Hydrated Home");
  });

  it("rejects bytes from a different authority generation before applying them", async () => {
    const stale = new Y.Doc();
    stale.getMap("__collab_authority").set("epoch", 1);
    stale.getMap("page").set("title", "stale");
    const document = new Y.Doc();
    const onLoadDocument = makeOnLoadDocument({
      load: async () => Y.encodeStateAsUpdate(stale),
    });

    await expect(
      onLoadDocument({ documentName: formatCollabRoomName(PAGE_ID, 2), document }),
    ).rejects.toThrow("Unauthorized");
    expect(document.getMap("page").get("title")).toBeUndefined();
  });
});

describe("makeOnStoreDocument", () => {
  // The real Hocuspocus `Document` (a Y.Doc subclass) carries `broadcastStateless`;
  // attach a spy so the sync-health broadcast can be asserted.
  function docWithBroadcast(): { doc: Y.Doc; broadcasts: string[] } {
    const doc = new Y.Doc();
    const broadcasts: string[] = [];
    (doc as unknown as { broadcastStateless: (p: string) => void }).broadcastStateless = (p) => {
      broadcasts.push(p);
    };
    return { doc, broadcasts };
  }

  it("persists the encoded document state for the page", async () => {
    const persist = vi.fn<PersistDocumentFn>(async () => {});
    const onStoreDocument = makeOnStoreDocument({ persist });

    const document = new Y.Doc();
    document.getMap("page").set("title", "Stored Home");

    await onStoreDocument({ documentName: ROOM_NAME, document });

    expect(persist).toHaveBeenCalledTimes(1);
    const [pageId, update] = persist.mock.calls[0]!;
    expect(pageId).toBe(PAGE_ID);
    expect(update).toBeInstanceOf(Uint8Array);

    // The persisted bytes must round-trip back to the same state.
    const roundTrip = new Y.Doc();
    Y.applyUpdate(roundTrip, update);
    expect(roundTrip.getMap("page").get("title")).toBe("Stored Home");
  });

  it("repairs client-written authority metadata before persistence", async () => {
    const persist = vi.fn<PersistDocumentFn>(async () => {});
    const document = new Y.Doc();
    document.getMap("__collab_authority").set("epoch", 999);
    document.getMap("__collab_authority").set("schema_version", 999);

    await makeOnStoreDocument({ persist })({
      documentName: ROOM_NAME,
      document,
    });

    const [, update, epoch] = persist.mock.calls[0]!;
    const durable = new Y.Doc();
    Y.applyUpdate(durable, update);
    expect(epoch).toBe(AUTHORITY_EPOCH);
    expect(durable.getMap("__collab_authority").get("epoch")).toBe(AUTHORITY_EPOCH);
    expect(durable.getMap("__collab_authority").get("schema_version")).toBe(6);
  });

  it("persists the same immutable snapshot when the live doc changes mid-store", async () => {
    const document = new Y.Doc();
    document.getMap("page").set("title", "first");
    let persisted: Uint8Array | undefined;
    const persist = vi.fn<PersistDocumentFn>(async (_pageId, update) => {
      persisted = update.slice();
      document.getMap("page").set("title", "second");
    });

    await makeOnStoreDocument({ persist })({ documentName: ROOM_NAME, document });

    const durable = new Y.Doc();
    Y.applyUpdate(durable, persisted!);
    expect(durable.getMap("page").get("title")).toBe("first");
    expect(document.getMap("page").get("title")).toBe("second");
  });

  // PHASE 1: the continuous Y.Doc → pages_v2 projection is GONE. The store hook
  // takes no `project` dependency and never touches the normalized draft rows;
  // the draft changes only on an explicit Save (/api/flush). A successful persist
  // ALONE broadcasts sync-health ok:true so the "Synced" indicator + publish
  // barrier keep working.
  it("broadcasts a healthy sync-health signal from a successful persist alone (no projection)", async () => {
    const persist = vi.fn<PersistDocumentFn>(async () => {});
    const onStoreDocument = makeOnStoreDocument({ persist });

    const { doc, broadcasts } = docWithBroadcast();
    await onStoreDocument({ documentName: ROOM_NAME, document: doc });

    expect(persist).toHaveBeenCalledTimes(1);
    // Exactly ONE broadcast — the healthy persist signal. No projection health.
    expect(broadcasts).toHaveLength(1);
    expect(JSON.parse(broadcasts[0]!)).toEqual({
      type: "sync-health",
      ok: true,
      durableStateVector: expect.any(String),
    });
  });

  it("warns clients when the persist itself fails", async () => {
    const persist = vi.fn<PersistDocumentFn>(async () => {
      throw new Error("persist boom");
    });
    const retrySleep = vi.fn(async () => {});
    const onStoreDocument = makeOnStoreDocument({
      persist,
      retryDelaysMs: [10, 20],
      sleep: retrySleep,
    });

    const { doc, broadcasts } = docWithBroadcast();
    await expect(
      onStoreDocument({ documentName: ROOM_NAME, document: doc }),
    ).rejects.toThrow("persist boom");
    expect(persist).toHaveBeenCalledTimes(3);
    expect(retrySleep.mock.calls).toEqual([[10], [20]]);
    expect(JSON.parse(broadcasts[0]!)).toEqual({
      type: "sync-health",
      ok: false,
      reason: "persist-failed",
    });
  });

  it("times out a hung persist, retains failure semantics, and releases the page queue", async () => {
    const serialize = createPageOperationSerializer();
    const persist = vi.fn<PersistDocumentFn>(() => new Promise(() => undefined));
    const onStoreDocument = makeOnStoreDocument({
      persist,
      serialize,
      retryDelaysMs: [],
      operationTimeoutMs: 5,
    });
    const { doc, broadcasts } = docWithBroadcast();

    await expect(onStoreDocument({ documentName: ROOM_NAME, document: doc }))
      .rejects.toThrow("document persistence timeout");
    await expect(serialize(PAGE_ID, async () => "released")).resolves.toBe("released");
    expect(persist.mock.calls[0]?.[3]).toBeInstanceOf(AbortSignal);
    expect(persist.mock.calls[0]?.[3]?.aborted).toBe(true);
    expect(JSON.parse(broadcasts[0]!)).toMatchObject({
      type: "sync-health",
      ok: false,
      reason: "persist-failed",
    });
  });
});

describe("protected Y.Doc authority metadata", () => {
  it("repairs the document and closes the client that changed it", async () => {
    const document = new Y.Doc();
    document.getMap("__collab_authority").set("epoch", AUTHORITY_EPOCH);
    document.getMap("__collab_authority").set("schema_version", 6);
    document.getMap("__collab_authority").set("epoch", 999);
    const close = vi.fn();

    await makeOnChangeValidateAuthority()({
      documentName: ROOM_NAME,
      document,
      connection: { close },
    });

    expect(document.getMap("__collab_authority").get("epoch")).toBe(AUTHORITY_EPOCH);
    expect(close).toHaveBeenCalledWith({ code: 4400, reason: "Invalid collaboration metadata" });
  });
});

describe("draft-dirty (Phase 1: Save gates the draft)", () => {
  function docWithBroadcast(): { doc: Y.Doc; broadcasts: string[] } {
    const doc = new Y.Doc();
    doc.getMap("__collab_authority").set("epoch", AUTHORITY_EPOCH);
    doc.getMap("__collab_authority").set("schema_version", 6);
    const broadcasts: string[] = [];
    (doc as unknown as { broadcastStateless: (p: string) => void }).broadcastStateless = (p) => {
      broadcasts.push(p);
    };
    return { doc, broadcasts };
  }

  it("registry treats an unseen page as dirty (conservative restart-recompute)", () => {
    const registry = createDraftDirtyRegistry();
    expect(registry.isDirty(PAGE_ID)).toBe(true);
    // markClean makes it explicitly clean; markDirty flips it back.
    expect(registry.markClean(PAGE_ID)).toBe(true);
    expect(registry.isDirty(PAGE_ID)).toBe(false);
    expect(registry.markClean(PAGE_ID)).toBe(false); // idempotent, no transition
    expect(registry.markDirty(PAGE_ID)).toBe(true);
    expect(registry.isDirty(PAGE_ID)).toBe(true);
    expect(registry.markDirty(PAGE_ID)).toBe(false); // idempotent, no transition
  });

  it("onChange marks the page dirty and broadcasts draft-dirty:true once on the clean→dirty edge", async () => {
    const registry = createDraftDirtyRegistry();
    registry.markClean(PAGE_ID); // start from a saved baseline
    const onChange = makeOnChangeValidateAuthority({
      onDirty: (pageId, document) => {
        if (registry.markDirty(pageId)) {
          (document as unknown as { broadcastStateless: (p: string) => void })
            .broadcastStateless(JSON.stringify({ type: DRAFT_DIRTY_MESSAGE_TYPE, dirty: true }));
        }
      },
    });

    const { doc, broadcasts } = docWithBroadcast();
    await onChange({ documentName: ROOM_NAME, document: doc });
    await onChange({ documentName: ROOM_NAME, document: doc }); // second edit: already dirty

    expect(registry.isDirty(PAGE_ID)).toBe(true);
    // Deduped: only the clean→dirty transition broadcasts.
    expect(broadcasts).toHaveLength(1);
    expect(JSON.parse(broadcasts[0]!)).toEqual({ type: DRAFT_DIRTY_MESSAGE_TYPE, dirty: true });
  });

  it("a successful flush clears the flag and broadcasts draft-dirty:false (onFlushed)", async () => {
    const registry = createDraftDirtyRegistry();
    registry.markDirty(PAGE_ID);
    const doc = new Y.Doc();
    doc.getMap("__collab_authority").set("epoch", AUTHORITY_EPOCH);
    const broadcasts: string[] = [];
    (doc as unknown as { broadcastStateless: (p: string) => void }).broadcastStateless = (p) => {
      broadcasts.push(p);
    };
    const flush = makeFlushHandler({
      authorizePage: async () => ({
        userId: USER_ID, accessToken: "good", authorizedAt: Date.now(), pageId: PAGE_ID,
        presence: PRESENCE,
      }),
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      getDoc: async () => doc,
      persist: async () => {},
      project: async (): Promise<ProjectionResult> => ({ status: "written", version: 9 }),
      onFlushed: (pageId, document) => {
        registry.markClean(pageId);
        (document as unknown as { broadcastStateless: (p: string) => void })
          .broadcastStateless(JSON.stringify({ type: DRAFT_DIRTY_MESSAGE_TYPE, dirty: false }));
      },
    });

    const result = await flush({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, token: "good" });

    expect(result).toEqual({ ok: true, version: 9 });
    expect(registry.isDirty(PAGE_ID)).toBe(false);
    // Broadcasts a healthy sync-health AND the draft-dirty:false clear.
    const draftDirtyMsg = broadcasts.map((b) => JSON.parse(b) as { type: string; dirty?: boolean })
      .find((m) => m.type === DRAFT_DIRTY_MESSAGE_TYPE);
    expect(draftDirtyMsg).toEqual({ type: DRAFT_DIRTY_MESSAGE_TYPE, dirty: false });
  });

  it("keeps the draft dirty when an edit lands DURING the flush (state vector advanced)", async () => {
    const registry = createDraftDirtyRegistry();
    registry.markDirty(PAGE_ID);
    const doc = new Y.Doc();
    doc.getMap("__collab_authority").set("epoch", AUTHORITY_EPOCH);
    const broadcasts: string[] = [];
    (doc as unknown as { broadcastStateless: (p: string) => void }).broadcastStateless = (p) => {
      broadcasts.push(p);
    };
    const flush = makeFlushHandler({
      authorizePage: async () => ({
        userId: USER_ID, accessToken: "good", authorizedAt: Date.now(), pageId: PAGE_ID,
        presence: PRESENCE,
      }),
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      getDoc: async () => doc,
      persist: async () => {},
      project: async (): Promise<ProjectionResult> => {
        // An edit lands on the live doc mid-flush, AFTER the publish snapshot was
        // captured — so it is NOT in the pages_v2 projection this flush writes.
        doc.getMap("content").set("edited", "during-flush");
        return { status: "written", version: 9 };
      },
      // Mirror the production onFlushed wiring: dirty stays set + broadcast true.
      onFlushed: (pageId, document, advancedDuringFlush) => {
        if (advancedDuringFlush) {
          (document as unknown as { broadcastStateless: (p: string) => void })
            .broadcastStateless(JSON.stringify({ type: DRAFT_DIRTY_MESSAGE_TYPE, dirty: true }));
          return;
        }
        registry.markClean(pageId);
        (document as unknown as { broadcastStateless: (p: string) => void })
          .broadcastStateless(JSON.stringify({ type: DRAFT_DIRTY_MESSAGE_TYPE, dirty: false }));
      },
    });

    const result = await flush({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, token: "good" });

    expect(result).toEqual({ ok: true, version: 9 });
    // The mid-flush edit never reached pages_v2, so the draft stays dirty and the
    // clients are told draft-dirty:true (not a false "saved").
    expect(registry.isDirty(PAGE_ID)).toBe(true);
    const draftDirtyMsg = broadcasts.map((b) => JSON.parse(b) as { type: string; dirty?: boolean })
      .find((m) => m.type === DRAFT_DIRTY_MESSAGE_TYPE);
    expect(draftDirtyMsg).toEqual({ type: DRAFT_DIRTY_MESSAGE_TYPE, dirty: true });
  });

  it("a NON-written flush does not clear the dirty flag (onFlushed not called)", async () => {
    const registry = createDraftDirtyRegistry();
    registry.markDirty(PAGE_ID);
    const doc = new Y.Doc();
    doc.getMap("__collab_authority").set("epoch", AUTHORITY_EPOCH);
    const onFlushed = vi.fn();
    const flush = makeFlushHandler({
      authorizePage: async () => ({
        userId: USER_ID, accessToken: "good", authorizedAt: Date.now(), pageId: PAGE_ID,
        presence: PRESENCE,
      }),
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      getDoc: async () => doc,
      persist: async () => {},
      project: async (): Promise<ProjectionResult> => ({ status: "aborted", reason: "empty-sections" }),
      onFlushed,
    });

    const result = await flush({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, token: "good" });

    expect(result.ok).toBe(false);
    expect(onFlushed).not.toHaveBeenCalled();
    expect(registry.isDirty(PAGE_ID)).toBe(true);
  });
});

describe("persistence failure lifecycle", () => {
  it("recovers and unloads the last disconnected document without a reconnect", async () => {
    const source = new Y.Doc();
    source.getMap("meta").set("id", PAGE_ID);
    let failPersistence = true;
    let persistAttempts = 0;
    const { client } = makeClient({});
    const server = createCollabServer({
      port: 0,
      debounceMs: 0,
      client,
      load: async () => Y.encodeStateAsUpdate(source),
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      persist: async () => {
        persistAttempts += 1;
        if (failPersistence) throw new Error("database unavailable");
      },
      persistRetryDelaysMs: [0, 0],
      persistRecoveryDelaysMs: [20],
      allowedOrigins: new Set(),
    });
    const context: CollabContext = {
      userId: USER_ID,
      accessToken: "token",
      authorizedAt: Date.now(),
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    };

    const connection = await server.hocuspocus.openDirectConnection(ROOM_NAME, context);
    await connection.transact((document) => {
      document.getMap("meta").set("title", "Unpersisted edit");
    });
    await connection.disconnect({ unloadImmediately: false });
    await new Promise((resolve) => { setTimeout(resolve, 20); });

    expect(server.hocuspocus.documents.has(ROOM_NAME)).toBe(true);
    // The hook performs its bounded three attempts; Hocuspocus may invoke the
    // failed store hook again while retaining the document for recovery.
    expect(persistAttempts).toBeGreaterThanOrEqual(3);
    expect(server.hocuspocus.documents.get(ROOM_NAME)?.getMap("meta").get("title"))
      .toBe("Unpersisted edit");

    failPersistence = false;
    await vi.waitFor(() => {
      expect(server.hocuspocus.documents.has(ROOM_NAME)).toBe(false);
    }, { timeout: 1_000 });
    expect(persistAttempts).toBeGreaterThanOrEqual(4);
    await server.destroy();
  });

  it("does not unload a recovered document from under a reconnected client", async () => {
    const source = new Y.Doc();
    source.getMap("meta").set("id", PAGE_ID);
    let failPersistence = true;
    let persisted = false;
    const { client } = makeClient({});
    const server = createCollabServer({
      port: 0,
      debounceMs: 0,
      client,
      load: async () => Y.encodeStateAsUpdate(source),
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      persist: async () => {
        if (failPersistence) throw new Error("database unavailable");
        persisted = true;
      },
      persistRetryDelaysMs: [0, 0],
      persistRecoveryDelaysMs: [40],
      allowedOrigins: new Set(),
    });
    const context: CollabContext = {
      userId: USER_ID,
      accessToken: "token",
      authorizedAt: Date.now(),
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    };

    const first = await server.hocuspocus.openDirectConnection(ROOM_NAME, context);
    await first.transact((document) => {
      document.getMap("meta").set("title", "Retained edit");
    });
    await first.disconnect({ unloadImmediately: false });
    await vi.waitFor(() => {
      expect(server.hocuspocus.documents.has(ROOM_NAME)).toBe(true);
    });

    const reconnected = await server.hocuspocus.openDirectConnection(ROOM_NAME, context);
    failPersistence = false;
    await vi.waitFor(() => { expect(persisted).toBe(true); }, { timeout: 1_000 });

    expect(server.hocuspocus.documents.has(ROOM_NAME)).toBe(true);
    expect(server.hocuspocus.documents.get(ROOM_NAME)?.getConnectionsCount()).toBe(1);
    expect(server.hocuspocus.documents.get(ROOM_NAME)?.getMap("meta").get("title"))
      .toBe("Retained edit");

    await reconnected.disconnect({ unloadImmediately: false });
    await vi.waitFor(() => {
      expect(server.hocuspocus.documents.has(ROOM_NAME)).toBe(false);
    }, { timeout: 1_000 });
    await server.destroy();
  });
});

describe("idle active-session authorization", () => {
  it("closes a revoked idle socket and stops checking it after disconnect", async () => {
    vi.useFakeTimers();
    const reauthorize = vi.fn(async () => { throw new Error("revoked"); });
    const lifecycle = makeActiveConnectionReauthorization(reauthorize, 1_000);
    const close = vi.fn();
    const context: CollabContext = {
      userId: USER_ID,
      accessToken: "token",
      authorizedAt: 0,
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    };

    lifecycle.connected({
      socketId: "socket-1",
      documentName: ROOM_NAME,
      context,
      connection: { close },
    });
    await vi.advanceTimersByTimeAsync(1_000);

    expect(reauthorize).toHaveBeenCalledWith({ documentName: ROOM_NAME, context });
    expect(close).toHaveBeenCalledWith({ code: 4403, reason: "Authorization revoked" });

    lifecycle.disconnected({ socketId: "socket-1" });
    const checks = reauthorize.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(reauthorize).toHaveBeenCalledTimes(checks);
    vi.useRealTimers();
  });

  it("requests fresh tokens and reauthorizes with the token-sync context", async () => {
    vi.useFakeTimers();
    const reauthorize = vi.fn().mockResolvedValue(undefined);
    const lifecycle = makeActiveConnectionReauthorization(reauthorize, 1_000, 1_000);
    const requestToken = vi.fn();
    const initial: CollabContext = {
      userId: USER_ID,
      accessToken: "old-token",
      authorizedAt: 0,
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    };
    lifecycle.connected({
      socketId: "socket-refresh",
      documentName: ROOM_NAME,
      context: initial,
      connection: { close: vi.fn(), requestToken },
    });

    expect(requestToken).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(requestToken).toHaveBeenCalledTimes(2);

    const refreshed = { ...initial, accessToken: "fresh-token", authorizedAt: 1_000 };
    const authorize = vi.fn().mockResolvedValue(refreshed);
    const onTokenSync = makeOnTokenSync(authorize, (socketId, context) => {
      lifecycle.updateContext({ socketId, context });
    });
    await expect(onTokenSync({
      socketId: "socket-refresh",
      documentName: ROOM_NAME,
      token: "fresh-token",
    })).resolves.toBe(refreshed);

    reauthorize.mockClear();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(reauthorize).toHaveBeenCalledWith({ documentName: ROOM_NAME, context: refreshed });
    lifecycle.disconnected({ socketId: "socket-refresh" });
    vi.useRealTimers();
  });
});

describe("extractBearerToken", () => {
  it("extracts the token from a well-formed Authorization header (case-insensitive)", () => {
    expect(extractBearerToken("Bearer abc.def.ghi")).toBe("abc.def.ghi");
    expect(extractBearerToken("bearer abc")).toBe("abc");
    expect(extractBearerToken("  Bearer   token-with-spaces-around  ")).toBe("token-with-spaces-around");
  });

  it("returns empty string for a missing or non-bearer header", () => {
    expect(extractBearerToken(undefined)).toBe("");
    expect(extractBearerToken("")).toBe("");
    expect(extractBearerToken("Token abc")).toBe("");
    expect(extractBearerToken("Bearer")).toBe("");
  });
});

describe("makeFlushHandler — the C4b publish barrier (server half)", () => {
  const okAuthorize: AuthorizePageFn = async () => ({
    userId: USER_ID, accessToken: "good-token", authorizedAt: Date.now(), pageId: PAGE_ID,
    presence: PRESENCE,
  });
  const denyAuthorize: AuthorizePageFn = async () => {
    throw new Error("Unauthorized");
  };

  function deps(overrides: {
    authorizePage?: AuthorizePageFn;
    getDoc?: GetDocumentFn;
    persist?: PersistDocumentFn;
    project?: FlushProjectFn;
  }) {
    const doc = new Y.Doc();
    doc.getMap("__collab_authority").set("epoch", AUTHORITY_EPOCH);
    return {
      doc,
      authorizePage: vi.fn<AuthorizePageFn>(overrides.authorizePage ?? okAuthorize),
      getActiveAuthorityEpoch: vi.fn(async () => AUTHORITY_EPOCH),
      getDoc: vi.fn<GetDocumentFn>(overrides.getDoc ?? (async () => doc)),
      persist: vi.fn<PersistDocumentFn>(overrides.persist ?? (async () => {})),
      project: vi.fn<FlushProjectFn>(
        overrides.project ?? (async (): Promise<ProjectionResult> => ({ status: "written", version: 7 })),
      ),
    };
  }

  it("rejects an unauthorized caller with a generic 401 and touches no document", async () => {
    const d = deps({ authorizePage: denyAuthorize });
    const flush = makeFlushHandler(d);

    const result = await flush({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, token: "bad" });

    expect(result).toEqual({ ok: false, httpStatus: 401, reason: "unauthorized" });
    // Fail-closed: never resolve/persist/project a document for a rejected caller.
    expect(d.getDoc).not.toHaveBeenCalled();
    expect(d.persist).not.toHaveBeenCalled();
    expect(d.project).not.toHaveBeenCalled();
  });

  it("rejects a generation that changes while the flush waits for the page queue", async () => {
    const d = deps({});
    d.getActiveAuthorityEpoch
      .mockResolvedValueOnce(AUTHORITY_EPOCH)
      .mockResolvedValueOnce(AUTHORITY_EPOCH + 1);
    const flush = makeFlushHandler(d);

    const result = await flush({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, token: "good" });

    expect(result).toEqual({ ok: false, httpStatus: 409, reason: "stale-generation" });
    expect(d.getDoc).not.toHaveBeenCalled();
    expect(d.persist).not.toHaveBeenCalled();
  });

  it("on written projection: persists the live binary THEN projects, returns ok+version", async () => {
    const order: string[] = [];
    const d = deps({
      persist: async () => { order.push("persist"); },
      project: async (): Promise<ProjectionResult> => { order.push("project"); return { status: "written", version: 42 }; },
    });
    const flush = makeFlushHandler(d);

    const result = await flush({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, token: "good" });

    expect(result).toEqual({ ok: true, version: 42 });
    expect(d.authorizePage).toHaveBeenCalledWith({ token: "good", pageId: PAGE_ID });
    // Order is load-bearing: durable binary first, then the derived projection.
    expect(order).toEqual(["persist", "project"]);
    const projected = d.project.mock.calls[0]![1];
    expect(projected).not.toBe(d.doc);
    expect(Y.encodeStateAsUpdate(projected)).toEqual(Y.encodeStateAsUpdate(d.doc));
  });

  it("aborts with 409 when the projection is an A-21 empty-sections abort", async () => {
    const d = deps({
      project: async (): Promise<ProjectionResult> => ({ status: "aborted", reason: "empty-sections" }),
    });
    const flush = makeFlushHandler(d);

    const result = await flush({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, token: "good" });

    expect(result).toEqual({ ok: false, httpStatus: 409, reason: "empty-sections" });
  });

  it("aborts with 502 when the projection save fails", async () => {
    const d = deps({
      project: async (): Promise<ProjectionResult> => ({ status: "error", reason: "save-failed", message: "boom" }),
    });
    const flush = makeFlushHandler(d);

    const result = await flush({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, token: "good" });

    expect(result).toEqual({ ok: false, httpStatus: 502, reason: "save-failed" });
  });

  it("aborts with 500 when no live document can be resolved", async () => {
    const d = deps({ getDoc: async () => null });
    const flush = makeFlushHandler(d);

    const result = await flush({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, token: "good" });

    expect(result).toEqual({ ok: false, httpStatus: 500, reason: "no-document" });
    expect(d.project).not.toHaveBeenCalled();
  });

  it("aborts with 500 when persisting/projecting throws unexpectedly", async () => {
    const d = deps({
      persist: async () => { throw new Error("db down"); },
    });
    const flush = makeFlushHandler(d);

    const result = await flush({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, token: "good" });

    expect(result).toEqual({ ok: false, httpStatus: 500, reason: "flush-failed" });
  });

  it("serializes a delayed store with publish so an older snapshot cannot overwrite NEW", async () => {
    const serialize = createPageOperationSerializer();
    const document = new Y.Doc();
    document.getMap("__collab_authority").set("epoch", AUTHORITY_EPOCH);
    document.getMap("page").set("title", "OLD");
    let persisted = new Uint8Array();
    let callCount = 0;
    let releaseFirst!: () => void;
    const firstBlocked = new Promise<void>((resolve) => { releaseFirst = resolve; });
    let firstStarted!: () => void;
    const firstStartedPromise = new Promise<void>((resolve) => { firstStarted = resolve; });
    const persist: PersistDocumentFn = async (_pageId, update) => {
      callCount += 1;
      if (callCount === 1) {
        firstStarted();
        await firstBlocked;
      }
      persisted = update.slice();
    };
    const project: FlushProjectFn = async () => ({ status: "written", version: 1 });
    const storePromise = makeOnStoreDocument({ persist, serialize })({
      documentName: ROOM_NAME,
      document,
    });
    await firstStartedPromise;

    document.getMap("page").set("title", "NEW");
    const flushPromise = makeFlushHandler({
      authorizePage: okAuthorize,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      getDoc: async () => document,
      persist,
      project,
      serialize,
    })({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, token: "good" });

    releaseFirst();
    await Promise.all([storePromise, flushPromise]);
    const durable = new Y.Doc();
    Y.applyUpdate(durable, persisted);
    expect(durable.getMap("page").get("title")).toBe("NEW");
  });
});

describe("makeRollbackHandler — Phase 2 discard-unsaved-changes", () => {
  const okAuthorize: AuthorizePageFn = async () => ({
    userId: USER_ID, accessToken: "good", authorizedAt: Date.now(), pageId: PAGE_ID,
    presence: PRESENCE,
  });

  it("authorizes, deactivates under the lock, and returns the new epoch + clears dirty", async () => {
    const registry = createDraftDirtyRegistry();
    registry.markDirty(PAGE_ID);
    const deactivate = vi.fn(async () => AUTHORITY_EPOCH + 1);
    const rollback = makeRollbackHandler({
      authorizePage: okAuthorize,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      deactivate,
      onRolledBack: (pageId) => { registry.markClean(pageId); },
    });

    const result = await rollback({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, token: "good" });

    expect(result).toEqual({ ok: true, authorityEpoch: AUTHORITY_EPOCH + 1 });
    expect(deactivate).toHaveBeenCalledOnce();
    expect(registry.isDirty(PAGE_ID)).toBe(false);
  });

  it("rejects an unauthorized caller (401) without deactivating", async () => {
    const deactivate = vi.fn(async () => AUTHORITY_EPOCH + 1);
    const rollback = makeRollbackHandler({
      authorizePage: async () => { throw new Error("denied"); },
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      deactivate,
    });

    const result = await rollback({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, token: "bad" });

    expect(result).toEqual({ ok: false, httpStatus: 401, reason: "unauthorized" });
    expect(deactivate).not.toHaveBeenCalled();
  });

  it("returns 409 on a stale generation without deactivating", async () => {
    const deactivate = vi.fn(async () => AUTHORITY_EPOCH + 1);
    const rollback = makeRollbackHandler({
      authorizePage: okAuthorize,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH + 5,
      deactivate,
    });

    const result = await rollback({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, token: "good" });

    expect(result).toEqual({ ok: false, httpStatus: 409, reason: "stale-generation" });
    expect(deactivate).not.toHaveBeenCalled();
  });

  it("maps an unexpected deactivate failure to 500 and leaves the dirty flag set", async () => {
    const registry = createDraftDirtyRegistry();
    registry.markDirty(PAGE_ID);
    const rollback = makeRollbackHandler({
      authorizePage: okAuthorize,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      deactivate: async () => { throw new Error("no active collaboration"); },
      onRolledBack: (pageId) => { registry.markClean(pageId); },
    });

    const result = await rollback({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, token: "good" });

    expect(result).toEqual({ ok: false, httpStatus: 500, reason: "rollback-failed" });
    expect(registry.isDirty(PAGE_ID)).toBe(true);
  });

  it("serializes the deactivate behind an in-flight per-page lock holder", async () => {
    const order: string[] = [];
    const serialize = createPageOperationSerializer();
    const deactivate = async () => {
      order.push("deactivate");
      return AUTHORITY_EPOCH + 1;
    };
    const rollback = makeRollbackHandler({
      authorizePage: okAuthorize,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      deactivate,
      serialize,
    });

    // Hold the page lock with a contender; the rollback's deactivate must wait.
    let releaseContender!: () => void;
    const held = new Promise<void>((resolve) => { releaseContender = resolve; });
    const contender = serialize(PAGE_ID, async () => { await held; order.push("contender"); });

    const rollbackPromise = rollback({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, token: "good" });
    // Let rollback pass authz and queue on the still-held lock.
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(order).toEqual([]); // deactivate has NOT run while the lock is held

    releaseContender();
    const result = await rollbackPromise;
    await contender;

    expect(result.ok).toBe(true);
    expect(order).toEqual(["contender", "deactivate"]);
  });
});

describe("makeRestoreHandler — Phase 3 restore-to-published-version", () => {
  const SNAPSHOT_ID = "33333333-3333-3333-3333-333333333333";
  const okAuthorize: AuthorizePageFn = async () => ({
    userId: USER_ID, accessToken: "good", authorizedAt: Date.now(), pageId: PAGE_ID,
    presence: PRESENCE,
  });
  /** Pre-restore force-flush deps: a healthy live doc that projects successfully. */
  const liveFlushDeps = () => ({
    getDoc: (async () => {
      const doc = new Y.Doc();
      doc.getMap("__collab_authority").set("epoch", AUTHORITY_EPOCH);
      return doc;
    }) as GetDocumentFn,
    persist: (async () => {}) as PersistDocumentFn,
    project: (async () => ({ status: "written", version: 0 })) as FlushProjectFn,
  });

  it("authorizes, restores under the lock, deactivates, and clears dirty", async () => {
    const registry = createDraftDirtyRegistry();
    registry.markDirty(PAGE_ID);
    const order: string[] = [];
    const restore = vi.fn(async () => { order.push("restore"); return { status: "restored" as const, version: 7 }; });
    const deactivate = vi.fn(async () => { order.push("deactivate"); return AUTHORITY_EPOCH + 1; });
    const handleRestore = makeRestoreHandler({
      ...liveFlushDeps(),
      authorizePage: okAuthorize,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      restore,
      deactivate,
      onRestored: (pageId) => { registry.markClean(pageId); },
    });

    const result = await handleRestore({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, snapshotId: SNAPSHOT_ID, token: "good" });

    expect(result).toEqual({ ok: true, authorityEpoch: AUTHORITY_EPOCH + 1 });
    expect(restore).toHaveBeenCalledWith(PAGE_ID, SNAPSHOT_ID, expect.anything());
    // Overwrite MUST precede the epoch bump so clients re-seed from restored rows.
    expect(order).toEqual(["restore", "deactivate"]);
    expect(registry.isDirty(PAGE_ID)).toBe(false);
  });

  it("rejects an unauthorized caller (401) without restoring", async () => {
    const restore = vi.fn(async () => ({ status: "restored" as const, version: 1 }));
    const deactivate = vi.fn(async () => AUTHORITY_EPOCH + 1);
    const handleRestore = makeRestoreHandler({
      ...liveFlushDeps(),
      authorizePage: async () => { throw new Error("denied"); },
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      restore,
      deactivate,
    });

    const result = await handleRestore({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, snapshotId: SNAPSHOT_ID, token: "bad" });

    expect(result).toEqual({ ok: false, httpStatus: 401, reason: "unauthorized" });
    expect(restore).not.toHaveBeenCalled();
    expect(deactivate).not.toHaveBeenCalled();
  });

  it("returns 409 on a stale generation without restoring", async () => {
    const restore = vi.fn(async () => ({ status: "restored" as const, version: 1 }));
    const deactivate = vi.fn(async () => AUTHORITY_EPOCH + 1);
    const handleRestore = makeRestoreHandler({
      ...liveFlushDeps(),
      authorizePage: okAuthorize,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH + 5,
      restore,
      deactivate,
    });

    const result = await handleRestore({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, snapshotId: SNAPSHOT_ID, token: "good" });

    expect(result).toEqual({ ok: false, httpStatus: 409, reason: "stale-generation" });
    expect(restore).not.toHaveBeenCalled();
    expect(deactivate).not.toHaveBeenCalled();
  });

  it("maps a missing snapshot to 404 and never deactivates", async () => {
    const deactivate = vi.fn(async () => AUTHORITY_EPOCH + 1);
    const handleRestore = makeRestoreHandler({
      ...liveFlushDeps(),
      authorizePage: okAuthorize,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      restore: async () => ({ status: "aborted", reason: "snapshot-not-found" }),
      deactivate,
    });

    const result = await handleRestore({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, snapshotId: SNAPSHOT_ID, token: "good" });

    expect(result).toEqual({ ok: false, httpStatus: 404, reason: "snapshot-not-found" });
    expect(deactivate).not.toHaveBeenCalled();
  });

  it("maps a wipe-guard abort to 409 and never deactivates", async () => {
    const deactivate = vi.fn(async () => AUTHORITY_EPOCH + 1);
    const handleRestore = makeRestoreHandler({
      ...liveFlushDeps(),
      authorizePage: okAuthorize,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      restore: async () => ({ status: "aborted", reason: "empty-sections" }),
      deactivate,
    });

    const result = await handleRestore({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, snapshotId: SNAPSHOT_ID, token: "good" });

    expect(result).toEqual({ ok: false, httpStatus: 409, reason: "empty-sections" });
    expect(deactivate).not.toHaveBeenCalled();
  });

  it("maps a save failure to 502 and never deactivates", async () => {
    const deactivate = vi.fn(async () => AUTHORITY_EPOCH + 1);
    const handleRestore = makeRestoreHandler({
      ...liveFlushDeps(),
      authorizePage: okAuthorize,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      restore: async () => ({ status: "error", reason: "save-failed", message: "boom" }),
      deactivate,
    });

    const result = await handleRestore({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, snapshotId: SNAPSHOT_ID, token: "good" });

    expect(result).toEqual({ ok: false, httpStatus: 502, reason: "save-failed" });
    expect(deactivate).not.toHaveBeenCalled();
  });

  it("serializes restore+deactivate behind an in-flight per-page lock holder", async () => {
    const order: string[] = [];
    const serialize = createPageOperationSerializer();
    const handleRestore = makeRestoreHandler({
      ...liveFlushDeps(),
      authorizePage: okAuthorize,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      restore: async () => { order.push("restore"); return { status: "restored" as const, version: 1 }; },
      deactivate: async () => { order.push("deactivate"); return AUTHORITY_EPOCH + 1; },
      serialize,
    });

    // Hold the page lock with a contender; the restore must wait.
    let releaseContender!: () => void;
    const held = new Promise<void>((resolve) => { releaseContender = resolve; });
    const contender = serialize(PAGE_ID, async () => { await held; order.push("contender"); });

    const restorePromise = handleRestore({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, snapshotId: SNAPSHOT_ID, token: "good" });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(order).toEqual([]); // nothing ran while the lock is held

    releaseContender();
    const result = await restorePromise;
    await contender;

    expect(result.ok).toBe(true);
    expect(order).toEqual(["contender", "restore", "deactivate"]);
  });

  it("force-flushes the live doc into pages_v2 BEFORE restoring (baseline reflects live edits)", async () => {
    const order: string[] = [];
    const project = vi.fn(async (): Promise<ProjectionResult> => {
      order.push("force-flush"); return { status: "written", version: 3 };
    });
    const restore = vi.fn(async () => { order.push("restore"); return { status: "restored" as const, version: 7 }; });
    const deactivate = vi.fn(async () => { order.push("deactivate"); return AUTHORITY_EPOCH + 1; });
    const handleRestore = makeRestoreHandler({
      ...liveFlushDeps(),
      authorizePage: okAuthorize,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      project,
      restore,
      deactivate,
    });

    const result = await handleRestore({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, snapshotId: SNAPSHOT_ID, token: "good" });

    expect(result).toEqual({ ok: true, authorityEpoch: AUTHORITY_EPOCH + 1 });
    // The live doc is force-flushed to pages_v2 BEFORE the restore reads its
    // baseline, so the reversibility auto-snapshot captures live-but-unsaved edits.
    expect(order).toEqual(["force-flush", "restore", "deactivate"]);
  });

  it("aborts the restore when the pre-restore force-flush fails (never snapshots a stale baseline)", async () => {
    const restore = vi.fn(async () => ({ status: "restored" as const, version: 1 }));
    const deactivate = vi.fn(async () => AUTHORITY_EPOCH + 1);
    const handleRestore = makeRestoreHandler({
      ...liveFlushDeps(),
      authorizePage: okAuthorize,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      project: async (): Promise<ProjectionResult> => ({ status: "aborted", reason: "empty-sections" }),
      restore,
      deactivate,
    });

    const result = await handleRestore({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, snapshotId: SNAPSHOT_ID, token: "good" });

    expect(result).toEqual({ ok: false, httpStatus: 409, reason: "empty-sections" });
    expect(restore).not.toHaveBeenCalled();
    expect(deactivate).not.toHaveBeenCalled();
  });

  it("retries a transiently failing deactivate after the restore write, then re-seeds", async () => {
    let attempts = 0;
    const deactivate = vi.fn(async () => {
      attempts += 1;
      if (attempts < 2) throw new Error("transient");
      return AUTHORITY_EPOCH + 1;
    });
    const handleRestore = makeRestoreHandler({
      ...liveFlushDeps(),
      authorizePage: okAuthorize,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      restore: async () => ({ status: "restored" as const, version: 7 }),
      deactivate,
      deactivateRetryDelaysMs: [0, 0],
      sleep: async () => {},
    });

    const result = await handleRestore({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, snapshotId: SNAPSHOT_ID, token: "good" });

    expect(result).toEqual({ ok: true, authorityEpoch: AUTHORITY_EPOCH + 1 });
    expect(deactivate).toHaveBeenCalledTimes(2);
  });

  it("returns a distinct reseed-failed (500) when deactivate keeps failing after the restore write", async () => {
    const deactivate = vi.fn(async () => { throw new Error("still down"); });
    const onRestored = vi.fn();
    const handleRestore = makeRestoreHandler({
      ...liveFlushDeps(),
      authorizePage: okAuthorize,
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      restore: async () => ({ status: "restored" as const, version: 7 }),
      deactivate,
      deactivateRetryDelaysMs: [0, 0],
      sleep: async () => {},
      onRestored,
    });

    const result = await handleRestore({ pageId: PAGE_ID, authorityEpoch: AUTHORITY_EPOCH, snapshotId: SNAPSHOT_ID, token: "good" });

    // pages_v2 was overwritten but the epoch never bumped — a DISTINCT outcome so
    // the caller knows the restored rows are live-but-unseeded, not a clean 500.
    expect(result).toEqual({ ok: false, httpStatus: 500, reason: "reseed-failed" });
    expect(deactivate).toHaveBeenCalledTimes(3); // 1 initial + 2 retries
    expect(onRestored).not.toHaveBeenCalled();
  });
});

describe("makeOnRequest — CORS on POST /api/flush", () => {
  const ALLOWED_ORIGIN = "http://localhost:8095";
  const DISALLOWED_ORIGIN = "http://evil.example";
  const okAuthorize: AuthorizePageFn = async () => ({
    userId: USER_ID, accessToken: "good-token", authorizedAt: Date.now(), pageId: PAGE_ID,
    presence: PRESENCE,
  });

  function makeRequest(overrides: {
    method?: string;
    origin?: string;
    authorization?: string;
    url?: string;
    realIp?: string;
    remoteAddress?: string;
  }): IncomingMessage {
    return {
      method: overrides.method ?? "POST",
      url: overrides.url
        ?? `${FLUSH_PATH}?pageId=${PAGE_ID}&authorityEpoch=${String(AUTHORITY_EPOCH)}`,
      headers: {
        ...(overrides.origin ? { origin: overrides.origin } : {}),
        ...(overrides.authorization ? { authorization: overrides.authorization } : {}),
        ...(overrides.realIp ? { "x-real-ip": overrides.realIp } : {}),
      },
      socket: { remoteAddress: overrides.remoteAddress ?? "127.0.0.1" },
    } as unknown as IncomingMessage;
  }

  function makeResponse(): {
    response: ServerResponse;
    headers: Record<string, string>;
    getStatus: () => number | undefined;
    end: ReturnType<typeof vi.fn>;
  } {
    const headers: Record<string, string> = {};
    let status: number | undefined;
    const writeHead = vi.fn((code: number, h?: Record<string, string>) => {
      status = code;
      Object.assign(headers, h ?? {});
    });
    const end = vi.fn();
    const response = { writeHead, end } as unknown as ServerResponse;
    return { response, headers, getStatus: () => status, end };
  }

  function makeInstance(doc: Y.Doc): Hocuspocus<CollabContext> {
    // resolveLiveDoc checks instance.documents.get(pageId) first — a live room
    // avoids the openDirectConnection fallback entirely for this test.
    doc.getMap("__collab_authority").set("epoch", AUTHORITY_EPOCH);
    return { documents: new Map([[ROOM_NAME, doc]]) } as unknown as Hocuspocus<CollabContext>;
  }

  const requestDeps = () => ({
    authorizePage: okAuthorize,
    getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
    load: async () => {
      const doc = new Y.Doc();
      doc.getMap("__collab_authority").set("epoch", AUTHORITY_EPOCH);
      return Y.encodeStateAsUpdate(doc);
    },
    // Phase 2: rollback re-seed primitive. Default mints the next epoch; individual
    // rollback tests override it to assert it is (or isn't) invoked.
    deactivate: async () => AUTHORITY_EPOCH + 1,
    // Phase 3: restore-from-snapshot. Default reports a successful restore;
    // restore-specific tests override it to assert the accept/reject matrix.
    restore: async () => ({ status: "restored" as const, version: 1 }),
  });

  it("reports database-aware readiness independently of websocket liveness", async () => {
    const readiness = vi.fn().mockResolvedValue(undefined);
    const onRequest = makeOnRequest({
      ...requestDeps(),
      readiness,
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      allowedOrigins: new Set(),
    });
    const { response, getStatus, end } = makeResponse();

    await expect(onRequest({
      request: makeRequest({ method: "GET", url: READINESS_PATH }),
      response,
      instance: makeInstance(new Y.Doc()),
    })).rejects.toBeUndefined();

    expect(readiness).toHaveBeenCalledOnce();
    expect(getStatus()).toBe(200);
    expect(end).toHaveBeenCalledWith(JSON.stringify({ ok: true }));
  });

  it("returns 503 when the readiness dependency is unavailable", async () => {
    const onRequest = makeOnRequest({
      ...requestDeps(),
      readiness: async () => { throw new Error("database unavailable"); },
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      allowedOrigins: new Set(),
    });
    const { response, getStatus, end } = makeResponse();

    await expect(onRequest({
      request: makeRequest({ method: "GET", url: READINESS_PATH }),
      response,
      instance: makeInstance(new Y.Doc()),
    })).rejects.toBeUndefined();

    expect(getStatus()).toBe(503);
    expect(end).toHaveBeenCalledWith(JSON.stringify({
      ok: false,
      reason: "database-unavailable",
    }));
  });

  it("bootstraps an authorized session with the persisted authority generation", async () => {
    const dependencies = requestDeps();
    const onRequest = makeOnRequest({
      ...dependencies,
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      allowedOrigins: new Set([ALLOWED_ORIGIN]),
    });
    const { response, getStatus, end } = makeResponse();

    await expect(onRequest({
      request: makeRequest({
        origin: ALLOWED_ORIGIN,
        authorization: "Bearer good",
        url: `/api/session?pageId=${PAGE_ID}`,
      }),
      response,
      instance: makeInstance(new Y.Doc()),
    })).rejects.toBeUndefined();

    expect(getStatus()).toBe(200);
    expect(end).toHaveBeenCalledWith(JSON.stringify({
      ok: true,
      authorityEpoch: AUTHORITY_EPOCH,
      schemaVersion: 6,
      // Phase 1: no getDraftDirty passed ⇒ conservative default (unknown = dirty).
      draftDirty: true,
    }));
  });

  it("rate-limits repeated session bootstrap before repeating authorization work", async () => {
    const authorizePage = vi.fn(okAuthorize);
    const limiter = createFixedWindowRateLimiter({ max: 1 });
    const onRequest = makeOnRequest({
      ...requestDeps(),
      authorizePage,
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      rateLimiters: { session: limiter, flush: createFixedWindowRateLimiter({ max: 1 }) },
      allowedOrigins: new Set([ALLOWED_ORIGIN]),
    });
    const first = makeResponse();
    const second = makeResponse();
    const request = makeRequest({
      origin: ALLOWED_ORIGIN,
      authorization: "Bearer good",
      url: `${SESSION_PATH}?pageId=${PAGE_ID}`,
    });

    await expect(onRequest({
      request,
      response: first.response,
      instance: makeInstance(new Y.Doc()),
    })).rejects.toBeUndefined();
    await expect(onRequest({
      request,
      response: second.response,
      instance: makeInstance(new Y.Doc()),
    })).rejects.toBeUndefined();

    expect(first.getStatus()).toBe(200);
    expect(second.getStatus()).toBe(429);
    expect(second.headers["Retry-After"]).toBeDefined();
    expect(second.end).toHaveBeenCalledWith(JSON.stringify({ ok: false, reason: "rate-limited" }));
    expect(authorizePage).toHaveBeenCalledOnce();
  });

  it("uses Railway's edge-overwritten client IP only in a trusted Railway runtime", async () => {
    const trustedLimiter = createFixedWindowRateLimiter({ max: 1 });
    const trusted = makeOnRequest({
      ...requestDeps(),
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      rateLimiters: {
        session: trustedLimiter,
        flush: createFixedWindowRateLimiter({ max: 1 }),
      },
      trustRailwayProxy: true,
      allowedOrigins: new Set(),
    });
    const first = makeResponse();
    const second = makeResponse();

    await expect(trusted({
      request: makeRequest({ url: `${SESSION_PATH}?pageId=${PAGE_ID}`, realIp: "203.0.113.1" }),
      response: first.response,
      instance: makeInstance(new Y.Doc()),
    })).rejects.toBeUndefined();
    await expect(trusted({
      request: makeRequest({ url: `${SESSION_PATH}?pageId=${PAGE_ID}`, realIp: "203.0.113.2" }),
      response: second.response,
      instance: makeInstance(new Y.Doc()),
    })).rejects.toBeUndefined();

    expect(first.getStatus()).toBe(200);
    expect(second.getStatus()).toBe(200);
  });

  it("returns 503 rather than misreporting a session storage failure as unauthorized", async () => {
    const dependencies = requestDeps();
    const onRequest = makeOnRequest({
      ...dependencies,
      load: async () => { throw new Error("database unavailable"); },
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      allowedOrigins: new Set([ALLOWED_ORIGIN]),
    });
    const { response, getStatus, end } = makeResponse();

    await expect(onRequest({
      request: makeRequest({
        authorization: "Bearer good",
        url: `/api/session?pageId=${PAGE_ID}`,
      }),
      response,
      instance: makeInstance(new Y.Doc()),
    })).rejects.toBeUndefined();

    expect(getStatus()).toBe(503);
    expect(end).toHaveBeenCalledWith(JSON.stringify({ ok: false, reason: "session-unavailable" }));
  });

  it("OPTIONS preflight from an allowed origin returns 204 + CORS headers and short-circuits", async () => {
    const onRequest = makeOnRequest({
      ...requestDeps(),
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      allowedOrigins: new Set([ALLOWED_ORIGIN]),
    });
    const { response, headers, getStatus, end } = makeResponse();

    await expect(
      onRequest({
        request: makeRequest({ method: "OPTIONS", origin: ALLOWED_ORIGIN }),
        response,
        instance: makeInstance(new Y.Doc()),
      }),
    ).rejects.toBeUndefined();

    expect(getStatus()).toBe(204);
    expect(end).toHaveBeenCalled();
    expect(headers["Access-Control-Allow-Origin"]).toBe(ALLOWED_ORIGIN);
    expect(headers["Vary"]).toBe("Origin");
    expect(headers["Access-Control-Allow-Methods"]).toBe("POST, OPTIONS");
    expect(headers["Access-Control-Allow-Headers"]).toBe("Authorization, Content-Type");
    expect(headers["Access-Control-Max-Age"]).toBe("600");
  });

  it("OPTIONS preflight from a disallowed origin gets 204 with NO Access-Control-Allow-Origin (fail closed)", async () => {
    const onRequest = makeOnRequest({
      ...requestDeps(),
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      allowedOrigins: new Set([ALLOWED_ORIGIN]),
    });
    const { response, headers, getStatus } = makeResponse();

    await expect(
      onRequest({
        request: makeRequest({ method: "OPTIONS", origin: DISALLOWED_ORIGIN }),
        response,
        instance: makeInstance(new Y.Doc()),
      }),
    ).rejects.toBeUndefined();

    expect(getStatus()).toBe(204);
    expect(headers["Access-Control-Allow-Origin"]).toBeUndefined();
    expect(headers["Vary"]).toBeUndefined();
  });

  it("POST from an allowed origin includes Access-Control-Allow-Origin on the JSON response", async () => {
    const onRequest = makeOnRequest({
      ...requestDeps(),
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 5 })),
      allowedOrigins: new Set([ALLOWED_ORIGIN]),
    });
    const { response, headers, getStatus, end } = makeResponse();

    await expect(
      onRequest({
        request: makeRequest({ origin: ALLOWED_ORIGIN, authorization: "Bearer good" }),
        response,
        instance: makeInstance(new Y.Doc()),
      }),
    ).rejects.toBeUndefined();

    expect(getStatus()).toBe(200);
    expect(headers["Access-Control-Allow-Origin"]).toBe(ALLOWED_ORIGIN);
    expect(headers["Vary"]).toBe("Origin");
    expect(end).toHaveBeenCalledWith(JSON.stringify({ ok: true, version: 5 }));
  });

  it("flushes the durable document when no collaboration socket is active", async () => {
    const durable = new Y.Doc();
    durable.getMap("__collab_authority").set("epoch", AUTHORITY_EPOCH);
    durable.getMap("page").set("title", "Durable inactive page");
    const load = vi.fn(async () => Y.encodeStateAsUpdate(durable));
    const persist = vi.fn<PersistDocumentFn>(async () => {});
    const project = vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 6 }));
    const onRequest = makeOnRequest({
      ...requestDeps(),
      load,
      persist,
      project,
      allowedOrigins: new Set([ALLOWED_ORIGIN]),
    });
    const { response, getStatus, end } = makeResponse();
    const inactiveInstance = {
      documents: new Map(),
    } as unknown as Hocuspocus<CollabContext>;

    await expect(onRequest({
      request: makeRequest({ origin: ALLOWED_ORIGIN, authorization: "Bearer good" }),
      response,
      instance: inactiveInstance,
    })).rejects.toBeUndefined();

    expect(getStatus()).toBe(200);
    expect(end).toHaveBeenCalledWith(JSON.stringify({ ok: true, version: 6 }));
    expect(load).toHaveBeenCalledWith(PAGE_ID, expect.any(AbortSignal));
    expect(persist).toHaveBeenCalledOnce();
    expect(project.mock.calls[0]![1].getMap("page").get("title"))
      .toBe("Durable inactive page");
  });

  it("POST from a disallowed origin gets NO Access-Control-Allow-Origin header, response still written (fail closed)", async () => {
    const onRequest = makeOnRequest({
      ...requestDeps(),
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 5 })),
      allowedOrigins: new Set([ALLOWED_ORIGIN]),
    });
    const { response, headers, getStatus } = makeResponse();

    await expect(
      onRequest({
        request: makeRequest({ origin: DISALLOWED_ORIGIN, authorization: "Bearer good" }),
        response,
        instance: makeInstance(new Y.Doc()),
      }),
    ).rejects.toBeUndefined();

    // The flush itself still runs server-side (auth/flush logic is unchanged);
    // only the CORS header is withheld so the browser can't read the response.
    expect(getStatus()).toBe(200);
    expect(headers["Access-Control-Allow-Origin"]).toBeUndefined();
    expect(headers["Vary"]).toBeUndefined();
  });

  it("POST /api/rollback deactivates the page and returns the new epoch (Phase 2)", async () => {
    const deactivate = vi.fn(async () => AUTHORITY_EPOCH + 1);
    const onRolledBack = vi.fn();
    const onRequest = makeOnRequest({
      ...requestDeps(),
      deactivate,
      onRolledBack,
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      allowedOrigins: new Set([ALLOWED_ORIGIN]),
    });
    const { response, headers, getStatus, end } = makeResponse();

    await expect(onRequest({
      request: makeRequest({
        origin: ALLOWED_ORIGIN,
        authorization: "Bearer good",
        url: `${ROLLBACK_PATH}?pageId=${PAGE_ID}&authorityEpoch=${String(AUTHORITY_EPOCH)}`,
      }),
      response,
      instance: makeInstance(new Y.Doc()),
    })).rejects.toBeUndefined();

    expect(getStatus()).toBe(200);
    expect(headers["Access-Control-Allow-Origin"]).toBe(ALLOWED_ORIGIN);
    expect(end).toHaveBeenCalledWith(JSON.stringify({ ok: true, authorityEpoch: AUTHORITY_EPOCH + 1 }));
    expect(deactivate).toHaveBeenCalledWith(PAGE_ID, expect.any(AbortSignal));
    expect(onRolledBack).toHaveBeenCalledWith(PAGE_ID);
  });

  it("POST /api/rollback returns 401 for an unauthorized caller (no deactivate)", async () => {
    const deactivate = vi.fn(async () => AUTHORITY_EPOCH + 1);
    const onRequest = makeOnRequest({
      ...requestDeps(),
      authorizePage: async () => { throw new Error("denied"); },
      deactivate,
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      allowedOrigins: new Set([ALLOWED_ORIGIN]),
    });
    const { response, getStatus, end } = makeResponse();

    await expect(onRequest({
      request: makeRequest({
        origin: ALLOWED_ORIGIN,
        authorization: "Bearer bad",
        url: `${ROLLBACK_PATH}?pageId=${PAGE_ID}&authorityEpoch=${String(AUTHORITY_EPOCH)}`,
      }),
      response,
      instance: makeInstance(new Y.Doc()),
    })).rejects.toBeUndefined();

    expect(getStatus()).toBe(401);
    expect(end).toHaveBeenCalledWith(JSON.stringify({ ok: false, reason: "unauthorized" }));
    expect(deactivate).not.toHaveBeenCalled();
  });

  it("POST /api/restore restores + deactivates and returns the new epoch (Phase 3)", async () => {
    const SNAPSHOT_ID = "33333333-3333-3333-3333-333333333333";
    const restore = vi.fn(async () => ({ status: "restored" as const, version: 9 }));
    const deactivate = vi.fn(async () => AUTHORITY_EPOCH + 1);
    const onRestored = vi.fn();
    const onRequest = makeOnRequest({
      ...requestDeps(),
      restore,
      deactivate,
      onRestored,
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      allowedOrigins: new Set([ALLOWED_ORIGIN]),
    });
    const { response, headers, getStatus, end } = makeResponse();

    await expect(onRequest({
      request: makeRequest({
        origin: ALLOWED_ORIGIN,
        authorization: "Bearer good",
        url: `${RESTORE_PATH}?pageId=${PAGE_ID}&authorityEpoch=${String(AUTHORITY_EPOCH)}&snapshotId=${SNAPSHOT_ID}`,
      }),
      response,
      instance: makeInstance(new Y.Doc()),
    })).rejects.toBeUndefined();

    expect(getStatus()).toBe(200);
    expect(headers["Access-Control-Allow-Origin"]).toBe(ALLOWED_ORIGIN);
    expect(end).toHaveBeenCalledWith(JSON.stringify({ ok: true, authorityEpoch: AUTHORITY_EPOCH + 1 }));
    expect(restore).toHaveBeenCalledWith(PAGE_ID, SNAPSHOT_ID, expect.any(AbortSignal));
    expect(deactivate).toHaveBeenCalledWith(PAGE_ID, expect.any(AbortSignal));
    expect(onRestored).toHaveBeenCalledWith(PAGE_ID);
  });

  it("POST /api/restore rejects a non-uuid snapshotId with 400 before any restore", async () => {
    const restore = vi.fn(async () => ({ status: "restored" as const, version: 1 }));
    const onRequest = makeOnRequest({
      ...requestDeps(),
      restore,
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      allowedOrigins: new Set([ALLOWED_ORIGIN]),
    });
    const { response, getStatus, end } = makeResponse();

    await expect(onRequest({
      request: makeRequest({
        origin: ALLOWED_ORIGIN,
        authorization: "Bearer good",
        url: `${RESTORE_PATH}?pageId=${PAGE_ID}&authorityEpoch=${String(AUTHORITY_EPOCH)}&snapshotId=not-a-uuid`,
      }),
      response,
      instance: makeInstance(new Y.Doc()),
    })).rejects.toBeUndefined();

    expect(getStatus()).toBe(400);
    expect(end).toHaveBeenCalledWith(JSON.stringify({ ok: false, reason: "invalid-snapshot" }));
    expect(restore).not.toHaveBeenCalled();
  });

  it("a non-flush path falls through untouched regardless of Origin", async () => {
    const onRequest = makeOnRequest({
      ...requestDeps(),
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      allowedOrigins: new Set([ALLOWED_ORIGIN]),
    });
    const { response, headers, getStatus } = makeResponse();
    const request = {
      method: "POST",
      url: "/some-other-path",
      headers: { origin: ALLOWED_ORIGIN },
    } as unknown as IncomingMessage;

    await expect(
      onRequest({ request, response, instance: makeInstance(new Y.Doc()) }),
    ).resolves.toBeUndefined();

    expect(getStatus()).toBeUndefined();
    expect(headers["Access-Control-Allow-Origin"]).toBeUndefined();
  });
});
