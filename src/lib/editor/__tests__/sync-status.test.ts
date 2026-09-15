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
});
