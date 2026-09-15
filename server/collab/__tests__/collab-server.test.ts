// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import * as Y from "yjs";

import type { SupabaseClient } from "@supabase/supabase-js";

import {
  isValidPageId,
  makeOnAuthenticate,
  makeOnLoadDocument,
  makeOnStoreDocument,
  type PersistDocumentFn,
  type ProjectDocumentFn,
} from "../collab-server.js";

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
