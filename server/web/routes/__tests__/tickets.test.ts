// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type * as TursoPlatform from "../../services/turso-platform.js";

type TursoPlatformModule = typeof TursoPlatform;

const { envMock, provisionMock, adminMock, doorListMock, statsMock, promoMock, freeMock } = vi.hoisted(() => ({
  statsMock: vi.fn(),
  doorListMock: vi.fn(),
  promoMock: { list: vi.fn(), create: vi.fn(), change: vi.fn() },
  freeMock: { issue: vi.fn(), list: vi.fn(), void: vi.fn() },
  envMock: { TURSO_PLATFORM_API_TOKEN: "platform-token", TURSO_ORG: "socialdance" } as Record<string, string | undefined>,
  provisionMock: vi.fn(),
  adminMock: { isAdmin: true },
}));

vi.mock("../../config/env.js", () => ({ env: envMock }));
vi.mock("../../services/ticket-free-passes.js", () => ({
  FREE_PASSES_PER_REQUEST: 25,
  issueFreePasses: freeMock.issue,
  listFreePasses: freeMock.list,
  voidFreePass: freeMock.void,
}));
vi.mock("../../services/ticket-promo-codes.js", () => ({
  listPromoCodes: promoMock.list,
  createPromoCode: promoMock.create,
  changePromoCode: promoMock.change,
}));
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
vi.mock("../../middleware/rate-limit.js", () => ({
  ticketDatabaseLimiter: (_req: any, _res: any, next: any) => next(),
  ticketEmailPreviewLimiter: (_req: any, _res: any, next: any) => next(),
  ticketPromoCodesLimiter: (_req: any, _res: any, next: any) => next(),
  ticketFreePassesLimiter: (_req: any, _res: any, next: any) => next(),
  ticketDoorListLimiter: (_req: any, _res: any, next: any) => next(),
}));
vi.mock("../../services/turso-platform.js", async (importOriginal) => ({
  ...(await importOriginal<TursoPlatformModule>()),
  provisionTicketDatabase: provisionMock,
  readTicketDoorList: doorListMock,
  readTicketStats: statsMock,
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

describe("POST /api/v1/tickets/email-preview", () => {
  const section = {
    id: "section-tickets",
    content: {
      ticket_event_name: "Bachata Fest",
      ticket_currency: "eur",
      ticket_passes: [{ id: "pass-full01", name: "Full pass", price: 15000, pass_kind: "Full" }],
      ticket_email_subject: "Tickets for {{event}}",
    },
  };

  it("renders the site's ticket email for any editor (not admin-only), images inlined", async () => {
    adminMock.isAdmin = false;
    const res = await request(makeApp()).post("/api/v1/tickets/email-preview").send({ pageId: PAGE, page: { title: "Fest site", color_primary: "#F97316" }, section });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.subject).toBe("Tickets for Bachata Fest");
    expect(res.body.html).toContain("Full pass");
    expect(res.body.html).toContain("data:image/png;base64,");
    expect(res.body.html).not.toContain("cid:");
  });

  it("previews the email in the editor's language: its words, months and place", async () => {
    const res = await request(makeApp()).post("/api/v1/tickets/email-preview").send({
      pageId: PAGE,
      page: { title: "Fest site", start_date: "2026-11-27", end_date: "2026-11-29", location_text: "Sala X, Madrid", language: "es" },
      section: { id: section.id, content: { ...section.content, ticket_email_subject: "" } },
    });
    expect(res.status).toBe(200);
    expect(res.body.subject).toBe("Tus entradas para Bachata Fest");
    expect(res.body.html).toContain("<html lang=\"es\"");
    expect(res.body.html).toContain("27 – 29 nov 2026");
    expect(res.body.html).toContain("Sala X, Madrid");
    expect((await request(makeApp()).post("/api/v1/tickets/email-preview").send({ pageId: PAGE, page: { language: "<es>" }, section })).status).toBe(400);
  });

  it("says what is missing when the section can't sell yet, and refuses bad bodies", async () => {
    const empty = await request(makeApp()).post("/api/v1/tickets/email-preview").send({ pageId: PAGE, page: {}, section: { id: "s", content: {} } });
    expect(empty.status).toBe(422);
    expect(empty.body.error).toMatch(/at least one pass/);
    expect((await request(makeApp()).post("/api/v1/tickets/email-preview").send({ pageId: "nope", page: {}, section })).status).toBe(400);
  });
});

describe("POST /api/v1/tickets/door-list", () => {
  beforeEach(() => {
    doorListMock.mockReset();
    envMock.TURSO_PLATFORM_API_TOKEN = "platform-token";
  });

  it("returns the section's tickets to anyone who can edit the page (not admin-only), no-store", async () => {
    adminMock.isAdmin = false;
    doorListMock.mockResolvedValue([{ number: "K7QX3M9AB2", holderName: "Bea" }]);
    const res = await request(makeApp()).post("/api/v1/tickets/door-list").send({ pageId: PAGE, sectionId: "section-1" });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toEqual({ tickets: [{ number: "K7QX3M9AB2", holderName: "Bea" }] });
    expect(doorListMock).toHaveBeenCalledWith(PAGE, "section-1", { token: "platform-token", org: "socialdance", group: "default" });
  });

  it("refuses bad bodies, explains a missing database and an editor without Turso", async () => {
    expect((await request(makeApp()).post("/api/v1/tickets/door-list").send({ pageId: PAGE, sectionId: "../x" })).status).toBe(400);
    doorListMock.mockRejectedValue(new TursoPlatformError("This site has no ticket database yet", 404));
    const missing = await request(makeApp()).post("/api/v1/tickets/door-list").send({ pageId: PAGE, sectionId: "s" });
    expect(missing.status).toBe(404);
    expect(missing.body.error).toMatch(/no ticket database yet/);
    envMock.TURSO_PLATFORM_API_TOKEN = undefined;
    expect((await request(makeApp()).post("/api/v1/tickets/door-list").send({ pageId: PAGE, sectionId: "s" })).status).toBe(503);
  });
});

describe("POST /api/v1/tickets/stats", () => {
  beforeEach(() => {
    statsMock.mockReset();
    envMock.TURSO_PLATFORM_API_TOKEN = "platform-token";
  });

  it("returns the section's sales numbers to anyone who can edit the page, no-store", async () => {
    adminMock.isAdmin = false;
    statsMock.mockResolvedValue({ sold: 3, free: 0, refunded: 0, passes: [], roles: [], countries: [] });
    const res = await request(makeApp()).post("/api/v1/tickets/stats").send({ pageId: PAGE, sectionId: "section-1" });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body).toMatchObject({ sold: 3 });
    expect(statsMock).toHaveBeenCalledWith(PAGE, "section-1", { token: "platform-token", org: "socialdance", group: "default" });
  });

  it("refuses bad bodies, explains a missing database and an editor without Turso", async () => {
    expect((await request(makeApp()).post("/api/v1/tickets/stats").send({ pageId: PAGE, sectionId: "../x" })).status).toBe(400);
    statsMock.mockRejectedValue(new TursoPlatformError("This site has no ticket database yet", 404));
    const missing = await request(makeApp()).post("/api/v1/tickets/stats").send({ pageId: PAGE, sectionId: "s" });
    expect(missing.status).toBe(404);
    expect(missing.body.error).toMatch(/no ticket database yet/);
    envMock.TURSO_PLATFORM_API_TOKEN = undefined;
    expect((await request(makeApp()).post("/api/v1/tickets/stats").send({ pageId: PAGE, sectionId: "s" })).status).toBe(503);
  });
});

describe("POST /api/v1/tickets/promo-codes", () => {
  beforeEach(() => {
    promoMock.list.mockReset();
    promoMock.create.mockReset();
    promoMock.change.mockReset();
    envMock.TURSO_PLATFORM_API_TOKEN = "platform-token";
    adminMock.isAdmin = false;
  });
  const body = { pageId: PAGE, sectionId: "section-1", code: "summer", amount: 2000, passIds: ["pass-full01"], maxUses: 10, expiresAt: null };

  it("lists the section's codes for any page editor, no-store", async () => {
    promoMock.list.mockResolvedValue([{ code: "SUMMER", amount: 2000, passIds: null, maxUses: null, expiresAt: null, active: true, uses: 3 }]);
    const res = await request(makeApp()).post("/api/v1/tickets/promo-codes/list").send({ pageId: PAGE, sectionId: "section-1" });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.body.codes[0]).toMatchObject({ code: "SUMMER", uses: 3 });
    expect(promoMock.list).toHaveBeenCalledWith(PAGE, "section-1", expect.objectContaining({ org: "socialdance" }));
  });

  it("makes a code, and says so when it already exists", async () => {
    promoMock.create.mockResolvedValueOnce("ok").mockResolvedValueOnce("exists");
    expect((await request(makeApp()).post("/api/v1/tickets/promo-codes").send(body)).status).toBe(201);
    expect(promoMock.create).toHaveBeenCalledWith(PAGE, "section-1", { code: "summer", amount: 2000, passIds: ["pass-full01"], maxUses: 10, expiresAt: null }, expect.anything());
    const again = await request(makeApp()).post("/api/v1/tickets/promo-codes").send(body);
    expect(again.status).toBe(409);
    expect(again.body.error).toMatch(/already exists/);
  });

  it("refuses a free code, a bad code and a bad action", async () => {
    for (const bad of [{ ...body, amount: 0 }, { ...body, code: "a b" }, { ...body, passIds: [] }, { ...body, maxUses: 0 }]) {
      expect((await request(makeApp()).post("/api/v1/tickets/promo-codes").send(bad)).status).toBe(400);
    }
    expect((await request(makeApp()).post("/api/v1/tickets/promo-codes/change").send({ pageId: PAGE, sectionId: "section-1", code: "SUMMER", action: "boost" })).status).toBe(400);
    expect(promoMock.create).not.toHaveBeenCalled();
  });

  it("pauses, resumes and deletes; 404 when the code is gone; 503 without Turso", async () => {
    promoMock.change.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const change = (action: string) => request(makeApp()).post("/api/v1/tickets/promo-codes/change").send({ pageId: PAGE, sectionId: "section-1", code: "SUMMER", action });
    expect((await change("pause")).status).toBe(200);
    expect((await change("delete")).status).toBe(404);
    envMock.TURSO_PLATFORM_API_TOKEN = undefined;
    expect((await change("resume")).status).toBe(503);
  });
});

describe("POST /api/v1/tickets/free-passes", () => {
  beforeEach(() => {
    freeMock.issue.mockReset();
    freeMock.list.mockReset();
    freeMock.void.mockReset();
    envMock.TURSO_PLATFORM_API_TOKEN = "platform-token";
    adminMock.isAdmin = false;
  });
  const section = {
    id: "section-tickets",
    content: { ticket_currency: "eur", ticket_passes: [{ id: "pass-full01", name: "Full pass", price: 15000 }] },
  };
  const ana = { pass: "pass-full01", name: "Ana Artist", email: "ana@fest.test", role: "Leader" };

  it("gives the passes with the store as the site holds it, in the editor's language", async () => {
    freeMock.issue.mockResolvedValue([{ ok: true, number: "K7QX3M9AB2", emailed: true }]);
    const res = await request(makeApp()).post("/api/v1/tickets/free-passes").send({ pageId: PAGE, page: { title: "Fest", language: "es" }, section, people: [ana] });
    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([{ ok: true, number: "K7QX3M9AB2", emailed: true }]);
    const [pageId, store, people, language] = freeMock.issue.mock.calls[0] as [string, { storeId: string; passes: unknown[]; email?: { defaultLanguage?: string } }, unknown[], string];
    expect(pageId).toBe(PAGE);
    expect(store.storeId).toBe("section-tickets");
    expect(store.email?.defaultLanguage).toBe("es");
    expect(people).toEqual([ana]);
    expect(language).toBe("es");
  });

  it("passes a pass paid in cash on with its amount", async () => {
    freeMock.issue.mockResolvedValue([{ ok: false, error: "no_seats" }]);
    const cash = { ...ana, payment: "cash", amount: 12000 };
    const res = await request(makeApp()).post("/api/v1/tickets/free-passes").send({ pageId: PAGE, page: {}, section, people: [cash] });
    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([{ ok: false, error: "no_seats" }]);
    expect((freeMock.issue.mock.calls[0] as unknown[])[2]).toEqual([cash]);
  });

  it("refuses more than 25 at once, a bad role or email, and a section that can't sell", async () => {
    const send = (body: Record<string, unknown>) => request(makeApp()).post("/api/v1/tickets/free-passes").send({ pageId: PAGE, page: {}, section, people: [ana], ...body });
    expect((await send({ people: Array(26).fill(ana) })).status).toBe(400);
    expect((await send({ people: [{ ...ana, role: "Both" }] })).status).toBe(400);
    expect((await send({ people: [{ ...ana, email: "nope" }] })).status).toBe(400);
    // A pass paid in cash needs a whole, non-negative amount.
    expect((await send({ people: [{ ...ana, payment: "cash" }] })).status).toBe(400);
    expect((await send({ people: [{ ...ana, payment: "cash", amount: -100 }] })).status).toBe(400);
    expect((await send({ people: [{ ...ana, payment: "cash", amount: 12.5 }] })).status).toBe(400);
    expect((await send({ people: [{ ...ana, payment: "card", amount: 100 }] })).status).toBe(400);
    expect((await send({ section: { id: "s", content: {} } })).status).toBe(422);
    expect(freeMock.issue).not.toHaveBeenCalled();
  });

  it("lists and cancels; 404 when already cancelled", async () => {
    freeMock.list.mockResolvedValue([{ number: "K7QX3M9AB2", name: "Ana Artist" }]);
    const list = await request(makeApp()).post("/api/v1/tickets/free-passes/list").send({ pageId: PAGE, sectionId: "section-tickets" });
    expect(list.body.passes).toHaveLength(1);
    freeMock.void.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const cancel = () => request(makeApp()).post("/api/v1/tickets/free-passes/void").send({ pageId: PAGE, sectionId: "section-tickets", number: "K7QX3M9AB2" });
    expect((await cancel()).status).toBe(200);
    expect((await cancel()).status).toBe(404);
    expect((await request(makeApp()).post("/api/v1/tickets/free-passes/void").send({ pageId: PAGE, sectionId: "section-tickets", number: "nope" })).status).toBe(400);
  });
});
