/**
 * @file sync-status.test.ts
 * @description The pure `CollabStatus` → sync-indicator view mapping used by the
 * collab-mode (C4c) toolbar indicator + status strip.
 */
import { describe, it, expect } from "vitest";
import { syncStatusView } from "../sync-status";

describe("syncStatusView", () => {
  it("maps synced → 'Synced'", () => {
    expect(syncStatusView("synced")).toEqual({ label: "Synced", tone: "synced" });
  });

  it("maps connecting → 'Saving…'", () => {
    expect(syncStatusView("connecting")).toEqual({ label: "Saving…", tone: "syncing" });
  });

  it("maps idle → 'Saving…'", () => {
    expect(syncStatusView("idle")).toEqual({ label: "Saving…", tone: "syncing" });
  });

  it("maps error → 'Offline — reconnecting'", () => {
    expect(syncStatusView("error")).toEqual({ label: "Offline — reconnecting", tone: "offline" });
  });

  it("defaults to healthy when saveHealth is omitted", () => {
    expect(syncStatusView("synced")).toEqual({ label: "Synced", tone: "synced" });
  });

  it("synced + saveHealth 'error' → 'Not saved — retrying' (surfaces stale server rows)", () => {
    expect(syncStatusView("synced", "error")).toEqual({
      label: "Not saved — retrying",
      tone: "error",
    });
  });

  it("synced + saveHealth 'ok' → 'Synced'", () => {
    expect(syncStatusView("synced", "ok")).toEqual({ label: "Synced", tone: "synced" });
  });

  it("connection state dominates: a stale saveHealth is NOT shown while offline", () => {
    // Nothing can save while disconnected, so the connection message wins.
    expect(syncStatusView("error", "error")).toEqual({
      label: "Offline — reconnecting",
      tone: "offline",
    });
  });

  it("connection state dominates: saveHealth 'error' is not shown while connecting", () => {
    expect(syncStatusView("connecting", "error")).toEqual({ label: "Saving…", tone: "syncing" });
  });
});
