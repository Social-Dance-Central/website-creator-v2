// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request, Response } from "express";
const { rpc, abortSignal } = vi.hoisted(() => ({ rpc: vi.fn(), abortSignal: vi.fn() }));
vi.mock("../../config/env.js", () => ({ env: { VITE_SUPABASE_URL: "https://example.test", VITE_SUPABASE_PUBLISHABLE_KEY: "test" } }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));
import { authorizeOwnership, isPageMediaKey } from "../authorize.js";
const pageId = "123e4567-e89b-12d3-a456-426614174000";
beforeEach(() => { vi.clearAllMocks(); rpc.mockReturnValue({ abortSignal }); abortSignal.mockResolvedValue({ data: true, error: null }); });
async function check(body: object = { pageId }, user: Request["user"] = { id: "editor" }) {
  const req = { body, user, params: {}, headers: { authorization: "Bearer test" } } as Request;
  const res = { status: vi.fn(), json: vi.fn() }; res.status.mockReturnValue(res);
  const next = vi.fn(); await authorizeOwnership(req, res as unknown as Response, next); return { res, next };
}
describe("page write authorization", () => {
  it("uses the effective write permission RPC with the authenticated identity", async () => {
    const { next } = await check(); expect(next).toHaveBeenCalledOnce();
    expect(rpc).toHaveBeenCalledWith("user_can_edit_page", { p_page_id: pageId, p_user_id: "editor" });
  });
  it("never bypasses authorization for absent or malformed page IDs", async () => {
    for (const body of [{}, { pageId: "wrong" }]) { const { res, next } = await check(body); expect(res.status).toHaveBeenCalledWith(400); expect(next).not.toHaveBeenCalled(); }
  });
  it("hides pages when write permission is denied or revoked", async () => {
    abortSignal.mockResolvedValue({ data: false, error: null });
    const { res, next } = await check(); expect(res.status).toHaveBeenCalledWith(404); expect(next).not.toHaveBeenCalled();
  });
  it("distinguishes provider outages from denial", async () => {
    abortSignal.mockRejectedValue(new Error("timeout"));
    const { res, next } = await check(); expect(res.status).toHaveBeenCalledWith(503); expect(next).not.toHaveBeenCalled();
  });
  it("rejects cross-page, shared and ambiguous keys", () => {
    expect(isPageMediaKey(`pages/${pageId}/media/photo.jpg`, pageId)).toBe(true);
    for (const key of ["shared/a.jpg", `pages/${pageId}0/a.jpg`, `pages/${pageId}/../a`, `pages/${pageId}/%2e%2e/a`, `pages/${pageId}//a`]) expect(isPageMediaKey(key, pageId)).toBe(false);
  });
});
