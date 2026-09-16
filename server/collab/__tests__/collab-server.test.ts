// @vitest-environment node
import type { IncomingMessage, ServerResponse } from "node:http";

import { describe, it, expect, vi } from "vitest";
import * as Y from "yjs";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Hocuspocus } from "@hocuspocus/server";

import {
  extractBearerToken,
  createCollabServer,
  isValidPageId,
  makeFlushHandler,
  makeActiveConnectionReauthorization,
  makeBeforeHandleMessage,
  makeOnAuthenticate,
  makeOnLoadDocument,
  makeOnRequest,
  makeOnStoreDocument,
  FLUSH_PATH,
  type AuthorizeFn,
  type CollabContext,
  type FlushProjectFn,
  type GetDocumentFn,
  type PersistDocumentFn,
} from "../collab-server.js";
import type { ProjectionResult } from "../projection.js";

const PAGE_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "22222222-2222-2222-2222-222222222222";

// ---------------------------------------------------------------------------
// Supabase service-role mock: only the two calls onAuthenticate makes —
// `auth.getUser(token)` and `.rpc("user_can_edit_page", …)`.
// ---------------------------------------------------------------------------
function makeClient(opts: {
  getUser?: { data: { user: { id: string } } | null; error: { message: string } | null };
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

describe("makeOnAuthenticate — the gate (fails closed)", () => {
  it("valid token + authorized ⇒ returns context { userId }", async () => {
    const { client, getUser, rpc } = makeClient({});
    const onAuthenticate = makeOnAuthenticate({ client });

    const ctx = await onAuthenticate({ token: "good-token", documentName: PAGE_ID });

    expect(ctx).toEqual({
      userId: USER_ID,
      accessToken: "good-token",
      authorizedAt: expect.any(Number),
    });
    expect(getUser).toHaveBeenCalledWith("good-token");
    expect(rpc).toHaveBeenCalledWith("user_can_edit_page", {
      p_page_id: PAGE_ID,
      p_user_id: USER_ID,
    });
  });

  it("absent token ⇒ reject (no getUser/rpc call)", async () => {
    const { client, getUser, rpc } = makeClient({});
    const onAuthenticate = makeOnAuthenticate({ client });

    await expect(onAuthenticate({ token: "", documentName: PAGE_ID })).rejects.toThrow();
    expect(getUser).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("invalid token (getUser error) ⇒ reject, no authz call", async () => {
    const { client, rpc } = makeClient({
      getUser: { data: null, error: { message: "invalid JWT" } },
    });
    const onAuthenticate = makeOnAuthenticate({ client });

    await expect(
      onAuthenticate({ token: "bad-token", documentName: PAGE_ID }),
    ).rejects.toThrow();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("valid token but user_can_edit_page=false ⇒ reject", async () => {
    const { client } = makeClient({ canEdit: { data: false, error: null } });
    const onAuthenticate = makeOnAuthenticate({ client });

    await expect(
      onAuthenticate({ token: "good-token", documentName: PAGE_ID }),
    ).rejects.toThrow();
  });

  it("authz RPC error ⇒ reject", async () => {
    const { client } = makeClient({
      canEdit: { data: null, error: { message: "boom" } },
    });
    const onAuthenticate = makeOnAuthenticate({ client });

    await expect(
      onAuthenticate({ token: "good-token", documentName: PAGE_ID }),
    ).rejects.toThrow();
  });

  it("non-uuid documentName ⇒ reject BEFORE any DB/network call", async () => {
    const { client, getUser, rpc } = makeClient({});
    const onAuthenticate = makeOnAuthenticate({ client });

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
    const onAuthenticate = makeOnAuthenticate({ client });

    await expect(
      onAuthenticate({ token: "bad-token", documentName: PAGE_ID }),
    ).rejects.toThrow("Unauthorized");
  });
});

describe("makeBeforeHandleMessage — active-session authorization", () => {
  it("rechecks after the TTL and rejects a collaborator whose access was removed", async () => {
    const { client, rpc } = makeClient({ canEdit: { data: false, error: null } });
    const beforeHandleMessage = makeBeforeHandleMessage({
      client,
      reauthorizeMs: 5_000,
      now: () => 10_000,
    });
    const context: CollabContext = {
      userId: USER_ID,
      accessToken: "validated-token",
      authorizedAt: 0,
    };

    await expect(beforeHandleMessage({ documentName: PAGE_ID, context })).rejects.toThrow(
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
      reauthorizeMs: 5_000,
      now: () => 10_000,
    });
    const context: CollabContext = {
      userId: USER_ID,
      accessToken: "validated-token",
      authorizedAt: 9_000,
    };

    await beforeHandleMessage({ documentName: PAGE_ID, context });
    expect(getUser).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("makeOnLoadDocument", () => {
  it("applies the hydrated bytes onto the room document", async () => {
    // Encode a source doc, then hydrate a fresh document from its bytes.
    const source = new Y.Doc();
    source.getMap("page").set("title", "Hydrated Home");
    const bytes = Y.encodeStateAsUpdate(source);

    const load = vi.fn(async () => bytes);
    const onLoadDocument = makeOnLoadDocument({ load });

    const document = new Y.Doc();
    const result = await onLoadDocument({ documentName: PAGE_ID, document });

    expect(load).toHaveBeenCalledWith(PAGE_ID);
    expect(result).toBe(document);
    expect(document.getMap("page").get("title")).toBe("Hydrated Home");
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

    await onStoreDocument({ documentName: PAGE_ID, document });

    expect(persist).toHaveBeenCalledTimes(1);
    const [pageId, update] = persist.mock.calls[0]!;
    expect(pageId).toBe(PAGE_ID);
    expect(update).toBeInstanceOf(Uint8Array);

    // The persisted bytes must round-trip back to the same state.
    const roundTrip = new Y.Doc();
    Y.applyUpdate(roundTrip, update);
    expect(roundTrip.getMap("page").get("title")).toBe("Stored Home");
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
    await onStoreDocument({ documentName: PAGE_ID, document });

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

    await makeOnStoreDocument({ persist, project })({ documentName: PAGE_ID, document });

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
    await onStoreDocument({ documentName: PAGE_ID, document: doc });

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
    await onStoreDocument({ documentName: PAGE_ID, document: doc });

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
      onStoreDocument({ documentName: PAGE_ID, document: doc }),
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
      onStoreDocument({ documentName: PAGE_ID, document: doc }),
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
});

describe("persistence failure lifecycle", () => {
  it("keeps the last disconnected document in memory when persistence fails", async () => {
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
      persist: async () => {
        persistAttempts += 1;
        if (failPersistence) throw new Error("database unavailable");
      },
      persistRetryDelaysMs: [0, 0],
      project: async () => ({ status: "written", version: 1 }),
      allowedOrigins: new Set(),
    });
    const context: CollabContext = {
      userId: USER_ID,
      accessToken: "token",
      authorizedAt: Date.now(),
    };

    const connection = await server.hocuspocus.openDirectConnection(PAGE_ID, context);
    await connection.transact((document) => {
      document.getMap("meta").set("title", "Unpersisted edit");
    });
    await connection.disconnect({ unloadImmediately: false });
    await new Promise((resolve) => { setTimeout(resolve, 20); });

    expect(server.hocuspocus.documents.has(PAGE_ID)).toBe(true);
    // The hook performs its bounded three attempts; Hocuspocus may invoke the
    // failed store hook again while retaining the document for recovery.
    expect(persistAttempts).toBeGreaterThanOrEqual(3);
    expect(server.hocuspocus.documents.get(PAGE_ID)?.getMap("meta").get("title"))
      .toBe("Unpersisted edit");

    // Make cleanup durable so this test does not intentionally leave a retained
    // document/timer alive after proving the failure behavior.
    failPersistence = false;
    const cleanup = await server.hocuspocus.openDirectConnection(PAGE_ID, context);
    await cleanup.disconnect();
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
    };

    lifecycle.connected({
      socketId: "socket-1",
      documentName: PAGE_ID,
      context,
      connection: { close },
    });
    await vi.advanceTimersByTimeAsync(1_000);

    expect(reauthorize).toHaveBeenCalledWith({ documentName: PAGE_ID, context });
    expect(close).toHaveBeenCalledWith({ code: 4403, reason: "Authorization revoked" });

    lifecycle.disconnected({ socketId: "socket-1" });
    const checks = reauthorize.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(reauthorize).toHaveBeenCalledTimes(checks);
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
  const okAuthorize: AuthorizeFn = async () => ({
    userId: USER_ID, accessToken: "good-token", authorizedAt: Date.now(),
  });
  const denyAuthorize: AuthorizeFn = async () => {
    throw new Error("Unauthorized");
  };

  function deps(overrides: {
    authorize?: AuthorizeFn;
    getDoc?: GetDocumentFn;
    persist?: PersistDocumentFn;
    project?: FlushProjectFn;
  }) {
    const doc = new Y.Doc();
    return {
      doc,
      authorize: vi.fn<AuthorizeFn>(overrides.authorize ?? okAuthorize),
      getDoc: vi.fn<GetDocumentFn>(overrides.getDoc ?? (async () => doc)),
      persist: vi.fn<PersistDocumentFn>(overrides.persist ?? (async () => {})),
      project: vi.fn<FlushProjectFn>(
        overrides.project ?? (async (): Promise<ProjectionResult> => ({ status: "written", version: 7 })),
      ),
    };
  }

  it("rejects an unauthorized caller with a generic 401 and touches no document", async () => {
    const d = deps({ authorize: denyAuthorize });
    const flush = makeFlushHandler(d);

    const result = await flush({ pageId: PAGE_ID, token: "bad" });

    expect(result).toEqual({ ok: false, httpStatus: 401, reason: "unauthorized" });
    // Fail-closed: never resolve/persist/project a document for a rejected caller.
    expect(d.getDoc).not.toHaveBeenCalled();
    expect(d.persist).not.toHaveBeenCalled();
    expect(d.project).not.toHaveBeenCalled();
  });

  it("on written projection: persists the live binary THEN projects, returns ok+version", async () => {
    const order: string[] = [];
    const d = deps({
      persist: async () => { order.push("persist"); },
      project: async (): Promise<ProjectionResult> => { order.push("project"); return { status: "written", version: 42 }; },
    });
    const flush = makeFlushHandler(d);

    const result = await flush({ pageId: PAGE_ID, token: "good" });

    expect(result).toEqual({ ok: true, version: 42 });
    expect(d.authorize).toHaveBeenCalledWith({ token: "good", documentName: PAGE_ID });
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

    const result = await flush({ pageId: PAGE_ID, token: "good" });

    expect(result).toEqual({ ok: false, httpStatus: 409, reason: "empty-sections" });
  });

  it("aborts with 502 when the projection save fails", async () => {
    const d = deps({
      project: async (): Promise<ProjectionResult> => ({ status: "error", reason: "save-failed", message: "boom" }),
    });
    const flush = makeFlushHandler(d);

    const result = await flush({ pageId: PAGE_ID, token: "good" });

    expect(result).toEqual({ ok: false, httpStatus: 502, reason: "save-failed" });
  });

  it("aborts with 500 when no live document can be resolved", async () => {
    const d = deps({ getDoc: async () => null });
    const flush = makeFlushHandler(d);

    const result = await flush({ pageId: PAGE_ID, token: "good" });

    expect(result).toEqual({ ok: false, httpStatus: 500, reason: "no-document" });
    expect(d.project).not.toHaveBeenCalled();
  });

  it("aborts with 500 when persisting/projecting throws unexpectedly", async () => {
    const d = deps({
      persist: async () => { throw new Error("db down"); },
    });
    const flush = makeFlushHandler(d);

    const result = await flush({ pageId: PAGE_ID, token: "good" });

    expect(result).toEqual({ ok: false, httpStatus: 500, reason: "flush-failed" });
  });
});

describe("makeOnRequest — CORS on POST /api/flush", () => {
  const ALLOWED_ORIGIN = "http://localhost:8095";
  const DISALLOWED_ORIGIN = "http://evil.example";
  const okAuthorize: AuthorizeFn = async () => ({
    userId: USER_ID, accessToken: "good-token", authorizedAt: Date.now(),
  });

  function makeRequest(overrides: {
    method?: string;
    origin?: string;
    authorization?: string;
  }): IncomingMessage {
    return {
      method: overrides.method ?? "POST",
      url: `${FLUSH_PATH}?pageId=${PAGE_ID}`,
      headers: {
        ...(overrides.origin ? { origin: overrides.origin } : {}),
        ...(overrides.authorization ? { authorization: overrides.authorization } : {}),
      },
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
    return { documents: new Map([[PAGE_ID, doc]]) } as unknown as Hocuspocus<CollabContext>;
  }

  it("OPTIONS preflight from an allowed origin returns 204 + CORS headers and short-circuits", async () => {
    const onRequest = makeOnRequest({
      authorize: okAuthorize,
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
      authorize: okAuthorize,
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
      authorize: okAuthorize,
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

  it("POST from a disallowed origin gets NO Access-Control-Allow-Origin header, response still written (fail closed)", async () => {
    const onRequest = makeOnRequest({
      authorize: okAuthorize,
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
      authorize: okAuthorize,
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
