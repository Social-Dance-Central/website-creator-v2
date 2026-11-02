// @vitest-environment node
/**
 * The structured JSON <-> Yjs reconciler in server/shared/page-ydoc.ts. The contract under test:
 * after any `syncStructuredMap` / `setStructuredMapValue`, `yValueToJson` returns exactly the JSON
 * that was written (whatever the previous shape was), and unrelated fields are not rewritten so
 * independent peers merge instead of overwriting each other.
 */
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  setStructuredMapValue,
  structuredArrayToYArray,
  structuredRecordToYMap,
  syncStructuredMap,
  yValueToJson,
} from "../page-ydoc.js";

/** An integrated root map (detached Y types cannot be read or reconciled). */
function rootMap(doc = new Y.Doc()): Y.Map<unknown> {
  return doc.getMap("root");
}

/** Write `next` over whatever the map holds and read it back as plain JSON. */
function roundTrip(map: Y.Map<unknown>, next: Record<string, unknown>): unknown {
  syncStructuredMap(map, next);
  return yValueToJson(map);
}

/** Replicate state both ways, like two peers exchanging updates. */
function merge(a: Y.Doc, b: Y.Doc): void {
  const ua = Y.encodeStateAsUpdate(a);
  const ub = Y.encodeStateAsUpdate(b);
  Y.applyUpdate(a, ub);
  Y.applyUpdate(b, ua);
}

describe("syncStructuredMap: round trip", () => {
  it("writes nested records, arrays and scalars and reads them back unchanged", () => {
    const value = {
      title: "Fest",
      flags: { a: true, b: null, n: 3 },
      links: [{ id: "l1", url: "https://x.test", tags: ["a", "b"] }, { id: "l2", url: "https://y.test", tags: [] }],
      names: ["ana", "bea"],
      matrix: [[1, 2], [3]],
    };
    expect(roundTrip(rootMap(), value)).toEqual(value);
  });

  it("drops keys that disappeared or became undefined", () => {
    const map = rootMap();
    roundTrip(map, { a: 1, b: { c: 2 }, d: [1] });
    expect(roundTrip(map, { a: 1, b: undefined, e: undefined })).toEqual({ a: 1 });
  });

  it("replaces a value whose kind changed (scalar <-> record <-> array)", () => {
    const map = rootMap();
    roundTrip(map, { v: 1 });
    expect(roundTrip(map, { v: { k: "x" } })).toEqual({ v: { k: "x" } });
    expect(roundTrip(map, { v: ["p", "q"] })).toEqual({ v: ["p", "q"] });
    expect(roundTrip(map, { v: 2 })).toEqual({ v: 2 });
  });

  it("does not rewrite leaves that did not change", () => {
    const doc = new Y.Doc();
    const map = rootMap(doc);
    roundTrip(map, { a: "same", nested: { x: 1 } });
    let operations = 0;
    doc.on("update", () => { operations += 1; });
    syncStructuredMap(map, { a: "same", nested: { x: 1 } });
    expect(operations).toBe(0);
    syncStructuredMap(map, { a: "same", nested: { x: 2 } });
    expect(operations).toBe(1);
  });
});

describe("record lists (items with stable ids)", () => {
  const item = (id: string, extra: Record<string, unknown> = {}) => ({ id, ...extra });

  it("handles insert, delete, reorder and in-place edit in one pass", () => {
    const map = rootMap();
    roundTrip(map, { items: [item("a", { v: 1 }), item("b", { v: 2 }), item("c", { v: 3 })] });
    const next = [item("c", { v: 3 }), item("a", { v: 10 }), item("d", { v: 4 })];
    expect(roundTrip(map, { items: next })).toEqual({ items: next });
  });

  it("keeps the same Y.Map for an item that only moved (identity preserved for concurrent edits)", () => {
    const map = rootMap();
    roundTrip(map, { items: [item("a"), item("b")] });
    const before = (map.get("items") as Y.Array<Y.Map<unknown>>).toArray().find((m) => m.get("id") === "a");
    roundTrip(map, { items: [item("b"), item("a")] });
    const after = (map.get("items") as Y.Array<Y.Map<unknown>>).toArray().find((m) => m.get("id") === "a");
    expect(after).toBe(before);
  });

  it("falls back to positional lists when ids are missing or duplicated", () => {
    const map = rootMap();
    const dup = [{ id: "x", n: 1 }, { id: "x", n: 2 }];
    expect(roundTrip(map, { rows: dup })).toEqual({ rows: dup });
    const noId = [{ n: 1 }, { n: 2 }, { n: 3 }];
    expect(roundTrip(map, { rows: noId })).toEqual({ rows: noId });
    expect(roundTrip(map, { rows: [{ n: 9 }] })).toEqual({ rows: [{ n: 9 }] });
    expect(roundTrip(map, { rows: [{ n: 9 }, [1, 2], "s"] })).toEqual({ rows: [{ n: 9 }, [1, 2], "s"] });
  });
});

describe("scalar lists", () => {
  it("round-trips reorder, edit, append and delete", () => {
    const map = rootMap();
    roundTrip(map, { tags: ["a", "b", "c"] });
    expect(roundTrip(map, { tags: ["c", "a", "b"] })).toEqual({ tags: ["c", "a", "b"] });
    expect(roundTrip(map, { tags: ["c", "A", "b"] })).toEqual({ tags: ["c", "A", "b"] });
    expect(roundTrip(map, { tags: ["c", "A", "b", "d"] })).toEqual({ tags: ["c", "A", "b", "d"] });
    expect(roundTrip(map, { tags: ["A"] })).toEqual({ tags: ["A"] });
    expect(roundTrip(map, { tags: [] })).toEqual({ tags: [] });
  });

  it("keeps duplicate values distinct", () => {
    const map = rootMap();
    roundTrip(map, { tags: ["x", "x", "y"] });
    expect(roundTrip(map, { tags: ["x", "y"] })).toEqual({ tags: ["x", "y"] });
    expect(roundTrip(map, { tags: ["x", "x", "x", "y"] })).toEqual({ tags: ["x", "x", "x", "y"] });
  });

  it("honours the identity sidecar so deleting one of two equal values removes the right one", () => {
    const map = rootMap();
    roundTrip(map, { tags: ["x", "y", "x"] });
    const wrappers = () => (map.get("tags") as Y.Array<Y.Map<unknown>>).toArray();
    const idOf = (m: Y.Map<unknown>) => m.get("__collab_primitive_id") as string;
    const [first, , last] = wrappers();
    if (!first || !last) throw new Error("expected three wrappers");
    const lastId = idOf(last);
    // The editor removes the FIRST "x" and hands back the ids of the survivors on the hidden sidecar.
    const survivors = ["y", "x"];
    Object.defineProperty(survivors, Symbol.for("website-creator.collab-primitive-identities"), {
      value: [idOf(wrappers()[1] as Y.Map<unknown>), lastId],
    });
    syncStructuredMap(map, { tags: survivors });
    expect(yValueToJson(map)).toEqual({ tags: ["y", "x"] });
    expect(wrappers().map(idOf)).toContain(lastId);
    expect(wrappers().map(idOf)).not.toContain(idOf(first));
  });

  it("upgrades a legacy raw-value array in place", () => {
    const doc = new Y.Doc();
    const map = rootMap(doc);
    map.set("legacy", Y.Array.from(["one", "two"]));
    expect(roundTrip(map, { legacy: ["one", "two", "three"] })).toEqual({ legacy: ["one", "two", "three"] });
    expect(roundTrip(map, { legacy: ["two"] })).toEqual({ legacy: ["two"] });
  });
});

describe("setStructuredMapValue", () => {
  it("deletes on undefined and routes arrays, records and scalars", () => {
    const map = rootMap();
    setStructuredMapValue(map, "a", [{ id: "1", v: 1 }]);
    setStructuredMapValue(map, "b", { x: { y: 1 } });
    setStructuredMapValue(map, "c", "text");
    expect(yValueToJson(map)).toEqual({ a: [{ id: "1", v: 1 }], b: { x: { y: 1 } }, c: "text" });

    setStructuredMapValue(map, "a", [{ id: "1", v: 2 }, { id: "2", v: 3 }]);
    setStructuredMapValue(map, "b", { x: { y: 2 } });
    setStructuredMapValue(map, "c", "other");
    expect(yValueToJson(map)).toEqual({ a: [{ id: "1", v: 2 }, { id: "2", v: 3 }], b: { x: { y: 2 } }, c: "other" });

    setStructuredMapValue(map, "a", undefined);
    expect(yValueToJson(map)).toEqual({ b: { x: { y: 2 } }, c: "other" });
  });

  it("is a no-op for an equal object-ish scalar", () => {
    const doc = new Y.Doc();
    const map = rootMap(doc);
    setStructuredMapValue(map, "k", null);
    let updates = 0;
    doc.on("update", () => { updates += 1; });
    setStructuredMapValue(map, "k", null);
    expect(updates).toBe(0);
  });
});

describe("detached builders", () => {
  it("structuredRecordToYMap skips undefined and structuredArrayToYArray tags order", () => {
    const doc = new Y.Doc();
    const root = rootMap(doc);
    root.set("rec", structuredRecordToYMap({ a: 1, b: undefined, c: { d: [1, 2] } }));
    root.set("arr", structuredArrayToYArray([{ id: "z" }, { id: "y" }]));
    expect(yValueToJson(root)).toEqual({ rec: { a: 1, c: { d: [1, 2] } }, arr: [{ id: "z" }, { id: "y" }] });
  });
});

describe("concurrent peers", () => {
  it("merges edits to different fields of the same item without overwriting either", () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    syncStructuredMap(a.getMap("root"), { items: [{ id: "i1", title: "T", body: "B" }] });
    merge(a, b);
    syncStructuredMap(a.getMap("root"), { items: [{ id: "i1", title: "T2", body: "B" }] });
    syncStructuredMap(b.getMap("root"), { items: [{ id: "i1", title: "T", body: "B2" }] });
    merge(a, b);
    expect(yValueToJson(a.getMap("root"))).toEqual({ items: [{ id: "i1", title: "T2", body: "B2" }] });
    expect(yValueToJson(b.getMap("root"))).toEqual(yValueToJson(a.getMap("root")));
  });

  it("merges an insert on one peer with an edit on another", () => {
    const a = new Y.Doc();
    const b = new Y.Doc();
    syncStructuredMap(a.getMap("root"), { items: [{ id: "i1", v: 1 }] });
    merge(a, b);
    syncStructuredMap(a.getMap("root"), { items: [{ id: "i1", v: 1 }, { id: "i2", v: 2 }] });
    syncStructuredMap(b.getMap("root"), { items: [{ id: "i1", v: 5 }] });
    merge(a, b);
    const merged = yValueToJson(a.getMap("root")) as { items: { id: string; v: number }[] };
    expect(merged.items.map((i) => i.id).sort()).toEqual(["i1", "i2"]);
    expect(merged.items.find((i) => i.id === "i1")?.v).toBe(5);
    expect(yValueToJson(b.getMap("root"))).toEqual(merged);
  });
});
