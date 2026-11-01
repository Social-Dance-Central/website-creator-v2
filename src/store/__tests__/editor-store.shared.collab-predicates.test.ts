import { describe, expect, it } from "vitest";
import { hasUnsyncedCollabChanges, isCollabPublishReady, type CollabState } from "../editor-store.shared";

const ready: Pick<CollabState, "status" | "synced" | "connection" | "pendingChanges" | "saveHealth" | "authorityEpoch"> = {
  status: "synced",
  synced: true,
  connection: "connected",
  pendingChanges: 0,
  saveHealth: "ok",
  authorityEpoch: 4,
};
const asState = (patch: Partial<typeof ready>): CollabState => ({ ...ready, ...patch }) as CollabState;

describe("hasUnsyncedCollabChanges", () => {
  it("is false for a flushed, healthy doc", () => {
    expect(hasUnsyncedCollabChanges({ pendingChanges: 0, saveHealth: "ok" })).toBe(false);
  });

  it("is true while local edits are unacknowledged", () => {
    expect(hasUnsyncedCollabChanges({ pendingChanges: 1, saveHealth: "ok" })).toBe(true);
    expect(hasUnsyncedCollabChanges({ pendingChanges: 7, saveHealth: "ok" })).toBe(true);
  });

  it("is true when the server reports a failing persist, even with nothing pending", () => {
    expect(hasUnsyncedCollabChanges({ pendingChanges: 0, saveHealth: "error" })).toBe(true);
  });
});

describe("isCollabPublishReady", () => {
  it("requires every predicate", () => {
    expect(isCollabPublishReady(asState({}), 4)).toBe(true);
    expect(isCollabPublishReady(asState({ status: "connecting" }), 4)).toBe(false);
    expect(isCollabPublishReady(asState({ synced: false }), 4)).toBe(false);
    expect(isCollabPublishReady(asState({ connection: "disconnected" }), 4)).toBe(false);
    expect(isCollabPublishReady(asState({ pendingChanges: 1 }), 4)).toBe(false);
    expect(isCollabPublishReady(asState({ saveHealth: "error" }), 4)).toBe(false);
    expect(isCollabPublishReady(asState({}), 5)).toBe(false);
    expect(isCollabPublishReady(asState({ authorityEpoch: null }), 4)).toBe(false);
  });

  it("never reports ready while the unsaved guard would still warn (the two signals cannot drift)", () => {
    for (const pendingChanges of [0, 1, 3]) {
      for (const saveHealth of ["ok", "error"] as const) {
        const state = asState({ pendingChanges, saveHealth });
        if (isCollabPublishReady(state, 4)) expect(hasUnsyncedCollabChanges(state)).toBe(false);
      }
    }
  });
});
