/**
 * @file sync-status.test.ts
 * @description The pure collab-signals → sync-indicator view mapping used by the
 * collab-mode (C4c/e/f) toolbar indicator + status strip.
 */
import { describe, it, expect } from "vitest";
import { syncStatusView } from "../sync-status";

describe("syncStatusView", () => {
  it("synced + healthy + connected + no pending → 'Autosaved'", () => {
    expect(syncStatusView({ status: "synced" })).toEqual({ label: "Autosaved", tone: "synced" });
  });

  it("connecting → 'Saving…' (pre-first-sync fallback under the loading screen)", () => {
    expect(syncStatusView({ status: "connecting" })).toEqual({ label: "Saving…", tone: "syncing" });
  });

  it("idle → 'Saving…'", () => {
    expect(syncStatusView({ status: "idle" })).toEqual({ label: "Saving…", tone: "syncing" });
  });

  it("error (auth/authorization rejected) → 'Offline — reconnecting'", () => {
    expect(syncStatusView({ status: "error" })).toEqual({
      label: "Offline — reconnecting",
      tone: "offline",
    });
  });

  it("synced + saveHealth 'error' → 'Not saved — retrying' (stale server rows)", () => {
    expect(syncStatusView({ status: "synced", saveHealth: "error" })).toEqual({
      label: "Not saved — retrying",
      tone: "error",
    });
  });

  it("synced but socket dropped after first sync → 'Offline — reconnecting'", () => {
    expect(syncStatusView({ status: "synced", connection: "disconnected" })).toEqual({
      label: "Offline — reconnecting",
      tone: "offline",
    });
    expect(syncStatusView({ status: "synced", connection: "connecting" })).toEqual({
      label: "Offline — reconnecting",
      tone: "offline",
    });
  });

  it("synced + connected + pending local edits → 'Saving…'", () => {
    expect(syncStatusView({ status: "synced", connection: "connected", pendingChanges: 3 })).toEqual({
      label: "Saving…",
      tone: "syncing",
    });
  });

  it("PRIORITY: a save-health error beats an offline drop and pending edits", () => {
    expect(
      syncStatusView({
        status: "synced",
        saveHealth: "error",
        connection: "disconnected",
        pendingChanges: 5,
      }),
    ).toEqual({ label: "Not saved — retrying", tone: "error" });
  });

  it("PRIORITY: an offline drop beats pending edits", () => {
    expect(
      syncStatusView({ status: "synced", connection: "disconnected", pendingChanges: 5 }),
    ).toEqual({ label: "Offline — reconnecting", tone: "offline" });
  });

  it("defaults (connection 'connected', pending 0, health 'ok') resolve to 'Autosaved'", () => {
    expect(syncStatusView({ status: "synced", pendingChanges: 0 })).toEqual({
      label: "Autosaved",
      tone: "synced",
    });
  });
});
