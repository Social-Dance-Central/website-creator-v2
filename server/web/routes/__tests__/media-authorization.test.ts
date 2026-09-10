// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import { makeQueryBuilder, makeSupabaseClient } from "../../../test/supabase-mock.js";

const {
  createClientMock, deleteMediaMock, listKeysMock, generateUploadUrlMock, mediaKeyMock, enqueueMock,
} = vi.hoisted(() => ({
  createClientMock: vi.fn(),
  deleteMediaMock: vi.fn(),
  listKeysMock: vi.fn(),
  generateUploadUrlMock: vi.fn(),
  mediaKeyMock: vi.fn(),
  enqueueMock: vi.fn(),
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
  listKeysByPrefix: listKeysMock,
  generateMediaUploadUrl: generateUploadUrlMock,
  migrateUrlsToR2: vi.fn(),
  mediaKeyFromPublicUrl: mediaKeyMock,
}));

vi.mock("../../services/job-queue.js", () => ({
  enqueue: enqueueMock,
  isQueueConfigured: () => true,
}));

// Real requireAuth and requireAdmin execute; only external Supabase/R2 are mocked.
import { mediaRoutes } from "../media.js";
import { resetSupabaseClients } from "../../services/supabase.js";

function app() {
  return express().use(express.json()).use("/api/v1", mediaRoutes);
}

const PAGE_ID = "11111111-1111-4111-8111-111111111111";
const OTHER_PAGE_ID = "22222222-2222-4222-8222-222222222222";

/** A session that authenticates, is not an admin, and drives user_can_edit_page. */
function editorSession(canEdit: boolean) {
  return makeSupabaseClient({
    getUserResult: { data: { user: { id: "editor-user" } }, error: null },
    tableResults: { user_roles: { data: null, error: null } },
    rpcResult: { data: canEdit, error: null },
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  resetSupabaseClients();
  deleteMediaMock.mockResolvedValue(1);
  listKeysMock.mockResolvedValue([]);
  enqueueMock.mockResolvedValue(undefined);
  generateUploadUrlMock.mockResolvedValue({ uploadUrl: "u", publicUrl: "p", key: "k" });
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
    const roleQuery = makeQueryBuilder({ data: { role: "admin" }, error: null });
    client.from.mockReturnValue(roleQuery);
    createClientMock.mockReturnValue(client);
    const response = await request(app()).post("/api/v1/delete-media")
      .set("Authorization", "Bearer admin-token").send({ keys: ["pages/page/logo.png"] });
    expect(response.status).toBe(200);
    expect(roleQuery.eq).toHaveBeenCalledWith("user_id", "admin-user");
    expect(roleQuery.eq).toHaveBeenCalledWith("role", "admin");
    expect(deleteMediaMock).toHaveBeenCalledWith(["pages/page/logo.png"]);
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

// The real authorizePage middleware runs here (only Supabase and R2 are mocked).
describe("page media authorization", () => {
  it("403s a presigned upload for a page the caller may not edit", async () => {
    const client = editorSession(false);
    createClientMock.mockReturnValue(client);

    const response = await request(app()).post("/api/v1/upload-url")
      .set("Authorization", "Bearer valid-token")
      .send({ pageId: OTHER_PAGE_ID, filename: "a.jpg", contentType: "image/jpeg" });

    expect(response.status).toBe(403);
    expect(client.rpc).toHaveBeenCalledWith("user_can_edit_page", {
      p_page_id: OTHER_PAGE_ID,
      p_user_id: "editor-user",
    });
    expect(generateUploadUrlMock).not.toHaveBeenCalled();
  });

  it("issues an upload URL under the page prefix once the caller is authorized", async () => {
    createClientMock.mockReturnValue(editorSession(true));

    const response = await request(app()).post("/api/v1/upload-url")
      .set("Authorization", "Bearer valid-token")
      .send({ pageId: PAGE_ID, filename: "a.jpg", contentType: "image/jpeg" });

    expect(response.status).toBe(200);
    expect(generateUploadUrlMock).toHaveBeenCalledWith(`pages/${PAGE_ID}/media/`, "a.jpg", "image/jpeg");
  });

  it("403s the destructive transcode job for an unauthorized page", async () => {
    createClientMock.mockReturnValue(editorSession(false));
    mediaKeyMock.mockReturnValue(`pages/${OTHER_PAGE_ID}/media/victim.mp4`);

    const response = await request(app()).post("/api/v1/transcode-video")
      .set("Authorization", "Bearer valid-token")
      .send({ pageId: OTHER_PAGE_ID, url: "https://cdn.example.com/victim.mp4" });

    expect(response.status).toBe(403);
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it("403s a transcode of another page's object even when the caller owns the named page", async () => {
    createClientMock.mockReturnValue(editorSession(true));
    mediaKeyMock.mockReturnValue(`pages/${OTHER_PAGE_ID}/media/victim.mp4`);

    const response = await request(app()).post("/api/v1/transcode-video")
      .set("Authorization", "Bearer valid-token")
      .send({ pageId: PAGE_ID, url: "https://cdn.example.com/victim.mp4" });

    expect(response.status).toBe(403);
    expect(enqueueMock).not.toHaveBeenCalled();
  });

  it("403s cleanup for an admin who may not edit the page", async () => {
    // requireAdmin passes, authorizePage does not: the two gates are layered.
    const client = makeSupabaseClient({
      getUserResult: { data: { user: { id: "admin-user" } }, error: null },
      tableResults: { user_roles: { data: { role: "admin" }, error: null } },
      rpcResult: { data: false, error: null },
    });
    createClientMock.mockReturnValue(client);

    const response = await request(app()).post("/api/v1/cleanup-page-media")
      .set("Authorization", "Bearer admin-token")
      .send({ pageId: OTHER_PAGE_ID });

    expect(response.status).toBe(403);
    expect(listKeysMock).not.toHaveBeenCalled();
    expect(deleteMediaMock).not.toHaveBeenCalled();
  });

  it("cleans up only the authorized page's prefix", async () => {
    createClientMock.mockReturnValue(makeSupabaseClient({
      getUserResult: { data: { user: { id: "admin-user" } }, error: null },
      tableResults: { user_roles: { data: { role: "admin" }, error: null } },
      rpcResult: { data: true, error: null },
    }));
    listKeysMock.mockResolvedValue([`pages/${PAGE_ID}/media/a.jpg`]);

    const response = await request(app()).post("/api/v1/cleanup-page-media")
      .set("Authorization", "Bearer admin-token")
      .send({ pageId: PAGE_ID });

    expect(response.status).toBe(200);
    expect(listKeysMock).toHaveBeenCalledWith(`pages/${PAGE_ID}/`);
  });
});
