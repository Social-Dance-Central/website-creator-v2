// @vitest-environment node
import type { IncomingMessage, ServerResponse } from "node:http";

import { describe, it, expect, vi } from "vitest";
import * as Y from "yjs";

import { HocuspocusProvider } from "@hocuspocus/provider";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Connection, Document, Hocuspocus } from "@hocuspocus/server";

import {
  extractBearerToken,
  createCollabServer,
  createFixedWindowRateLimiter,
  derivePreAuthClientKey,
  createPageOperationSerializer,
  formatCollabRoomName,
  isValidPageId,
  makeFlushHandler,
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
  FLUSH_PATH,
  SESSION_PATH,
  READINESS_PATH,
  DEFAULT_MAX_WEBSOCKET_PAYLOAD_BYTES,
  DEFAULT_PERSIST_RETRY_DELAYS_MS,
  worstCasePersistBudgetMs,
  deriveShutdownDurabilityTimeoutMs,
  SHUTDOWN_DURABILITY_MARGIN_MS,
  sweepCollabKeepalive,
  COLLAB_KEEPALIVE_PAYLOAD,
  type AuthorizePageFn,
  type CollabContext,
  type FlushProjectFn,
  type GetDocumentFn,
  type PersistDocumentFn,
} from "../collab-server.js";
import type { ProjectionResult } from "../projection.js";
import { abortableResult, abortableRpc } from "../../test/abortable-rpc.js";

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
  /** `user_roles` admin lookup result; default: not an admin. */
  adminRole?: { data: unknown; error: { message: string } | null };
}): { client: SupabaseClient; getUser: ReturnType<typeof vi.fn>; rpc: ReturnType<typeof vi.fn>; from: ReturnType<typeof vi.fn> } {
  const getUser = vi.fn(async () =>
    opts.getUser ?? { data: { user: { id: USER_ID } }, error: null },
  );
  const rpc = vi.fn(abortableRpc(async () => opts.canEdit ?? { data: true, error: null }));
  const roleQuery = {
    select: () => roleQuery,
    eq: () => roleQuery,
    maybeSingle: () => abortableResult(opts.adminRole ?? { data: null, error: null }),
  };
  const from = vi.fn(() => roleQuery);
  const client = {
    auth: { getUser },
    rpc,
    from,
  } as unknown as SupabaseClient;
  return { client, getUser, rpc, from };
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
      isAdmin: false,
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

  it("marks admins on the context; a failed role lookup fails closed to non-admin", async () => {
    const admin = await makeAuthenticator(makeClient({ adminRole: { data: { role: "admin" }, error: null } }).client)(
      { token: "good-token", documentName: ROOM_NAME },
    );
    expect(admin.isAdmin).toBe(true);
    const failed = await makeAuthenticator(makeClient({ adminRole: { data: null, error: { message: "boom" } } }).client)(
      { token: "good-token", documentName: ROOM_NAME },
    );
    expect(failed.isAdmin).toBe(false);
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
      isAdmin: false,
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
      isAdmin: false,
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
      isAdmin: false,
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

describe("makeBeforeHandleMessage — admin role on reauthorization (SEC-PUB-6)", () => {
  const staleContext = (isAdmin: boolean): CollabContext => ({
    userId: USER_ID,
    isAdmin,
    accessToken: "validated-token",
    authorizedAt: 0,
    pageId: PAGE_ID,
    authorityEpoch: AUTHORITY_EPOCH,
    presence: PRESENCE,
  });
  const reauthorizeWith = (client: SupabaseClient) => makeBeforeHandleMessage({
    client,
    getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
    reauthorizeMs: 5_000,
    now: () => 10_000,
  });

  it("demotes a connection whose admin role was removed, on both context objects", async () => {
    const { client, from } = makeClient({ adminRole: { data: null, error: null } });
    const context = staleContext(true);
    // After a token sync Hocuspocus's connection keeps its ORIGINAL context object
    // (what the admin-field guard reads) while hooks get a new one.
    const connection = { close: vi.fn(), context: { ...context } };

    await reauthorizeWith(client)({ documentName: ROOM_NAME, context, connection });

    expect(context.isAdmin).toBe(false);
    expect(connection.context.isAdmin).toBe(false);
    expect(context.authorizedAt).toBe(10_000);
    expect(from).toHaveBeenCalledWith("user_roles");
    expect(connection.close).not.toHaveBeenCalled();
  });

  it("promotes a connection whose user became an admin", async () => {
    const { client } = makeClient({ adminRole: { data: { role: "admin" }, error: null } });
    const context = staleContext(false);
    await reauthorizeWith(client)({ documentName: ROOM_NAME, context });
    expect(context.isAdmin).toBe(true);
  });

  it("fails closed to a non-admin when the role lookup fails, without revoking edit access", async () => {
    const { client } = makeClient({ adminRole: { data: null, error: { message: "boom" } } });
    const context = staleContext(true);
    await expect(reauthorizeWith(client)({ documentName: ROOM_NAME, context })).resolves.toBeUndefined();
    expect(context.isAdmin).toBe(false);
  });

  it("keeps the admin role inside the reauthorization cache window", async () => {
    const { client, from } = makeClient({ adminRole: { data: null, error: null } });
    const context = { ...staleContext(true), authorizedAt: 9_000 };
    await reauthorizeWith(client)({ documentName: ROOM_NAME, context });
    expect(context.isAdmin).toBe(true);
    expect(from).not.toHaveBeenCalled();
  });

  it("mirrors a token sync's fresh admin role onto the connection's own context", async () => {
    const refreshed = { ...staleContext(false), authorizedAt: 10_000 };
    const connection = { context: { ...staleContext(true) } };
    const onTokenSync = makeOnTokenSync(vi.fn().mockResolvedValue(refreshed));
    await onTokenSync({ socketId: "s", documentName: ROOM_NAME, token: "fresh", connection });
    expect(connection.context.isAdmin).toBe(false);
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

  // SEC-PUB-4: at capacity with only LIVE (in-window) buckets, a new key must be
  // ADMITTED by evicting the oldest bucket (like the exported makeWindowLimiter).
  // Refusing it let a flood of distinct /64 keys lock every new editor out of
  // /session and /flush before auth.
  it("admits a new key when full of live buckets by evicting the oldest one", () => {
    let now = 1_000;
    const limiter = createFixedWindowRateLimiter({
      max: 1,
      windowMs: 10_000,
      maxKeys: 2,
      now: () => now,
    });
    // Fill both bucket slots with live, in-window, exhausted keys.
    expect(limiter.consume("a").allowed).toBe(true);
    now += 1;
    expect(limiter.consume("b").allowed).toBe(true);
    expect(limiter.consume("a").allowed).toBe(false);
    expect(limiter.consume("b").allowed).toBe(false);
    // A third distinct key is admitted: the table never refuses a newcomer.
    expect(limiter.consume("c").allowed).toBe(true);
    // The oldest bucket ("a") was evicted and starts over; "b" still counts.
    expect(limiter.consume("b").allowed).toBe(false);
    expect(limiter.consume("a").allowed).toBe(true);
  });

  it("stays bounded under a flood of distinct keys and still serves a new caller", () => {
    const now = 1_000;
    const limiter = createFixedWindowRateLimiter({
      max: 1,
      windowMs: 60_000,
      maxKeys: 100,
      now: () => now,
    });
    for (let i = 0; i < 5_000; i += 1) limiter.consume(`flood-${String(i)}`);
    expect(limiter.consume("real-editor").allowed).toBe(true);
    // The most recent flood keys are still tracked (and still exhausted).
    expect(limiter.consume("flood-4999").allowed).toBe(false);
  });

  it("sweeps expired buckets before evicting a live one", () => {
    let now = 1_000;
    const limiter = createFixedWindowRateLimiter({
      max: 1,
      windowMs: 100,
      maxKeys: 2,
      now: () => now,
    });
    expect(limiter.consume("a").allowed).toBe(true);
    now += 60;
    expect(limiter.consume("b").allowed).toBe(true);
    now += 50; // "a" expired, "b" still live
    expect(limiter.consume("c").allowed).toBe(true);
    // "b" kept its live, exhausted window: only the expired bucket made room.
    expect(limiter.consume("b").allowed).toBe(false);
  });

  // H2: graceful-shutdown durability budget must strictly exceed the worst-case
  // persist + retry sequence, or server.destroy() is force-timed-out mid-write.
  it("derives a shutdown timeout that exceeds the worst-case persist budget", () => {
    const operationTimeoutMs = 30_000;
    const budget = worstCasePersistBudgetMs(operationTimeoutMs, DEFAULT_PERSIST_RETRY_DELAYS_MS);
    // (retryDelays.length + 1) attempts * timeout + sum(retryDelays).
    expect(budget).toBe(
      operationTimeoutMs * (DEFAULT_PERSIST_RETRY_DELAYS_MS.length + 1) +
        DEFAULT_PERSIST_RETRY_DELAYS_MS.reduce((sum, d) => sum + d, 0),
    );
    const derived = deriveShutdownDurabilityTimeoutMs(operationTimeoutMs, DEFAULT_PERSIST_RETRY_DELAYS_MS);
    expect(derived).toBe(budget + SHUTDOWN_DURABILITY_MARGIN_MS);
    expect(derived).toBeGreaterThan(budget);
    // A single persist attempt alone already outruns the old hardcoded 25_000.
    expect(derived).toBeGreaterThan(25_000);
  });

  it("limits authenticated room joins per user and page", async () => {
    const authorize = vi.fn(async () => ({
      userId: USER_ID,
      isAdmin: false,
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
    const self = {} as Connection<CollabContext>;
    const document = {
      getClients: () => new Set<number>(),
      getConnections: () => [self],
    } as unknown as Document;
    await makeBeforeHandleAwareness()({
      context: {
        userId: USER_ID,
        isAdmin: false,
        accessToken: "token",
        authorizedAt: 0,
        pageId: PAGE_ID,
        authorityEpoch: AUTHORITY_EPOCH,
        presence: PRESENCE,
      },
      document,
      connection: self,
      states,
    });

    expect(states.get(7)).toEqual({ user: PRESENCE, cursor: 3 });
  });

  it("stamps nothing (fails safe) when the connection cannot be identified", async () => {
    // Impossible via the real Hocuspocus wrapper (no context ⇒ returns at the top;
    // a socket write always carries a connection), but if context arrives without a
    // connection we cannot tell self from peer — so we must NOT stamp (which would
    // hijack a peer's id) and must NOT throw (which would close the socket).
    const states = new Map<number, Record<string, unknown>>([
      [7, { user: { id: "victim" }, cursor: 3 }],
    ]);
    await expect(makeBeforeHandleAwareness()({
      context: {
        userId: USER_ID,
        isAdmin: false,
        accessToken: "token",
        authorizedAt: 0,
        pageId: PAGE_ID,
        authorityEpoch: AUTHORITY_EPOCH,
        presence: PRESENCE,
      },
      states,
    })).resolves.toBeUndefined();
    expect(states.get(7)).toEqual({ user: { id: "victim" }, cursor: 3 }); // untouched
  });

  it("KEEPS a multi-id frame and stamps every id (presence regression — empty banner)", async () => {
    // Clients here send MULTI-ID awareness frames as the steady state (a stable id
    // plus a rotating one). Any "ambiguous ⇒ drop" heuristic drops every frame, so
    // the room never accumulates presence (roomStateCount stays 0) and no banner
    // ever appears. The hook must KEEP each non-foreign id and stamp it with the
    // authenticated identity.
    const handle = makeBeforeHandleAwareness();
    const context: CollabContext = {
      userId: USER_ID,
      isAdmin: false,
      accessToken: "token",
      authorizedAt: 0,
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    };
    const self = {} as Connection<CollabContext>;
    const document = {
      getClients: () => new Set<number>(), // socket not yet associated with any id
      getConnections: () => [self],
    } as unknown as Document;

    const states = new Map<number, Record<string, unknown>>([
      [111, { cursor: 1 }],
      [222, { cursor: 2 }],
    ]);
    await expect(
      handle({ context, document, connection: self, states }),
    ).resolves.toBeUndefined();
    expect([...states.keys()]).toEqual([111, 222]); // nothing dropped
    expect(states.get(111)).toEqual({ user: PRESENCE, cursor: 1 });
    expect(states.get(222)).toEqual({ user: PRESENCE, cursor: 2 });
  });

  it("strips a peer's live id but keeps + stamps this connection's own state", async () => {
    // A frame carrying this connection's own state (9) PLUS a live peer's id (7,
    // owned by another connection). The peer id is stripped (a client may not write
    // a peer's presence); the connection's own state is kept and re-stamped. No throw.
    const handle = makeBeforeHandleAwareness();
    const context: CollabContext = {
      userId: USER_ID,
      isAdmin: false,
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
  });

  it("neutralizes forged identities by overwriting every user with the authenticated one", async () => {
    // Anti-spoof: a frame with fabricated ids and forged `user` fields is KEPT (so a
    // legitimate multi-id frame is never dropped), but every `user` is overwritten
    // with THIS connection's authenticated identity — so nothing presents as another
    // user. On the client, derivePresenceList dedupes by user id, collapsing these to
    // one avatar for this connection.
    const handle = makeBeforeHandleAwareness();
    const context: CollabContext = {
      userId: USER_ID,
      isAdmin: false,
      accessToken: "token",
      authorizedAt: 0,
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    };
    const self = {} as Connection<CollabContext>;
    const document = {
      getClients: () => new Set<number>(),
      getConnections: () => [self],
    } as unknown as Document;

    const states = new Map<number, Record<string, unknown>>([
      [900001, { user: { id: "owner", name: "Rodrigo (Owner)", color: "#000000" }, cursor: 5 }],
      [900002, { user: { id: "spoof2", name: "Admin" } }],
    ]);
    await expect(
      handle({ context, document, connection: self, states }),
    ).resolves.toBeUndefined();
    expect(states.get(900001)).toEqual({ user: PRESENCE, cursor: 5 }); // forged owner overwritten
    expect(states.get(900002)).toEqual({ user: PRESENCE }); // forged admin overwritten
  });

  it("strips a foreign live id an attacker tries to write", async () => {
    const handle = makeBeforeHandleAwareness();
    const context: CollabContext = {
      userId: USER_ID,
      isAdmin: false,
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
    expect(states.has(7)).toBe(false); // attacker cannot write the owner's live id
  });
});

describe("sweepCollabKeepalive", () => {
  it("broadcasts the keepalive payload to every live room", () => {
    const a = { broadcastStateless: vi.fn() };
    const b = { broadcastStateless: vi.fn() };
    sweepCollabKeepalive([a, b]);
    expect(a.broadcastStateless).toHaveBeenCalledWith(COLLAB_KEEPALIVE_PAYLOAD);
    expect(b.broadcastStateless).toHaveBeenCalledWith(COLLAB_KEEPALIVE_PAYLOAD);
  });

  it("keeps sweeping when one room throws mid-teardown", () => {
    const failing = { broadcastStateless: vi.fn(() => { throw new Error("destroyed"); }) };
    const healthy = { broadcastStateless: vi.fn() };
    expect(() => { sweepCollabKeepalive([failing, healthy]); }).not.toThrow();
    expect(healthy.broadcastStateless).toHaveBeenCalledWith(COLLAB_KEEPALIVE_PAYLOAD);
  });

  it("is NOT a sync-health message, so the client ignores it (only the reconnect timer resets)", () => {
    // The client's parseSyncHealthMessage keys on `type === "sync-health"`; the
    // keepalive must not collide with that, or it would surface a false durability
    // signal in the editor's sync indicator.
    const parsed = JSON.parse(COLLAB_KEEPALIVE_PAYLOAD) as { type: string };
    expect(parsed.type).toBe("keepalive");
    expect(parsed.type).not.toBe("sync-health");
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
      project: async () => ({ status: "written", version: 1 }),
      allowedOrigins: new Set(),
    });

    expect(server.configuration.websocketOptions?.maxPayload)
      .toBe(DEFAULT_MAX_WEBSOCKET_PAYLOAD_BYTES);
  });

  it("enables permessage-deflate by default so a large sync frame is compressed on the wire", () => {
    const { client } = makeClient({});
    const server = createCollabServer({
      port: 0,
      debounceMs: 0,
      client,
      load: async () => new Uint8Array(),
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      persist: async () => undefined,
      project: async () => ({ status: "written", version: 1 }),
      allowedOrigins: new Set(),
    });
    expect(server.configuration.websocketOptions?.perMessageDeflate)
      .toEqual({ threshold: 1024 });
  });

  it("disables permessage-deflate when wsCompression is false", () => {
    const { client } = makeClient({});
    const server = createCollabServer({
      port: 0,
      debounceMs: 0,
      wsCompression: false,
      client,
      load: async () => new Uint8Array(),
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      persist: async () => undefined,
      project: async () => ({ status: "written", version: 1 }),
      allowedOrigins: new Set(),
    });
    expect(server.configuration.websocketOptions?.perMessageDeflate).toBe(false);
  });

  it("starts an unref'd keepalive interval that sweeps live rooms", () => {
    vi.useFakeTimers();
    try {
      const { client } = makeClient({});
      const server = createCollabServer({
        port: 0,
        debounceMs: 0,
        client,
        load: async () => new Uint8Array(),
        getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
        persist: async () => undefined,
        project: async () => ({ status: "written", version: 1 }),
        allowedOrigins: new Set(),
      });
      const doc = { broadcastStateless: vi.fn() };
      (server.hocuspocus.documents as unknown as Map<string, typeof doc>).set("room", doc);

      // Nothing before the first 20s tick…
      vi.advanceTimersByTime(19_000);
      expect(doc.broadcastStateless).not.toHaveBeenCalled();
      // …then the keepalive fires and sweeps the live room.
      vi.advanceTimersByTime(2_000);
      expect(doc.broadcastStateless).toHaveBeenCalledWith(COLLAB_KEEPALIVE_PAYLOAD);
    } finally {
      vi.useRealTimers();
    }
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
  // attach a spy so the C4e sync-health broadcast can be asserted.
  function docWithBroadcast(): { doc: Y.Doc; broadcasts: string[] } {
    const doc = new Y.Doc();
    const broadcasts: string[] = [];
    (doc as unknown as { broadcastStateless: (p: string) => void }).broadcastStateless = (p) => {
      broadcasts.push(p);
    };
    return { doc, broadcasts };
  }
  const written: FlushProjectFn = async () => ({ status: "written", version: 1 });

  it("persists the encoded document state for the page", async () => {
    const persist = vi.fn<PersistDocumentFn>(async () => {});
    const project = vi.fn<FlushProjectFn>(written);
    const onStoreDocument = makeOnStoreDocument({ persist, project });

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

    await makeOnStoreDocument({ persist, project: vi.fn<FlushProjectFn>(written) })({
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

  it("projects the doc into the normalized rows AFTER persisting the binary (C4a)", async () => {
    const order: string[] = [];
    const persist = vi.fn<PersistDocumentFn>(async () => {
      order.push("persist");
    });
    const project = vi.fn<FlushProjectFn>(async () => {
      order.push("project");
      return { status: "written", version: 1 };
    });
    const onStoreDocument = makeOnStoreDocument({ persist, project });

    const document = new Y.Doc();
    await onStoreDocument({ documentName: ROOM_NAME, document });

    expect(order).toEqual(["persist", "project"]);
    expect(project).toHaveBeenCalledTimes(1);
    expect(project.mock.calls[0]![0]).toBe(PAGE_ID);
    const projected = project.mock.calls[0]![1];
    expect(projected).not.toBe(document);
    expect(Y.encodeStateAsUpdate(projected)).toEqual(Y.encodeStateAsUpdate(document));
  });

  it("persists and projects the same immutable snapshot when the live doc changes mid-store", async () => {
    const document = new Y.Doc();
    document.getMap("page").set("title", "first");
    let persisted: Uint8Array | undefined;
    const persist = vi.fn<PersistDocumentFn>(async (_pageId, update) => {
      persisted = update.slice();
      document.getMap("page").set("title", "second");
    });
    const project = vi.fn<FlushProjectFn>(written);

    await makeOnStoreDocument({ persist, project })({ documentName: ROOM_NAME, document });

    const durable = new Y.Doc();
    Y.applyUpdate(durable, persisted!);
    expect(durable.getMap("page").get("title")).toBe("first");
    expect(project.mock.calls[0]![1].getMap("page").get("title")).toBe("first");
    expect(document.getMap("page").get("title")).toBe("second");
  });

  it("broadcasts a healthy sync-health signal after a written projection (C4e)", async () => {
    const persist = vi.fn<PersistDocumentFn>(async () => {});
    const project = vi.fn<FlushProjectFn>(written);
    const onStoreDocument = makeOnStoreDocument({ persist, project });

    const { doc, broadcasts } = docWithBroadcast();
    await onStoreDocument({ documentName: ROOM_NAME, document: doc });

    expect(broadcasts).toHaveLength(1);
    expect(JSON.parse(broadcasts[0]!)).toEqual({
      type: "sync-health",
      ok: true,
      durableStateVector: expect.any(String),
    });
  });

  it("warns clients (ok:false + COARSE reason, no raw detail) when projection doesn't commit", async () => {
    const persist = vi.fn<PersistDocumentFn>(async () => {});
    const project = vi.fn<FlushProjectFn>(async () => ({
      status: "error",
      reason: "save-failed",
      message: "Section belongs to another page",
    }));
    const onStoreDocument = makeOnStoreDocument({ persist, project });

    const { doc, broadcasts } = docWithBroadcast();
    await onStoreDocument({ documentName: ROOM_NAME, document: doc });

    expect(JSON.parse(broadcasts[0]!)).toEqual({
      type: "sync-health",
      ok: false,
      reason: "save-failed",
      durableStateVector: expect.any(String),
    });
    // The raw internal message must never reach the client.
    expect(broadcasts[0]).not.toContain("Section belongs to another page");
  });

  it("does not crash the hook + warns clients when the projection throws (best-effort)", async () => {
    const persist = vi.fn<PersistDocumentFn>(async () => {});
    const project = vi.fn<FlushProjectFn>(async () => {
      throw new Error("projection boom");
    });
    const onStoreDocument = makeOnStoreDocument({ persist, project });

    const { doc, broadcasts } = docWithBroadcast();
    // The just-persisted binary must survive a projection failure — no throw.
    await expect(
      onStoreDocument({ documentName: ROOM_NAME, document: doc }),
    ).resolves.toBeUndefined();
    expect(persist).toHaveBeenCalledTimes(1);
    expect(JSON.parse(broadcasts[0]!)).toEqual({
      type: "sync-health",
      ok: false,
      reason: "projection-error",
      durableStateVector: expect.any(String),
    });
  });

  it("warns clients and skips projection when the persist itself fails", async () => {
    const persist = vi.fn<PersistDocumentFn>(async () => {
      throw new Error("persist boom");
    });
    const project = vi.fn<FlushProjectFn>(written);
    const retrySleep = vi.fn(async () => {});
    const onStoreDocument = makeOnStoreDocument({
      persist,
      project,
      retryDelaysMs: [10, 20],
      sleep: retrySleep,
    });

    const { doc, broadcasts } = docWithBroadcast();
    await expect(
      onStoreDocument({ documentName: ROOM_NAME, document: doc }),
    ).rejects.toThrow("persist boom");
    expect(persist).toHaveBeenCalledTimes(3);
    expect(retrySleep.mock.calls).toEqual([[10], [20]]);
    // A failed persist means there is nothing consistent to project.
    expect(project).not.toHaveBeenCalled();
    expect(JSON.parse(broadcasts[0]!)).toEqual({
      type: "sync-health",
      ok: false,
      reason: "persist-failed",
    });
  });

  it("times out a hung persist, retains failure semantics, and releases the page queue", async () => {
    const serialize = createPageOperationSerializer();
    const persist = vi.fn<PersistDocumentFn>(() => new Promise(() => undefined));
    const project = vi.fn<FlushProjectFn>(written);
    const onStoreDocument = makeOnStoreDocument({
      persist,
      project,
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
    expect(project).not.toHaveBeenCalled();
    expect(JSON.parse(broadcasts[0]!)).toMatchObject({
      type: "sync-health",
      ok: false,
      reason: "persist-failed",
    });
  });

  it("times out a hung projection after durability and releases the page queue", async () => {
    const serialize = createPageOperationSerializer();
    const persist = vi.fn<PersistDocumentFn>(async () => {});
    const project = vi.fn<FlushProjectFn>(() => new Promise(() => undefined));
    const onStoreDocument = makeOnStoreDocument({
      persist,
      project,
      serialize,
      operationTimeoutMs: 5,
    });
    const { doc, broadcasts } = docWithBroadcast();

    await expect(onStoreDocument({ documentName: ROOM_NAME, document: doc }))
      .resolves.toBeUndefined();
    await expect(serialize(PAGE_ID, async () => "released")).resolves.toBe("released");
    expect(persist).toHaveBeenCalledTimes(1);
    expect(project.mock.calls[0]?.[2]).toBeInstanceOf(AbortSignal);
    expect(project.mock.calls[0]?.[2]?.aborted).toBe(true);
    expect(JSON.parse(broadcasts[0]!)).toMatchObject({
      type: "sync-health",
      ok: false,
      reason: "projection-error",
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
      project: async () => ({ status: "written", version: 1 }),
      allowedOrigins: new Set(),
    });
    const context: CollabContext = {
      userId: USER_ID,
      isAdmin: false,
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
      project: async () => ({ status: "written", version: 1 }),
      allowedOrigins: new Set(),
    });
    const context: CollabContext = {
      userId: USER_ID,
      isAdmin: false,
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
      isAdmin: false,
      accessToken: "token",
      authorizedAt: 0,
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    };
    const connection = { close };

    lifecycle.connected({
      socketId: "socket-1",
      documentName: ROOM_NAME,
      context,
      connection,
    });
    await vi.advanceTimersByTimeAsync(1_000);

    expect(reauthorize).toHaveBeenCalledWith({ documentName: ROOM_NAME, context, connection });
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
      isAdmin: false,
      accessToken: "old-token",
      authorizedAt: 0,
      pageId: PAGE_ID,
      authorityEpoch: AUTHORITY_EPOCH,
      presence: PRESENCE,
    };
    const connection = { close: vi.fn(), requestToken };
    lifecycle.connected({
      socketId: "socket-refresh",
      documentName: ROOM_NAME,
      context: initial,
      connection,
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
    expect(reauthorize).toHaveBeenCalledWith({ documentName: ROOM_NAME, context: refreshed, connection });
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
    userId: USER_ID, isAdmin: false, accessToken: "good-token", authorizedAt: Date.now(), pageId: PAGE_ID,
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
    const storePromise = makeOnStoreDocument({ persist, project, serialize })({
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

describe("makeOnRequest — CORS on POST /api/flush", () => {
  const ALLOWED_ORIGIN = "http://localhost:8095";
  const DISALLOWED_ORIGIN = "http://evil.example";
  const okAuthorize: AuthorizePageFn = async () => ({
    userId: USER_ID, isAdmin: false, accessToken: "good-token", authorizedAt: Date.now(), pageId: PAGE_ID,
    presence: PRESENCE,
  });

  function makeRequest(overrides: {
    method?: string;
    origin?: string;
    authorization?: string;
    url?: string;
    realIp?: string;
    remoteAddress?: string;
    headers?: Record<string, string>;
  }): IncomingMessage {
    return {
      method: overrides.method ?? "POST",
      url: overrides.url
        ?? `${FLUSH_PATH}?pageId=${PAGE_ID}&authorityEpoch=${String(AUTHORITY_EPOCH)}`,
      headers: {
        ...(overrides.origin ? { origin: overrides.origin } : {}),
        ...(overrides.authorization ? { authorization: overrides.authorization } : {}),
        ...(overrides.realIp ? { "x-real-ip": overrides.realIp } : {}),
        ...overrides.headers,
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
    resolveSessionAuthority: async () => ({
      authorityEpoch: AUTHORITY_EPOCH,
      schemaVersion: 6,
    }),
    load: async () => {
      const doc = new Y.Doc();
      doc.getMap("__collab_authority").set("epoch", AUTHORITY_EPOCH);
      return Y.encodeStateAsUpdate(doc);
    },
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
    }));
  });

  it("resolves the session generation without loading the whole Y.Doc on the warm path", async () => {
    const load = vi.fn(async () => {
      throw new Error("session must not decode the full Y.Doc on the warm path");
    });
    const resolveSessionAuthority = vi.fn(async () => ({
      authorityEpoch: AUTHORITY_EPOCH,
      schemaVersion: 6,
    }));
    const onRequest = makeOnRequest({
      ...requestDeps(),
      load,
      resolveSessionAuthority,
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      allowedOrigins: new Set([ALLOWED_ORIGIN]),
    });
    const { response, getStatus, end } = makeResponse();

    await expect(onRequest({
      request: makeRequest({
        origin: ALLOWED_ORIGIN,
        authorization: "Bearer good",
        url: `${SESSION_PATH}?pageId=${PAGE_ID}`,
      }),
      response,
      instance: makeInstance(new Y.Doc()),
    })).rejects.toBeUndefined();

    expect(resolveSessionAuthority).toHaveBeenCalledWith(PAGE_ID, expect.anything());
    expect(load).not.toHaveBeenCalled();
    expect(getStatus()).toBe(200);
    expect(end).toHaveBeenCalledWith(JSON.stringify({
      ok: true,
      authorityEpoch: AUTHORITY_EPOCH,
      schemaVersion: 6,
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

  // SEC-PUB-2: behind Cloudflare -> Railway, X-Real-IP is the shared Cloudflare EDGE
  // address. A pre-auth bucket on it let one client 429 every editor behind that edge
  // (the #512 incident on the websocket path). Those requests now get no pre-auth bucket
  // and are limited per authenticated user instead.
  const EDGE_IP = "172.70.1.1";
  const ORIGIN_SECRET = "test-cloudflare-origin-secret-123456789";
  const userAuthorize: AuthorizePageFn = async ({ token }) => {
    if (!token.startsWith("user-")) throw new Error("unauthorized");
    return {
      userId: token, isAdmin: false, accessToken: token, authorizedAt: Date.now(), pageId: PAGE_ID,
      presence: PRESENCE,
    };
  };

  async function statusOf(
    onRequest: ReturnType<typeof makeOnRequest>,
    request: IncomingMessage,
  ): Promise<{ status: number | undefined; headers: Record<string, string> }> {
    const res = makeResponse();
    await expect(onRequest({
      request,
      response: res.response,
      instance: makeInstance(new Y.Doc()),
    })).rejects.toBeUndefined();
    return { status: res.getStatus(), headers: res.headers };
  }

  it("never keys a pre-auth bucket on the shared Cloudflare edge address; one client cannot 429 other editors (SEC-PUB-2)", async () => {
    const authorizePage = vi.fn(userAuthorize);
    const onRequest = makeOnRequest({
      ...requestDeps(),
      authorizePage,
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      rateLimiters: {
        session: createFixedWindowRateLimiter({ max: 2 }),
        flush: createFixedWindowRateLimiter({ max: 2 }),
      },
      trustRailwayProxy: true,
      allowedOrigins: new Set(),
    });
    const session = (token: string) => makeRequest({
      url: `${SESSION_PATH}?pageId=${PAGE_ID}`,
      realIp: EDGE_IP,
      authorization: `Bearer ${token}`,
    });

    // An unauthenticated flood through the same edge is refused as unauthorized, not
    // counted against the editors who share that edge.
    for (let i = 0; i < 10; i += 1) {
      expect((await statusOf(onRequest, session("forged"))).status).toBe(401);
    }
    expect((await statusOf(onRequest, session("user-a"))).status).toBe(200);
    expect((await statusOf(onRequest, session("user-b"))).status).toBe(200);
    expect((await statusOf(onRequest, session("user-b"))).status).toBe(200);
    // The per-user budget still bounds one editor...
    const limited = await statusOf(onRequest, session("user-b"));
    expect(limited.status).toBe(429);
    expect(limited.headers["Retry-After"]).toBeDefined();
    // ...without touching another editor behind the same edge.
    expect((await statusOf(onRequest, session("user-a"))).status).toBe(200);
  });

  it("limits /api/flush per authenticated user behind the shared edge and never runs a throttled flush (SEC-PUB-2)", async () => {
    const persist = vi.fn<PersistDocumentFn>(async () => {});
    const onRequest = makeOnRequest({
      ...requestDeps(),
      authorizePage: userAuthorize,
      persist,
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      rateLimiters: {
        session: createFixedWindowRateLimiter({ max: 1 }),
        flush: createFixedWindowRateLimiter({ max: 1 }),
      },
      trustRailwayProxy: true,
      allowedOrigins: new Set(),
    });
    const flush = (token: string) => makeRequest({ realIp: EDGE_IP, authorization: `Bearer ${token}` });

    expect((await statusOf(onRequest, flush("forged"))).status).toBe(401);
    expect((await statusOf(onRequest, flush("forged"))).status).toBe(401);
    expect((await statusOf(onRequest, flush("user-a"))).status).toBe(200);
    const limited = await statusOf(onRequest, flush("user-a"));
    expect(limited.status).toBe(429);
    expect(limited.headers["Retry-After"]).toBeDefined();
    expect((await statusOf(onRequest, flush("user-b"))).status).toBe(200);
    expect(persist).toHaveBeenCalledTimes(2);
  });

  it("keys the pre-auth limit by the verified Cloudflare visitor address, IPv6 by its /64 (SEC-PUB-2)", async () => {
    const authorizePage = vi.fn(userAuthorize);
    const onRequest = makeOnRequest({
      ...requestDeps(),
      authorizePage,
      persist: vi.fn<PersistDocumentFn>(async () => {}),
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 1 })),
      rateLimiters: {
        session: createFixedWindowRateLimiter({ max: 1 }),
        flush: createFixedWindowRateLimiter({ max: 1 }),
      },
      trustRailwayProxy: true,
      cloudflareOriginSecret: ORIGIN_SECRET,
      allowedOrigins: new Set(),
    });
    let user = 0;
    const fromVisitor = (visitorIp: string) => {
      user += 1;
      return makeRequest({
        url: `${SESSION_PATH}?pageId=${PAGE_ID}`,
        realIp: EDGE_IP,
        authorization: `Bearer user-${String(user)}`,
        headers: { "x-sdc-origin-verify": ORIGIN_SECRET, "cf-connecting-ip": visitorIp },
      });
    };

    expect((await statusOf(onRequest, fromVisitor("198.51.100.7"))).status).toBe(200);
    // Same visitor: refused before any authorization work.
    expect((await statusOf(onRequest, fromVisitor("198.51.100.7"))).status).toBe(429);
    expect(authorizePage).toHaveBeenCalledOnce();
    // Another visitor behind the same edge: their own bucket.
    expect((await statusOf(onRequest, fromVisitor("198.51.100.8"))).status).toBe(200);
    expect((await statusOf(onRequest, fromVisitor("2001:db8:abcd:12::1"))).status).toBe(200);
    // Same /64, another address: the same bucket.
    expect((await statusOf(onRequest, fromVisitor("2001:db8:abcd:12:ffff:1:2:3"))).status).toBe(429);
    // Another /64: its own bucket.
    expect((await statusOf(onRequest, fromVisitor("2001:db8:abcd:13::1"))).status).toBe(200);
  });

  it("derives the pre-auth key from the editor host's one client-IP rule (SEC-PUB-2)", () => {
    const req = (headers: Record<string, string>, remoteAddress = "10.0.0.1") =>
      ({ headers, socket: { remoteAddress } }) as unknown as IncomingMessage;
    const railway = { onRailway: true, cloudflareOriginSecret: ORIGIN_SECRET };

    // Direct peer (local / self-hosted), IPv4-mapped unwrapped, IPv6 by its /64.
    expect(derivePreAuthClientKey(req({}, "::ffff:203.0.113.5"), { onRailway: false })).toBe("203.0.113.5");
    expect(derivePreAuthClientKey(req({}, "2001:db8::7"), { onRailway: false })).toBe("2001:db8:0:0");
    // Off Railway, neither header is trusted.
    expect(derivePreAuthClientKey(req({ "x-real-ip": "203.0.113.9", "cf-connecting-ip": "203.0.113.9" }), { onRailway: false }))
      .toBe("10.0.0.1");
    // On Railway, X-Real-IP is the shared edge: no pre-auth bucket.
    expect(derivePreAuthClientKey(req({ "x-real-ip": EDGE_IP }), railway)).toBeNull();
    // A CF-Connecting-IP without (or with a wrong) origin secret is client-supplied: ignored,
    // so it can neither mint fresh buckets nor exhaust a victim's.
    expect(derivePreAuthClientKey(req({ "x-real-ip": EDGE_IP, "cf-connecting-ip": "198.51.100.7" }), railway)).toBeNull();
    expect(derivePreAuthClientKey(req({
      "x-real-ip": EDGE_IP,
      "cf-connecting-ip": "198.51.100.7",
      "x-sdc-origin-verify": "x".repeat(ORIGIN_SECRET.length),
    }), railway)).toBeNull();
    // With the secret, the visitor address is the key.
    expect(derivePreAuthClientKey(req({
      "x-real-ip": EDGE_IP,
      "cf-connecting-ip": "2001:db8:abcd:12::9",
      "x-sdc-origin-verify": ORIGIN_SECRET,
    }), railway)).toBe("2001:db8:abcd:12");
  });

  it("returns 503 rather than misreporting a session storage failure as unauthorized", async () => {
    const dependencies = requestDeps();
    const onRequest = makeOnRequest({
      ...dependencies,
      resolveSessionAuthority: async () => { throw new Error("database unavailable"); },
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

describe("admin-only page fields over a real Hocuspocus websocket (SEC-PUB-5/6)", () => {
  /** A service-role mock whose `user_roles` answer can change mid-connection. */
  function mutableRoleClient(initiallyAdmin: boolean) {
    const role = { isAdmin: initiallyAdmin };
    const roleQuery = {
      select: () => roleQuery,
      eq: () => roleQuery,
      maybeSingle: () => abortableResult({ data: role.isAdmin ? { role: "admin" } : null, error: null }),
    };
    const client = {
      auth: { getUser: async () => ({ data: { user: { id: USER_ID } }, error: null }) },
      rpc: abortableRpc(async () => ({ data: true, error: null })),
      from: () => roleQuery,
    } as unknown as SupabaseClient;
    return { client, role };
  }

  async function startRoom(client: SupabaseClient) {
    const source = new Y.Doc();
    source.getMap("meta").set("id", PAGE_ID);
    source.getMap("meta").set("title", "Festival");
    source.getMap("meta").set("app_mode", true);
    const server = createCollabServer({
      port: 0,
      debounceMs: 0,
      // Every inbound message reauthorizes (and so re-resolves the admin role).
      reauthorizeMs: 1,
      client,
      load: async () => Y.encodeStateAsUpdate(source),
      getActiveAuthorityEpoch: async () => AUTHORITY_EPOCH,
      persist: async () => undefined,
      project: async () => ({ status: "written", version: 1 }),
      allowedOrigins: new Set(),
    });
    await server.listen();
    const doc = new Y.Doc();
    const provider = new HocuspocusProvider({
      url: `ws://127.0.0.1:${String(server.address.port)}`,
      name: ROOM_NAME,
      document: doc,
      token: "token",
    });
    await vi.waitFor(() => { expect(provider.isSynced).toBe(true); }, { timeout: 5_000 });
    const roomMeta = () => {
      const room = server.hocuspocus.documents.get(ROOM_NAME);
      if (!room) throw new Error("room not loaded");
      return room.getMap("meta");
    };
    const stop = async () => {
      provider.destroy();
      await server.destroy();
    };
    return { meta: doc.getMap("meta"), roomMeta, stop };
  }

  it("reverts a non-admin provider's admin-only edit on the server and the client, keeping its other edits", async () => {
    const { client } = mutableRoleClient(false);
    const { meta, roomMeta, stop } = await startRoom(client);
    try {
      meta.set("app_mode", false);
      meta.set("app_backend_url", "https://attacker.supabase.co");
      meta.set("title", "Renamed");

      await vi.waitFor(() => {
        expect(roomMeta().get("title")).toBe("Renamed");
        expect(meta.get("app_mode")).toBe(true);
      }, { timeout: 5_000 });
      expect(roomMeta().get("app_mode")).toBe(true);
      expect(roomMeta().has("app_backend_url")).toBe(false);
      expect(meta.has("app_backend_url")).toBe(false);
    } finally {
      await stop();
    }
  });

  it("lets an admin provider edit them, and stops once the admin role is removed mid-connection", async () => {
    const { client, role } = mutableRoleClient(true);
    const { meta, roomMeta, stop } = await startRoom(client);
    try {
      meta.set("app_teams", true);
      await vi.waitFor(() => { expect(roomMeta().get("app_teams")).toBe(true); }, { timeout: 5_000 });

      // Demoted while connected: the next message's reauthorization re-resolves the role.
      role.isAdmin = false;
      meta.set("app_mode", false);
      meta.set("title", "After demotion");
      await vi.waitFor(() => {
        expect(roomMeta().get("title")).toBe("After demotion");
        expect(meta.get("app_mode")).toBe(true);
      }, { timeout: 5_000 });
      expect(roomMeta().get("app_mode")).toBe(true);
      expect(roomMeta().get("app_teams")).toBe(true);
    } finally {
      await stop();
    }
  });
});
