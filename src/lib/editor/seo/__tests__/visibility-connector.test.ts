import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeReport } from "./fixtures";

const { rpc, from, getSession } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), getSession: vi.fn() }));
vi.mock("@/lib/supabase/client", () => ({ getSupabaseClient: () => ({ rpc, from, auth: { getSession } }) }));

import { connectorUrl, fetchVisibilityCheck, isConnectorAvailable, requestVisibilityCheck, shapeStoredCheck } from "../visibility-connector";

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

  it("stores a check through the database function that stamps the time", async () => {
    rpc.mockResolvedValue({ data: "2026-12-07T09:00:00Z", error: null });
    await requestVisibilityCheck("page-1", "https://estudioritmo.example", "Run these searches…", "check-1");
    expect(rpc).toHaveBeenCalledWith("request_page_visibility_check", {
      p_page_id: "page-1",
      p_site: "https://estudioritmo.example",
      p_prompt: "Run these searches…",
      p_request_id: "check-1",
    });
  });

  it("fails loudly when the check cannot be stored", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "new row violates row-level security policy" } });
    await expect(requestVisibilityCheck("page-1", "https://x.example", "…", "check-1")).rejects.toThrow("row-level security");
  });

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

  it("knows the connector is on only when this editor serves its discovery document", async () => {
    const answer = (ok: boolean, type: string, body: unknown) => ({
      ok,
      headers: { get: (name: string) => (name.toLowerCase() === "content-type" ? type : null) },
      json: () => Promise.resolve(body),
    });
    const fetchMock = vi.fn().mockResolvedValue(answer(true, "application/json; charset=utf-8", { resource: "https://editor.example/mcp" }));
    vi.stubGlobal("fetch", fetchMock);
    try {
      expect(await isConnectorAvailable()).toBe(true);
      expect(fetchMock).toHaveBeenCalledWith("/.well-known/oauth-protected-resource/mcp", expect.anything());
      // With the connector off the server answers with the editor's own page: 200, but HTML.
      fetchMock.mockResolvedValue(answer(true, "text/html; charset=utf-8", "<!doctype html>"));
      expect(await isConnectorAvailable()).toBe(false);
      fetchMock.mockResolvedValue(answer(true, "application/json", { resource: "https://editor.example/other" }));
      expect(await isConnectorAvailable()).toBe(false);
      fetchMock.mockResolvedValue(answer(false, "application/json", {}));
      expect(await isConnectorAvailable()).toBe(false);
      fetchMock.mockRejectedValue(new Error("offline"));
      expect(await isConnectorAvailable()).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("gives the connector's address on this editor", () => {
    expect(connectorUrl()).toBe(`${window.location.origin}/mcp`);
  });
});
