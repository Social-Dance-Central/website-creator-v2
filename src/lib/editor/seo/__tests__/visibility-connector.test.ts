import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeReport } from "./fixtures";

const { from, getSession } = vi.hoisted(() => ({ from: vi.fn(), getSession: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ getSupabaseClient: () => ({ from, auth: { getSession } }) }));

import { connectorUrl, fetchVisibilityCheck, shapeStoredCheck } from "../visibility-connector";

const ME = "user-1";
const mine = (row: Record<string, unknown>) => ({ requested_by: ME, ...row });

describe("shapeStoredCheck", () => {
  it("is waiting until an answer is stored", () => {
    expect(shapeStoredCheck(mine({ requested_at: "2026-12-07T09:00:00Z", answered_at: null, report: null }), ME)).toEqual({
      requestedAt: "2026-12-07T09:00:00Z",
      answeredAt: null,
      report: null,
      waiting: true,
      pickedUpAt: null,
    });
  });

  it("carries the answer once it is newer than the request", () => {
    const check = shapeStoredCheck(mine({ requested_at: "2026-12-07T09:00:00Z", answered_at: "2026-12-07T09:04:00Z", report: makeReport() }), ME);
    expect(check).toMatchObject({ waiting: false, answeredAt: "2026-12-07T09:04:00Z" });
    expect(check?.report).toEqual(makeReport());
  });

  it("is waiting again when the check was asked again after its last answer, and keeps that answer", () => {
    const check = shapeStoredCheck(mine({ requested_at: "2026-12-07T10:00:00Z", answered_at: "2026-12-07T09:04:00Z", report: makeReport() }), ME);
    expect(check?.waiting).toBe(true);
    expect(check?.report?.summary).toBe(makeReport().summary);
  });

  it("does not wait for a check another editor of the page asked for, but still carries the last answer", () => {
    const theirs = { requested_by: "user-2", requested_at: "2026-12-07T10:00:00Z", answered_at: "2026-12-07T09:04:00Z", report: makeReport() };
    expect(shapeStoredCheck(theirs, ME)).toMatchObject({ waiting: false, answeredAt: "2026-12-07T09:04:00Z" });
    expect(shapeStoredCheck(theirs, ME)?.report).toEqual(makeReport());
    expect(shapeStoredCheck({ ...theirs, answered_at: null, report: null }, ME)?.waiting).toBe(false);
  });

  it("waits for nothing when nobody is signed in, or when the check's author is gone", () => {
    const row = { requested_at: "2026-12-07T09:00:00Z", answered_at: null, report: null };
    expect(shapeStoredCheck(mine(row), null)?.waiting).toBe(false);
    expect(shapeStoredCheck({ ...row, requested_by: null }, null)?.waiting).toBe(false);
    expect(shapeStoredCheck({ ...row, requested_by: null }, ME)?.waiting).toBe(false);
  });

  it("drops a stored answer that is not a valid result", () => {
    const check = shapeStoredCheck(mine({ requested_at: "2026-12-07T09:00:00Z", answered_at: "2026-12-07T09:04:00Z", report: { schema: "other" } }), ME);
    expect(check).toMatchObject({ waiting: false, report: null });
  });

  it("is null for anything that is not a check row", () => {
    expect(shapeStoredCheck(null, ME)).toBeNull();
    expect(shapeStoredCheck("row", ME)).toBeNull();
    expect(shapeStoredCheck({ requested_at: "not a time" }, ME)).toBeNull();
  });
});

describe("the editor's calls", () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it("reads the page's check, and nothing when none was prepared", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: { requested_at: "2026-12-07T09:00:00Z", answered_at: null, report: null, requested_by: ME }, error: null });
    const eq = vi.fn(() => ({ maybeSingle }));
    const select = vi.fn(() => ({ eq }));
    from.mockReturnValue({ select });
    getSession.mockResolvedValue({ data: { session: { user: { id: ME } } } });

    expect(await fetchVisibilityCheck("page-1")).toMatchObject({ waiting: true });
    expect(from).toHaveBeenCalledWith("page_visibility_checks");
    expect(select).toHaveBeenCalledWith("requested_at, answered_at, report, requested_by, picked_up_at");
    expect(eq).toHaveBeenCalledWith("page_id", "page-1");

    // The same row for another signed-in person, and with nobody signed in: theirs to run, not ours.
    getSession.mockResolvedValue({ data: { session: { user: { id: "user-2" } } } });
    expect(await fetchVisibilityCheck("page-1")).toMatchObject({ waiting: false });
    getSession.mockResolvedValue({ data: { session: null } });
    expect(await fetchVisibilityCheck("page-1")).toMatchObject({ waiting: false });
    getSession.mockResolvedValue({ data: { session: { user: { id: ME } } } });

    maybeSingle.mockResolvedValue({ data: null, error: null });
    expect(await fetchVisibilityCheck("page-1")).toBeNull();

    maybeSingle.mockResolvedValue({ data: null, error: { message: "timeout" } });
    await expect(fetchVisibilityCheck("page-1")).rejects.toThrow("timeout");
  });

  it("gives the connector's address on this editor", () => {
    expect(connectorUrl()).toBe(`${window.location.origin}/mcp`);
  });
});
