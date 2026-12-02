// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as TursoPlatform from "../../services/turso-platform.js";

type TursoPlatformModule = typeof TursoPlatform;

const { envMock, provisionMock, adminMock } = vi.hoisted(() => ({
  envMock: { TURSO_PLATFORM_API_TOKEN: "platform-token", TURSO_ORG: "socialdance" } as Record<string, string | undefined>,
  provisionMock: vi.fn(),
  adminMock: { isAdmin: true },
}));

vi.mock("../../config/env.js", () => ({ env: envMock }));
vi.mock("../../middleware/auth.js", () => ({
  requireAuth: (req: any, _res: any, next: any) => {
    req.user = { id: "user-1" };
    next();
  },
  requireAdmin: (_req: any, res: any, next: any) => {
    if (adminMock.isAdmin) next();
    else res.status(403).json({ error: "Admin access required" });
  },
}));
vi.mock("../../middleware/authorize.js", () => ({ authorizeOwnership: (_req: any, _res: any, next: any) => next() }));
vi.mock("../../middleware/rate-limit.js", () => ({ ticketDatabaseLimiter: (_req: any, _res: any, next: any) => next() }));
vi.mock("../../services/turso-platform.js", async (importOriginal) => ({
  ...(await importOriginal<TursoPlatformModule>()),
  provisionTicketDatabase: provisionMock,
}));

import express from "express";
import request from "supertest";
import { ticketRoutes } from "../tickets.js";
import { TursoPlatformError } from "../../services/turso-platform.js";

function makeApp() {
  const app = express();
  app.use("/api/v1", ticketRoutes);
  return app;
}

const PAGE = "123e4567-e89b-12d3-a456-426614174000";

describe("POST /api/v1/tickets/database", () => {
  beforeEach(() => {
    provisionMock.mockReset();
    adminMock.isAdmin = true;
    envMock.TURSO_PLATFORM_API_TOKEN = "platform-token";
  });

  it("creates the site's database for an admin and returns the token once", async () => {
    provisionMock.mockResolvedValue({ name: "sdc-tickets-x", url: "libsql://sdc-tickets-x-org.turso.io", token: "db-token", created: true });
    const res = await request(makeApp()).post("/api/v1/tickets/database").send({ pageId: PAGE });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ name: "sdc-tickets-x", url: "libsql://sdc-tickets-x-org.turso.io", token: "db-token", created: true });
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(provisionMock).toHaveBeenCalledWith(PAGE, { token: "platform-token", org: "socialdance", group: "default" }, { rotate: false });
  });

  it("passes rotate through", async () => {
    provisionMock.mockResolvedValue({ name: "n", url: "libsql://n-org.turso.io", token: "t", created: false });
    await request(makeApp()).post("/api/v1/tickets/database").send({ pageId: PAGE, rotate: true });
    expect(provisionMock).toHaveBeenCalledWith(PAGE, expect.anything(), { rotate: true });
  });

  it("refuses non-admins, bad bodies and an editor without Turso set up", async () => {
    adminMock.isAdmin = false;
    expect((await request(makeApp()).post("/api/v1/tickets/database").send({ pageId: PAGE })).status).toBe(403);
    adminMock.isAdmin = true;
    expect((await request(makeApp()).post("/api/v1/tickets/database").send({ pageId: "nope" })).status).toBe(400);
    envMock.TURSO_PLATFORM_API_TOKEN = undefined;
    const off = await request(makeApp()).post("/api/v1/tickets/database").send({ pageId: PAGE });
    expect(off.status).toBe(503);
    expect(provisionMock).not.toHaveBeenCalled();
  });

  it("answers Turso's refusal as 502 without the token", async () => {
    provisionMock.mockRejectedValue(new TursoPlatformError("Turso could not create the database (403: quota exceeded)", 403));
    const res = await request(makeApp()).post("/api/v1/tickets/database").send({ pageId: PAGE });
    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: "Turso could not create the database (403: quota exceeded)" });
  });
});
