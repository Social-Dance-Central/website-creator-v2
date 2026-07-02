// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { makeSupabaseClient } from "../../../test/supabase-mock.js";

const { envMock } = vi.hoisted(() => ({
  envMock: {
    VITE_SUPABASE_URL: "https://proj.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "anon-key",
  } as Record<string, string | undefined>,
}));
const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("../../config/env.js", () => ({ env: envMock }));
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));

import { authorizeOwnership } from "../authorize.js";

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

beforeEach(() => {
  vi.clearAllMocks();
  envMock.VITE_SUPABASE_URL = "https://proj.supabase.co";
  envMock.VITE_SUPABASE_PUBLISHABLE_KEY = "anon-key";
});

describe("authorizeOwnership", () => {
  it("passes through (next) when no pageId is present", async () => {
    const req = makeReq({ body: {}, params: {} });
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await authorizeOwnership(req, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("401s when a pageId is present but the user is unauthenticated", async () => {
    const req = makeReq({ body: { pageId: "page-1" } });
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await authorizeOwnership(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("500s when Supabase env is not configured", async () => {
    envMock.VITE_SUPABASE_URL = undefined;
    const req = makeReq({ body: { pageId: "page-1" }, user: { id: "user-1" } });
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await authorizeOwnership(req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: "Server not configured" });
    expect(next).not.toHaveBeenCalled();
  });

  it("401s when there is no Bearer token", async () => {
    const req = makeReq({ body: { pageId: "page-1" }, user: { id: "user-1" }, headers: {} });
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await authorizeOwnership(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("calls next when the user owns the page", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({ tableResults: { pages_v2: { data: { id: "page-1" }, error: null } } }),
    );
    const req = makeReq({
      body: { pageId: "page-1" },
      user: { id: "user-1" },
      headers: { authorization: "Bearer tok" },
    });
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await authorizeOwnership(req, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("403s when the user does not own the page", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({ tableResults: { pages_v2: { data: null, error: null } } }),
    );
    const req = makeReq({
      body: { pageId: "page-1" },
      user: { id: "user-1" },
      headers: { authorization: "Bearer tok" },
    });
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await authorizeOwnership(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: "Access denied" });
    expect(next).not.toHaveBeenCalled();
  });

  it("reads pageId from route params when absent from the body", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({ tableResults: { pages_v2: { data: { id: "page-9" }, error: null } } }),
    );
    const req = makeReq({
      body: {},
      params: { pageId: "page-9" },
      user: { id: "user-1" },
      headers: { authorization: "Bearer tok" },
    });
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await authorizeOwnership(req, res, next);

    expect(next).toHaveBeenCalledOnce();
  });
});
