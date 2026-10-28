import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { guardAdminOnlyFields } from "../admin-only-fields.js";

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
