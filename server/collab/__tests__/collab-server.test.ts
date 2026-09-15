// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import * as Y from "yjs";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  extractBearerToken,
  isValidPageId,
  makeFlushHandler,
  makeOnAuthenticate,
  makeOnLoadDocument,
  makeOnStoreDocument,
  type AuthorizeFn,
  type FlushProjectFn,
  type GetDocumentFn,
  type PersistDocumentFn,
  type ProjectDocumentFn,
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

    expect(ctx).toEqual({ userId: USER_ID });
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
  it("persists the encoded document state for the page", async () => {
    const persist = vi.fn<PersistDocumentFn>(async () => {});
    const project = vi.fn<ProjectDocumentFn>(async () => undefined);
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
    const project = vi.fn<ProjectDocumentFn>(async () => {
      order.push("project");
    });
    const onStoreDocument = makeOnStoreDocument({ persist, project });

    const document = new Y.Doc();
    await onStoreDocument({ documentName: PAGE_ID, document });

    expect(order).toEqual(["persist", "project"]);
    expect(project).toHaveBeenCalledTimes(1);
    expect(project.mock.calls[0]![0]).toBe(PAGE_ID);
    expect(project.mock.calls[0]![1]).toBe(document);
  });

  it("does not crash the store hook when the projection throws (best-effort)", async () => {
    const persist = vi.fn<PersistDocumentFn>(async () => {});
    const project = vi.fn<ProjectDocumentFn>(async () => {
      throw new Error("projection boom");
    });
    const onStoreDocument = makeOnStoreDocument({ persist, project });

    const document = new Y.Doc();
    // The just-persisted binary must survive a projection failure — no throw.
    await expect(onStoreDocument({ documentName: PAGE_ID, document })).resolves.toBeUndefined();
    expect(persist).toHaveBeenCalledTimes(1);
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
  const okAuthorize: AuthorizeFn = async () => ({ userId: USER_ID });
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
    expect(d.project).toHaveBeenCalledWith(PAGE_ID, d.doc);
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
