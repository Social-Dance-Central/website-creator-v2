// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { makeSupabaseClient } from "../../../test/supabase-mock.js";

const { envMock } = vi.hoisted(() => ({
  envMock: {
    VITE_SUPABASE_URL: "https://proj.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "service-key",
  } as Record<string, string | undefined>,
}));
const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("../../config/env.js", () => ({ env: envMock }));
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));

import { authorizePage } from "../authorize.js";
import { resetSupabaseClients } from "../../services/supabase.js";

const PAGE_ID = "123e4567-e89b-12d3-a456-426614174000";

type Mock = ReturnType<typeof vi.fn>;
function mockRes() {
  const res = {} as Response & { status: Mock; json: Mock };
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res;
}
function makeReq(over: Partial<Request>): Request {
  return { headers: {}, body: {}, params: {}, ...over } as Request;
}

/**
 * The middleware runs its work in a detached async IIFE (Express middleware is
 * synchronous), so a test must yield to the microtask queue before asserting.
 */
async function run(req: Request, res: Response, next: NextFunction): Promise<void> {
  authorizePage()(req, res, next);
  await vi.waitFor(() => {
    expect((res as unknown as { status: Mock }).status.mock.calls.length + (next as unknown as Mock).mock.calls.length)
      .toBeGreaterThan(0);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  // The service-role client is memoized for the process; drop it so each case
  // gets the client it just wired up.
  resetSupabaseClients();
  envMock.VITE_SUPABASE_URL = "https://proj.supabase.co";
  envMock.VITE_SUPABASE_PUBLISHABLE_KEY = "anon-key";
  envMock.SUPABASE_SERVICE_ROLE_KEY = "service-key";
});

describe("authorizePage", () => {
  it("401s when no authenticated user is attached", async () => {
    createClientMock.mockReturnValue(makeSupabaseClient({ rpcResult: { data: true, error: null } }));
    const req = makeReq({ body: { pageId: PAGE_ID } });
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await run(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: "Not authenticated" });
    expect(next).not.toHaveBeenCalled();
    expect(createClientMock).not.toHaveBeenCalled();
  });

  it("400s when the pageId is absent — it must never fall through unchecked", async () => {
    createClientMock.mockReturnValue(makeSupabaseClient({ rpcResult: { data: true, error: null } }));
    const req = makeReq({ body: {}, params: {}, user: { id: "user-1" } });
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await run(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(next).not.toHaveBeenCalled();
  });

  it("400s when the pageId is not a uuid", async () => {
    createClientMock.mockReturnValue(makeSupabaseClient({ rpcResult: { data: true, error: null } }));
    const req = makeReq({ body: { pageId: "not-a-uuid" }, user: { id: "user-1" } });
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await run(req, res, next);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      error: "Validation failed",
      details: { pageId: ["A valid pageId is required"] },
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("403s when user_can_edit_page says no", async () => {
    createClientMock.mockReturnValue(makeSupabaseClient({ rpcResult: { data: false, error: null } }));
    const req = makeReq({ body: { pageId: PAGE_ID }, user: { id: "stranger" } });
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await run(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: "Access denied" });
    expect(next).not.toHaveBeenCalled();
  });

  it("500s and logs when the authorization RPC errors (fails closed)", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({ rpcResult: { data: null, error: { message: "boom" } } }),
    );
    const req = makeReq({ body: { pageId: PAGE_ID }, user: { id: "user-1" } });
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await run(req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: "Authorization check failed" });
    expect(next).not.toHaveBeenCalled();
  });

  it("500s when the service-role client cannot be built", async () => {
    envMock.SUPABASE_SERVICE_ROLE_KEY = undefined;
    const req = makeReq({ body: { pageId: PAGE_ID }, user: { id: "user-1" } });
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await run(req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(next).not.toHaveBeenCalled();
  });

  it("calls next when the RPC allows the caller", async () => {
    const client = makeSupabaseClient({ rpcResult: { data: true, error: null } });
    createClientMock.mockReturnValue(client);
    const req = makeReq({ body: { pageId: PAGE_ID }, user: { id: "owner-1" } });
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await run(req, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
    expect(client.rpc).toHaveBeenCalledWith("user_can_edit_page", {
      p_page_id: PAGE_ID,
      p_user_id: "owner-1",
    });
  });

  it("admits a collaborator who is not the owner (RPC is the sole authority)", async () => {
    // The replaced owner-only middleware queried pages_v2.owner_id directly and
    // would have rejected this caller.
    const client = makeSupabaseClient({ rpcResult: { data: true, error: null } });
    createClientMock.mockReturnValue(client);
    const req = makeReq({ body: { pageId: PAGE_ID }, user: { id: "collaborator-9" } });
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await run(req, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(client.from).not.toHaveBeenCalled();
  });

  it("reads pageId from route params when the body has none", async () => {
    const client = makeSupabaseClient({ rpcResult: { data: true, error: null } });
    createClientMock.mockReturnValue(client);
    const req = makeReq({ body: {}, params: { pageId: PAGE_ID }, user: { id: "user-1" } });
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await run(req, res, next);

    expect(next).toHaveBeenCalledOnce();
  });
});
