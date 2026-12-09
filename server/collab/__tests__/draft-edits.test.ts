// @vitest-environment node
import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import type { Hocuspocus } from "@hocuspocus/server";
import { describe, expect, it, vi } from "vitest";
import * as Y from "yjs";
import { pageToYDoc, yDocToPage } from "../../shared/page-ydoc.js";
import { DRAFT_PAGE_FIELDS } from "../../shared/draft-fields.js";
import { ADMIN_ONLY_PAGE_FIELDS, guardAdminOnlyFields } from "../admin-only-fields.js";
import {
  formatCollabRoomName,
  makeOnRequest,
  type AuthorizePageFn,
  type CollabContext,
  type FlushProjectFn,
  type PersistDocumentFn,
} from "../collab-server.js";
import {
  DRAFT_EDITS_PATH,
  draftEditOrigin,
  makeDraftEditsHandler,
  parseDraftEditsBody,
  readBody,
} from "../draft-edits.js";

const PAGE_ID = "11111111-1111-1111-1111-111111111111";
const USER_ID = "22222222-2222-2222-2222-222222222222";
const EPOCH = 3;

// Fictional page: no real customer data.
function liveDoc(): Y.Doc {
  const doc = pageToYDoc({
    id: PAGE_ID,
    title: "Studio Demo",
    seo_description: "Old",
    app_mode: false,
    sections: [{ id: "s1", type: "about", label: "About", show: true, sort_order: 0, content: { text: "" } }],
  });
  doc.getMap("__collab_authority").set("epoch", EPOCH);
  return doc;
}

function handlerDeps(doc: Y.Doc | null) {
  return {
    authorizePage: vi.fn(async () => ({ userId: USER_ID })),
    resolveAuthorityEpoch: vi.fn(async () => EPOCH),
    getActiveAuthorityEpoch: vi.fn(async (): Promise<number | null> => EPOCH),
    getDoc: vi.fn(async () => doc),
    persist: vi.fn(async () => {}),
    project: vi.fn(async () => true),
  };
}

describe("draft edit allow-list vs admin-only fields", () => {
  it("lists no admin-only page field", () => {
    for (const key of Object.keys(DRAFT_PAGE_FIELDS)) expect(ADMIN_ONLY_PAGE_FIELDS.has(key)).toBe(false);
  });

  it("is reverted by the admin-only guard if a draft-edit origin ever touched an admin field", () => {
    const doc = liveDoc();
    guardAdminOnlyFields(doc);
    doc.transact(() => { doc.getMap("meta").set("app_mode", true); }, draftEditOrigin(USER_ID));
    expect(doc.getMap("meta").get("app_mode")).toBe(false);
  });
});

describe("parseDraftEditsBody", () => {
  it("accepts a list of {target, value} strings", () => {
    expect(parseDraftEditsBody({ edits: [{ target: "page.title", value: "x" }] })).toEqual([{ target: "page.title", value: "x" }]);
  });

  it.each([
    null, "x", {}, { edits: [] }, { edits: [{ target: "page.title" }] }, { edits: [{ target: 1, value: "x" }] },
    { edits: Array.from({ length: 41 }, () => ({ target: "page.title", value: "x" })) },
  ])("rejects %j", (body) => {
    expect(parseDraftEditsBody(body)).toBeNull();
  });
});

describe("readBody", () => {
  it("reads a body and refuses one over the limit", async () => {
    await expect(readBody(Readable.from([Buffer.from("hello")]), 10)).resolves.toBe("hello");
    await expect(readBody(Readable.from([Buffer.from("hello world")]), 5)).resolves.toBeNull();
  });
});

describe("makeDraftEditsHandler", () => {
  it("applies edits to the live doc, persists and projects, and reports each edit", async () => {
    const doc = liveDoc();
    const deps = handlerDeps(doc);
    const result = await makeDraftEditsHandler(deps)({
      pageId: PAGE_ID,
      token: "t",
      edits: [{ target: "page.seo_description", value: "New description" }, { target: "page.app_mode", value: "true" }],
    });
    expect(result).toEqual({
      ok: true,
      saved: true,
      results: [
        { target: "page.seo_description", ok: true, before: "Old", after: "New description", changed: true },
        { target: "page.app_mode", ok: false, problem: "unknown-target" },
      ],
    });
    expect(yDocToPage(doc).seo_description).toBe("New description");
    expect(deps.persist).toHaveBeenCalledWith(PAGE_ID, expect.any(Uint8Array), EPOCH);
    expect(deps.project).toHaveBeenCalledOnce();
  });

  it("does not persist when nothing changed", async () => {
    const deps = handlerDeps(liveDoc());
    const result = await makeDraftEditsHandler(deps)({ pageId: PAGE_ID, token: "t", edits: [{ target: "page.seo_description", value: "Old" }] });
    expect(result).toMatchObject({ ok: true, saved: false });
    expect(deps.persist).not.toHaveBeenCalled();
  });

  it("answers 401 for a refused token without touching the doc", async () => {
    const deps = { ...handlerDeps(liveDoc()), authorizePage: vi.fn(async () => { throw new Error("no"); }) };
    const result = await makeDraftEditsHandler(deps)({ pageId: PAGE_ID, token: "bad", edits: [{ target: "page.title", value: "x" }] });
    expect(result).toEqual({ ok: false, httpStatus: 401, reason: "unauthorized" });
    expect(deps.getDoc).not.toHaveBeenCalled();
  });

  it("answers 429 when the person's budget is spent", async () => {
    const deps = { ...handlerDeps(liveDoc()), limitUser: () => ({ allowed: false, retryAfterSeconds: 9 }) };
    const result = await makeDraftEditsHandler(deps)({ pageId: PAGE_ID, token: "t", edits: [{ target: "page.title", value: "x" }] });
    expect(result).toEqual({ ok: false, httpStatus: 429, reason: "rate-limited", retryAfterSeconds: 9 });
  });

  it("answers 409 when the room generation changed while queued", async () => {
    const deps = { ...handlerDeps(liveDoc()), getActiveAuthorityEpoch: vi.fn(async () => EPOCH + 1) };
    const result = await makeDraftEditsHandler(deps)({ pageId: PAGE_ID, token: "t", edits: [{ target: "page.title", value: "x" }] });
    expect(result).toEqual({ ok: false, httpStatus: 409, reason: "stale-generation" });
  });

  it("answers 500 without details when persisting fails", async () => {
    const deps = { ...handlerDeps(liveDoc()), persist: vi.fn(async () => { throw new Error("db down"); }) };
    const result = await makeDraftEditsHandler(deps)({ pageId: PAGE_ID, token: "t", edits: [{ target: "page.title", value: "New" }] });
    expect(result).toEqual({ ok: false, httpStatus: 500, reason: "draft-edit-failed" });
  });
});

describe("POST /api/draft-edits route", () => {
  const authorize: AuthorizePageFn = async () => ({
    userId: USER_ID, isAdmin: false, accessToken: "t", authorizedAt: Date.now(), pageId: PAGE_ID,
    presence: { id: USER_ID, name: "Editor", color: "#f97316" },
  });

  function request(body: string): IncomingMessage {
    return Object.assign(Readable.from([Buffer.from(body)]), {
      method: "POST",
      url: `${DRAFT_EDITS_PATH}?pageId=${PAGE_ID}`,
      headers: { authorization: "Bearer t" },
      socket: { remoteAddress: "127.0.0.1" },
    }) as unknown as IncomingMessage;
  }

  function response() {
    const out: { status?: number; body?: string } = {};
    const res = {
      writeHead: (status: number) => { out.status = status; },
      end: (body: string) => { out.body = body; },
    } as unknown as ServerResponse;
    return { res, out };
  }

  function onRequest(doc: Y.Doc) {
    const persist = vi.fn<PersistDocumentFn>(async () => {});
    const handler = makeOnRequest({
      authorizePage: authorize,
      getActiveAuthorityEpoch: async () => EPOCH,
      resolveSessionAuthority: async () => ({ authorityEpoch: EPOCH, schemaVersion: 6 }),
      load: async () => Y.encodeStateAsUpdate(doc),
      persist,
      project: vi.fn<FlushProjectFn>(async () => ({ status: "written", version: 2 })),
      allowedOrigins: new Set(),
    });
    const instance = { documents: new Map([[formatCollabRoomName(PAGE_ID, EPOCH), doc]]) } as unknown as Hocuspocus<CollabContext>;
    return { handler, instance, persist };
  }

  it("applies the edits to the live room and answers with the results", async () => {
    const doc = liveDoc();
    const { handler, instance, persist } = onRequest(doc);
    const { res, out } = response();
    await expect(handler({
      request: request(JSON.stringify({ edits: [{ target: "section:s1.description", value: "Mondays: salsa" }] })),
      response: res,
      instance,
    })).rejects.toBeUndefined();
    expect(out.status).toBe(200);
    expect(JSON.parse(out.body ?? "")).toMatchObject({ ok: true, saved: true, results: [{ ok: true, after: "Mondays: salsa" }] });
    expect((yDocToPage(doc).sections as Record<string, unknown>[])[0]?.description).toBe("Mondays: salsa");
    expect(persist).toHaveBeenCalledOnce();
  });

  it("answers 400 for a malformed body", async () => {
    const { handler, instance } = onRequest(liveDoc());
    const { res, out } = response();
    await expect(handler({ request: request("{not json"), response: res, instance })).rejects.toBeUndefined();
    expect(out.status).toBe(400);
    expect(JSON.parse(out.body ?? "")).toEqual({ ok: false, reason: "bad-request" });
  });
});
