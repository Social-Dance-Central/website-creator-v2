import { describe, expect, it } from "vitest";
import {
  applyPending,
  createMemoryManageStore,
  forgetManageDevice,
  isRetryable,
  latestChange,
  loadManageChoice,
  loadOutbox,
  loadScoreOutbox,
  loadSnapshot,
  localAssignError,
  mergeAttendees,
  mergeTickets,
  newOpId,
  pendingOnDevice,
  replaceAttendees,
  saveManageChoice,
  saveOutbox,
  saveScoreOutbox,
  saveSnapshot,
  type ManageData,
  type PendingOp,
  type ScoreOp,
} from "../manage-sync";
import { OrganizerApiError, type Attendee, type Ticket } from "../organizer-api";

const person = (over: Partial<Attendee>): Attendee => ({
  id: "a1", name: "Ana", email: null, ticket_id: null, wristband_id: null, profile_public: false, photo_url: null, bio: null,
  instagram: null, website: null, notes: null, wristband_attached_at: null, updated_at: "2026-11-27T18:00:00Z", ...over,
});
const data = (over: Partial<ManageData> = {}): ManageData => ({
  role: "admin",
  attendees: [person({}), person({ id: "a2", name: "Bea", wristband_id: "ZZZZZZZF" })],
  tickets: [],
  codes: [],
  blocks: [],
  awards: [{ id: 1, attendee_id: "a1", points: 5, reason: null, created_at: "2026-11-27T18:00:00Z" }],
  ...over,
});
const at = "2026-11-27T19:00:00Z";

describe("manage-sync", () => {
  it("applies queued bands, awards and undos on top of the project's answer", () => {
    const ops: PendingOp[] = [
      { id: "1", kind: "assign", at, attendeeId: "a1", wristbandId: "7K3M9QX2" },
      { id: "2", kind: "award", at, attendeeId: "a1", points: 10, reason: "Battle", tempId: -7 },
      { id: "3", kind: "unaward", at, awardId: 1 },
    ];
    const shown = applyPending(data(), ops);
    expect(shown.attendees[0]).toMatchObject({ wristband_id: "7K3M9QX2", wristband_attached_at: at, checked_in_at: at });
    expect(shown.awards).toEqual([{ id: -7, attendee_id: "a1", points: 10, reason: "Battle", created_at: at }]);
    expect(applyPending(data(), [])).toEqual(data());
  });

  it("moves a band off its wearer and blocks a lost one, as the project would", () => {
    const moved = applyPending(data(), [{ id: "1", kind: "assign", at, attendeeId: "a1", wristbandId: "ZZZZZZZF", move: true }]);
    expect(moved.attendees.map((a) => a.wristband_id)).toEqual(["ZZZZZZZF", null]);
    const replaced = applyPending(data(), [{ id: "1", kind: "assign", at, attendeeId: "a2", wristbandId: "7K3M9QX2", replaceReason: "lost" }]);
    expect(replaced.blocks).toEqual([{ wristband_id: "ZZZZZZZF", reason: "lost", attendee_name: "Bea", blocked_at: at }]);
  });

  it("refuses a blocked band or one someone else wears, with the project's errors", () => {
    const blocked = localAssignError(data({ blocks: [{ wristband_id: "7K3M9QX2", reason: "damaged", attendee_name: null, blocked_at: at }] }), "a1", "7K3M9QX2");
    expect(blocked).toMatchObject({ reason: "wristband_blocked", params: { detail: "damaged" } });
    expect(localAssignError(data(), "a1", "ZZZZZZZF")).toMatchObject({ kind: "conflict", reason: "wristband_taken", params: { owner: "Bea" } });
    expect(localAssignError(data(), "a1", "ZZZZZZZF", true)).toBeNull();
    expect(localAssignError(data(), "a2", "ZZZZZZZF")).toBeNull();
  });

  it("keeps the newer row when answers cross, and drops people a full list no longer has", () => {
    const fresh = person({ id: "a2", name: "Bea", wristband_id: null, updated_at: "2026-11-27T19:00:00Z" });
    const stale = person({ id: "a2", name: "Bea", wristband_id: "OLD", updated_at: "2026-11-27T17:00:00Z" });
    const list = mergeAttendees(data().attendees, [fresh]);
    expect(list.find((a) => a.id === "a2")?.wristband_id).toBeNull();
    expect(mergeAttendees(list, [stale]).find((a) => a.id === "a2")?.wristband_id).toBeNull();
    expect(mergeAttendees([], [person({ id: "z", name: "Zoe" }), person({ id: "b", name: "Bob" })]).map((a) => a.name)).toEqual(["Bob", "Zoe"]);
    expect(replaceAttendees(list, [stale]).map((a) => [a.id, a.wristband_id])).toEqual([["a2", null]]);
    expect(latestChange(list)).toBe("2026-11-27T19:00:00Z");
    expect(latestChange([])).toBeNull();
  });

  it("merges changed tickets and starts the next poll from the newest one", () => {
    const t = (id: string, status: "valid" | "void", updated_at?: string) => ({ id, status, ...(updated_at ? { updated_at } : {}) }) as unknown as Ticket;
    const merged = mergeTickets([t("t1", "valid"), t("t2", "valid")], [t("t2", "void", "2026-11-27T18:00:00Z"), t("t3", "valid", "2026-11-27T18:01:00Z")]);
    expect(merged.map((x) => [x.id, x.status])).toEqual([["t1", "valid"], ["t2", "void"], ["t3", "valid"]]);
    // A ticket kept by an older build has no `updated_at`: skipped.
    expect(latestChange(merged)).toBe("2026-11-27T18:01:00Z");
    expect(latestChange([t("t1", "valid")])).toBeNull();
  });

  it("retries only what may work later", () => {
    expect(isRetryable(new OrganizerApiError("network", 0, "x"))).toBe(true);
    expect(isRetryable(new OrganizerApiError("auth", 401, "x"))).toBe(true);
    expect(isRetryable(new OrganizerApiError("server", 503, "x", "PGRST001"))).toBe(true);
    expect(isRetryable(new OrganizerApiError("server", 500, "timeout", "57014"))).toBe(true);
    expect(isRetryable(new OrganizerApiError("server", 429, "x"))).toBe(true);
    expect(isRetryable(new Error("boom"))).toBe(true);
    expect(isRetryable(new OrganizerApiError("server", 500, "limit", "54000"))).toBe(false);
    expect(isRetryable(new OrganizerApiError("conflict", 409, "x", "23505"))).toBe(false);
    expect(isRetryable(new OrganizerApiError("invalid", 400, "x", "22023"))).toBe(false);
  });

  it("keeps the list per organizer and project, and the queue until sign-out", () => {
    const store = createMemoryManageStore();
    saveSnapshot(store, "https://p.test", "org@fest.test", data(), at);
    expect(loadSnapshot(store, "https://p.test", "org@fest.test")).toEqual({ data: data(), savedAt: at });
    expect(loadSnapshot(store, "https://p.test", "other@fest.test")).toBeNull();
    expect(loadSnapshot(store, "https://q.test", "org@fest.test")).toBeNull();
    store.write("sdc-manage-snapshot:https://bad.test", "{not json");
    expect(loadSnapshot(store, "https://bad.test", "org@fest.test")).toBeNull();
    const op: PendingOp = { id: newOpId(), kind: "unaward", at, awardId: 1 };
    expect(op.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    saveOutbox(store, "https://p.test", [op]);
    expect(loadOutbox(store, "https://p.test")).toEqual([op]);
    forgetManageDevice(store, "https://p.test");
    expect(loadOutbox(store, "https://p.test")).toEqual([]);
    expect(loadSnapshot(store, "https://p.test", "org@fest.test")).toBeNull();
  });

  it("reads a snapshot from before schema 21: staff is door", () => {
    const store = createMemoryManageStore();
    saveSnapshot(store, "https://p.test", "door@fest.test", data(), at);
    const kept = JSON.parse(store.read("sdc-manage-snapshot:https://p.test") ?? "{}") as Record<string, unknown>;
    store.write("sdc-manage-snapshot:https://p.test", JSON.stringify({ ...kept, role: "staff" }));
    expect(loadSnapshot(store, "https://p.test", "door@fest.test")?.data.role).toBe("door");
    store.write("sdc-manage-snapshot:https://p.test", JSON.stringify({ ...kept, role: "owner" }));
    expect(loadSnapshot(store, "https://p.test", "door@fest.test")).toBeNull();
  });

  it("keeps the points scans and the small choices until sign-out", () => {
    const store = createMemoryManageStore();
    const scan: ScoreOp = { id: newOpId(), kind: "event", at, code: "SC0RE001", eventId: "e1", eventName: "Battle" };
    saveScoreOutbox(store, "https://p.test", [scan]);
    saveOutbox(store, "https://p.test", [{ id: newOpId(), kind: "unaward", at, awardId: 1 }]);
    expect(loadScoreOutbox(store, "https://p.test")).toEqual([scan]);
    expect(pendingOnDevice(store, "https://p.test")).toBe(2);
    saveManageChoice(store, "https://p.test", "view", "door");
    saveManageChoice(store, "https://p.test", "score-place", { kind: "event", eventId: "e1" });
    expect(loadManageChoice(store, "https://p.test", "view")).toBe("door");
    saveManageChoice(store, "https://p.test", "view", null);
    expect(loadManageChoice(store, "https://p.test", "view")).toBeNull();
    forgetManageDevice(store, "https://p.test");
    expect(pendingOnDevice(store, "https://p.test")).toBe(0);
    expect(loadManageChoice(store, "https://p.test", "score-place")).toBeNull();
  });
});
