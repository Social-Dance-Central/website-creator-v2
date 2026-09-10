// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Request, Response, NextFunction } from "express";
import { makeSupabaseClient, makeQueryBuilder } from "../../../test/supabase-mock.js";

// Mutable env so individual tests can drop a key to hit the "not configured"
// branches. `getServiceRoleClient` reads `env.SUPABASE_SERVICE_ROLE_KEY` at
// call time, so mutating this object (plus resetSupabaseClients) works.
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

import { requireAuth, requireAdmin } from "../auth.js";
import { resetSupabaseClients } from "../../services/supabase.js";

function mockRes() {
  const res = {} as Response & { status: Mock; json: Mock };
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res;
}
type Mock = ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.clearAllMocks();
  // The service-role client is memoized process-wide; drop it so each case sees
  // the client (and env) it just configured.
  resetSupabaseClients();
  envMock.VITE_SUPABASE_URL = "https://proj.supabase.co";
  envMock.VITE_SUPABASE_PUBLISHABLE_KEY = "anon-key";
  envMock.SUPABASE_SERVICE_ROLE_KEY = "service-key";
});

describe("requireAuth", () => {
  it("401s when the Authorization header is missing", async () => {
    const req = { headers: {} } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await requireAuth(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("401s when the header is not a Bearer token", async () => {
    const req = { headers: { authorization: "Basic abc" } } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await requireAuth(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("401s when Supabase reports an invalid token", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({ getUserResult: { data: { user: null }, error: { message: "bad jwt" } } }),
    );
    const req = { headers: { authorization: "Bearer bad" } } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await requireAuth(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: "Invalid token" });
    expect(next).not.toHaveBeenCalled();
  });

  it("401s when getUser resolves without a user", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({ getUserResult: { data: { user: null }, error: null } }),
    );
    const req = { headers: { authorization: "Bearer none" } } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await requireAuth(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("401s when getUser throws (network/validation failure)", async () => {
    const client = makeSupabaseClient();
    client.auth.getUser.mockRejectedValue(new Error("network down"));
    createClientMock.mockReturnValue(client);
    const req = { headers: { authorization: "Bearer boom" } } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await requireAuth(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: "Token validation failed" });
    expect(next).not.toHaveBeenCalled();
  });

  it("sets req.user and calls next on a valid token", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        getUserResult: { data: { user: { id: "user-1", email: "a@b.com" } }, error: null },
      }),
    );
    const req = { headers: { authorization: "Bearer good" } } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await requireAuth(req, res, next);

    expect(req.user).toEqual({ id: "user-1", email: "a@b.com" });
    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });
});

describe("requireAdmin", () => {
  it("401s when there is no authenticated user", async () => {
    const req = { headers: {} } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await requireAdmin(req, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("500s when the service-role client is not configured", async () => {
    envMock.SUPABASE_SERVICE_ROLE_KEY = undefined;
    const req = { headers: {}, user: { id: "user-1" } } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await requireAdmin(req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: "Server not configured for admin checks" });
    expect(next).not.toHaveBeenCalled();
  });

  it("500s when the user_roles query returns an error", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({ tableResults: { user_roles: { data: null, error: { message: "boom" } } } }),
    );
    const req = { headers: {}, user: { id: "user-1" } } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await requireAdmin(req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: "Admin check failed" });
    expect(next).not.toHaveBeenCalled();
  });

  it("calls next when an admin role row is found", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({ tableResults: { user_roles: { data: { role: "admin" }, error: null } } }),
    );
    const req = { headers: {}, user: { id: "user-1" } } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await requireAdmin(req, res, next);

    expect(next).toHaveBeenCalledOnce();
    expect(res.status).not.toHaveBeenCalled();
  });

  it("403s when no admin role row exists", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({ tableResults: { user_roles: { data: null, error: null } } }),
    );
    const req = { headers: {}, user: { id: "user-1" } } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await requireAdmin(req, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: "Admin access required" });
    expect(next).not.toHaveBeenCalled();
  });

  it("500s when the admin query throws", async () => {
    const client = makeSupabaseClient();
    const builder = makeQueryBuilder({ data: null, error: null });
    builder.maybeSingle.mockRejectedValue(new Error("db down"));
    client.from.mockReturnValue(builder);
    createClientMock.mockReturnValue(client);
    const req = { headers: {}, user: { id: "user-1" } } as Request;
    const res = mockRes();
    const next = vi.fn() as NextFunction;

    await requireAdmin(req, res, next);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(next).not.toHaveBeenCalled();
  });
});
