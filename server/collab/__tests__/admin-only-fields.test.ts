import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  ADMIN_FIELD_REVERT_ORIGIN,
  AUTHORITY_REPAIR_ORIGIN,
  guardAdminOnlyFields,
} from "../admin-only-fields.js";

const fromConnection = (isAdmin: boolean) => ({
  source: "connection",
  connection: { context: { isAdmin, userId: "u1", pageId: "p1" } },
});

/** A server doc with the guard on, seeded with `app_mode: true` and a title. */
function serverDoc() {
  const doc = new Y.Doc();
  doc.getMap("meta").set("app_mode", true);
  doc.getMap("meta").set("title", "Festival");
  guardAdminOnlyFields(doc);
  return doc;
}

/** Apply a client's edit to the server doc the way Hocuspocus does (connection origin). */
function clientEdit(server: Y.Doc, origin: unknown, edit: (meta: Y.Map<unknown>) => void) {
  const client = new Y.Doc();
  Y.applyUpdate(client, Y.encodeStateAsUpdate(server));
  const before = Y.encodeStateVector(client);
  client.transact(() => { edit(client.getMap("meta")); });
  Y.applyUpdate(server, Y.encodeStateAsUpdate(client, before), origin);
}

describe("guardAdminOnlyFields", () => {
  it("reverts a non-admin's change, addition and deletion of admin-only fields", () => {
    const doc = serverDoc();
    clientEdit(doc, fromConnection(false), (meta) => {
      meta.set("app_mode", false);
      meta.set("app_teams", true);
    });
    expect(doc.getMap("meta").get("app_mode")).toBe(true);
    expect(doc.getMap("meta").has("app_teams")).toBe(false);

    clientEdit(doc, fromConnection(false), (meta) => { meta.delete("app_mode"); });
    expect(doc.getMap("meta").get("app_mode")).toBe(true);
  });

  it("keeps the non-admin's other edits in the same update", () => {
    const doc = serverDoc();
    clientEdit(doc, fromConnection(false), (meta) => {
      meta.set("title", "Renamed");
      meta.set("app_my_schedule", false);
    });
    expect(doc.getMap("meta").get("title")).toBe("Renamed");
    expect(doc.getMap("meta").has("app_my_schedule")).toBe(false);
  });

  it("reverts a non-admin repointing the published app address, and lets an admin set it (SEC-APP-2)", () => {
    const doc = serverDoc();
    clientEdit(doc, fromConnection(true), (meta) => { meta.set("app_published_url", "https://social.festival.test"); });
    expect(doc.getMap("meta").get("app_published_url")).toBe("https://social.festival.test");

    clientEdit(doc, fromConnection(false), (meta) => { meta.set("app_published_url", "https://evil.test"); });
    expect(doc.getMap("meta").get("app_published_url")).toBe("https://social.festival.test");
    clientEdit(doc, fromConnection(false), (meta) => { meta.delete("app_published_url"); });
    expect(doc.getMap("meta").get("app_published_url")).toBe("https://social.festival.test");
  });

  it("lets admins change them", () => {
    const doc = serverDoc();
    clientEdit(doc, fromConnection(true), (meta) => {
      meta.set("app_mode", false);
      meta.set("app_teams", true);
    });
    expect(doc.getMap("meta").get("app_mode")).toBe(false);
    expect(doc.getMap("meta").get("app_teams")).toBe(true);
  });

  it("fails closed for a connection without an admin flag, and ignores server-side changes", () => {
    const doc = serverDoc();
    clientEdit(doc, { source: "connection", connection: {} }, (meta) => { meta.set("app_mode", false); });
    expect(doc.getMap("meta").get("app_mode")).toBe(true);

    doc.transact(() => { doc.getMap("meta").set("app_mode", false); }, { source: "local" });
    expect(doc.getMap("meta").get("app_mode")).toBe(false);
  });

  it("fails closed for any origin it does not recognise as the server (SEC-PUB-5)", () => {
    // Shapes a Hocuspocus upgrade could plausibly produce, or a stray server write
    // without an origin: none is a known server origin, so the change is reverted.
    const unknownOrigins: unknown[] = [
      null,
      undefined,
      "some-client",
      { source: "socket", connection: { context: { isAdmin: true } } },
      { type: "connection", connection: { context: { isAdmin: false } } },
      { connection: { context: { isAdmin: false } } },
      { source: "connection", conn: { context: { isAdmin: true } } },
      { source: "connection", connection: null },
    ];
    for (const origin of unknownOrigins) {
      const doc = serverDoc();
      clientEdit(doc, origin, (meta) => {
        meta.set("app_mode", false);
        meta.set("app_backend_url", "https://attacker.supabase.co");
        meta.set("title", "Kept");
      });
      expect(doc.getMap("meta").get("app_mode"), JSON.stringify(origin)).toBe(true);
      expect(doc.getMap("meta").has("app_backend_url"), JSON.stringify(origin)).toBe(false);
      expect(doc.getMap("meta").get("title"), JSON.stringify(origin)).toBe("Kept");
    }
  });

  it("trusts the known server origins: local/direct connections, its own revert and the authority repair", () => {
    const serverOrigins: unknown[] = [
      { source: "local" },
      { source: "local", context: { userId: "u1", isAdmin: false } },
      ADMIN_FIELD_REVERT_ORIGIN,
      AUTHORITY_REPAIR_ORIGIN,
    ];
    for (const origin of serverOrigins) {
      const doc = serverDoc();
      doc.transact(() => {
        doc.getMap("meta").set("app_mode", false);
        doc.getMap("meta").set("app_teams", true);
      }, origin);
      expect(doc.getMap("meta").get("app_mode"), JSON.stringify(origin)).toBe(false);
      expect(doc.getMap("meta").get("app_teams"), JSON.stringify(origin)).toBe(true);
    }
  });

  it("syncs the revert back to the client", () => {
    const doc = serverDoc();
    const client = new Y.Doc();
    Y.applyUpdate(client, Y.encodeStateAsUpdate(doc));
    const before = Y.encodeStateVector(client);
    client.getMap("meta").set("app_mode", false);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(client, before), fromConnection(false));
    Y.applyUpdate(client, Y.encodeStateAsUpdate(doc, Y.encodeStateVector(client)));
    expect(client.getMap("meta").get("app_mode")).toBe(true);
  });
});
