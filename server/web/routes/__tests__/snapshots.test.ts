// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeSupabaseClient } from "../../../test/supabase-mock.js";

const { envMock } = vi.hoisted(() => ({
  envMock: {
    VITE_SUPABASE_URL: "https://x.supabase.co",
    VITE_SUPABASE_PUBLISHABLE_KEY: "anon",
    SUPABASE_SERVICE_ROLE_KEY: "svc",
  } as Record<string, string | undefined>,
}));
const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("../../config/env.js", () => ({ env: envMock }));
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));

vi.mock("../../middleware/auth.js", () => ({
requireAuth: (req: any, _res: any, next: any) => { req.user = { id: "user-1" }; next(); },
requireAdmin: (_req: any, _res: any, next: any) => { next(); },
}));
vi.mock("../../middleware/rate-limit.js", () => ({
globalLimiter: (_req: any, _res: any, next: any) => next(),
}));

import express from "express";
import request from "supertest";
import { snapshotRoutes } from "../snapshots.js";
import { resetSupabaseClients } from "../../services/supabase.js";

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/v1", snapshotRoutes);
  return app;
}

const PAGE_UUID = "123e4567-e89b-12d3-a456-426614174000";
const BEARER = "Bearer caller-token";

/** authorizeOwnership calls `.rpc(...).abortSignal(...)`; wrap so both shapes work. */
function makeClient(opts: Parameters<typeof makeSupabaseClient>[0] = {}, canEdit = true) {
  const client = makeSupabaseClient(opts);
  client.rpc.mockReturnValue({
    abortSignal: vi.fn().mockResolvedValue({ data: canEdit, error: null }),
  });
  return client;
}

beforeEach(() => {
  vi.clearAllMocks();
  resetSupabaseClients();
});

describe("GET /pages/:pageId/snapshots", () => {
  it("returns the page's recent versions for an authorized editor", async () => {
    createClientMock.mockReturnValue(
      makeClient({
        tableResults: {
          page_snapshots: {
            data: [
              { id: "s1", published_at: "2026-09-18T00:00:00Z", version: 5, created_at: "2026-09-18T00:00:01Z" },
              { id: "s2", published_at: "2026-09-17T00:00:00Z", version: 4, created_at: "2026-09-17T00:00:01Z" },
            ],
            error: null,
          },
        },
      }),
    );

    const res = await request(makeApp())
      .get(`/api/v1/pages/${PAGE_UUID}/snapshots`)
      .set("Authorization", BEARER);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      snapshots: [
        { id: "s1", publishedAt: "2026-09-18T00:00:00Z", version: 5, createdAt: "2026-09-18T00:00:01Z" },
        { id: "s2", publishedAt: "2026-09-17T00:00:00Z", version: 4, createdAt: "2026-09-17T00:00:01Z" },
      ],
    });
  });

  it("404s when the caller cannot edit the page (IDOR guard)", async () => {
    createClientMock.mockReturnValue(makeClient({}, false));

    const res = await request(makeApp())
      .get(`/api/v1/pages/${PAGE_UUID}/snapshots`)
      .set("Authorization", BEARER);

    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: "Page not found" });
  });

  it("400s when pageId is not a uuid", async () => {
    createClientMock.mockReturnValue(makeClient());

    const res = await request(makeApp())
      .get(`/api/v1/pages/not-a-uuid/snapshots`)
      .set("Authorization", BEARER);

    expect(res.status).toBe(400);
  });

  it("500s when the snapshot query errors (aligned with sibling route conventions)", async () => {
    createClientMock.mockReturnValue(
      makeClient({ tableResults: { page_snapshots: { data: null, error: { message: "boom" } } } }),
    );

    const res = await request(makeApp())
      .get(`/api/v1/pages/${PAGE_UUID}/snapshots`)
      .set("Authorization", BEARER);

    expect(res.status).toBe(500);
  });
});
