// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { makeQueryBuilder, makeSupabaseClient } from "../../../test/supabase-mock.js";

const { createClientMock, deleteMediaMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  deleteMediaMock: vi.fn(),
}));
vi.mock("../../config/env.js", () => ({ env: {
  VITE_SUPABASE_URL: "https://test.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "service-key",
} }));
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));
vi.mock("../../../shared/r2-media.js", () => ({
  isR2MediaConfigured: () => true,
  deleteMediaObjects: deleteMediaMock,
}));

// Real requireAuth and requireAdmin execute; only external Supabase/R2 are mocked.
import { clearAuthenticationCache } from "../../middleware/auth.js";
import { mediaRoutes } from "../media.js";

function app() {
  return express().use(express.json()).use("/api/v1", mediaRoutes);
}

beforeEach(() => {
  vi.clearAllMocks();
  clearAuthenticationCache();
  deleteMediaMock.mockResolvedValue(1);
});

describe("media deletion authorization", () => {
  it("rejects missing bearer authentication before contacting Supabase or R2", async () => {
    const response = await request(app()).post("/api/v1/delete-media").send({ keys: ["victim.jpg"] });
    expect(response.status).toBe(401);
    expect(createClientMock).not.toHaveBeenCalled();
    expect(deleteMediaMock).not.toHaveBeenCalled();
  });

  it("rejects a valid nonadmin session even for a known R2 key", async () => {
    const client = makeSupabaseClient({
      getUserResult: { data: { user: { id: "ordinary-user" } }, error: null },
      tableResults: { user_roles: { data: null, error: null } },
    });
    createClientMock.mockReturnValue(client);
    const response = await request(app()).post("/api/v1/delete-media")
      .set("Authorization", "Bearer valid-token").send({ keys: ["pages/victim/logo.png"] });
    expect(response.status).toBe(403);
    expect(client.auth.getUser).toHaveBeenCalledWith("valid-token");
    expect(client.from).toHaveBeenCalledWith("user_roles");
    expect(deleteMediaMock).not.toHaveBeenCalled();
  });

  it("allows deletion only after finding the authenticated user's admin role", async () => {
    const client = makeSupabaseClient({
      getUserResult: { data: { user: { id: "admin-user" } }, error: null },
    });
    client.rpc.mockReturnValue({ abortSignal: vi.fn().mockResolvedValue({ data: true, error: null }) });
    const roleQuery = makeQueryBuilder({ data: { role: "admin" }, error: null });
    client.from.mockReturnValue(roleQuery);
    createClientMock.mockReturnValue(client);
    const response = await request(app()).post("/api/v1/delete-media")
      .set("Authorization", "Bearer admin-token").send({ pageId: "11111111-1111-4111-8111-111111111111", keys: ["pages/11111111-1111-4111-8111-111111111111/logo.png"] });
    expect(response.status).toBe(200);
    expect(roleQuery.eq).toHaveBeenCalledWith("user_id", "admin-user");
    expect(roleQuery.eq).toHaveBeenCalledWith("role", "admin");
    expect(client.rpc).toHaveBeenCalledWith("current_user_can_edit_page", expect.objectContaining({ p_page_id: "11111111-1111-4111-8111-111111111111" }));
    expect(deleteMediaMock).toHaveBeenCalledWith(["pages/11111111-1111-4111-8111-111111111111/logo.png"]);
  });

  it("fails closed when the admin lookup is unavailable", async () => {
    createClientMock.mockReturnValue(makeSupabaseClient({
      getUserResult: { data: { user: { id: "admin-user" } }, error: null },
      tableResults: { user_roles: { data: null, error: { message: "database unavailable" } } },
    }));
    const response = await request(app()).post("/api/v1/delete-media")
      .set("Authorization", "Bearer token").send({ keys: ["victim.jpg"] });
    expect(response.status).toBe(500);
    expect(deleteMediaMock).not.toHaveBeenCalled();
  });
});
