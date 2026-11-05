// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { makeQueryBuilder, type QueryBuilderMock } from "../../../test/supabase-mock.js";

const { envMock } = vi.hoisted(() => ({
  envMock: {
    SUPABASE_SERVICE_ROLE_KEY: "svc",
    VITE_SUPABASE_URL: "https://test.supabase.co",
  } as Record<string, string | undefined>,
}));
const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));
const { sendMock, ResendMock } = vi.hoisted(() => {
  const sendMock = vi.fn();
  const ResendMock = vi.fn(function () {
    return { emails: { send: sendMock } };
  });
  return { sendMock, ResendMock };
});

vi.mock("../../config/env.js", () => ({ env: envMock }));
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));

vi.mock("../../middleware/rate-limit.js", () => ({
  uploadLimiter: (_q: any, _s: any, n: any) => n(),
  formLimiter: (_q: any, _s: any, n: any) => n(),
  exportLimiter: (_q: any, _s: any, n: any) => n(),
  globalLimiter: (_q: any, _s: any, n: any) => n(),
}));

vi.mock("resend", () => ({ Resend: ResendMock }));

import express from "express";
import request from "supertest";
import { formRoutes, isMissingValue } from "../forms.js";
import { EXPRESS_SERVER_TEMPLATE } from "../../../worker/templates/scaffold.js";

function makeApp() {
  const app = express();
  app.use(express.json({ limit: "10mb" }));
  app.use("/api/v1", formRoutes);
  return app;
}

let formQuery: QueryBuilderMock;
const PAGE_ID = "11111111-1111-4111-8111-111111111111";
const SECTION_ID = "22222222-2222-4222-8222-222222222222";

beforeEach(() => {
  vi.clearAllMocks();
  // clearAllMocks wipes the constructor's implementation; restore it so
  // `new Resend(key)` keeps returning an object with our send spy.
  ResendMock.mockImplementation(function () {
    return { emails: { send: sendMock } };
  });
  envMock.SUPABASE_SERVICE_ROLE_KEY = "svc";
  envMock.RESEND_API_KEY = undefined;
  envMock.RESEND_FROM_EMAIL = undefined;
  envMock.VITE_SUPABASE_URL = "https://test.supabase.co";
  formQuery = makeQueryBuilder({
    data: { content: { notificationEmail: "owner@example.com", emailSubject: "Stored subject" } },
    error: null,
  });
  createClientMock.mockReturnValue({ from: vi.fn(() => formQuery) });
  sendMock.mockResolvedValue({ error: null });
});

afterEach(() => {
  envMock.RESEND_API_KEY = undefined;
  envMock.RESEND_FROM_EMAIL = undefined;
});

describe("POST /submit-form", () => {
  it("uses stored notification settings and ignores all submitted metadata", async () => {
    envMock.RESEND_API_KEY = "re_key";
    formQuery.maybeSingle.mockResolvedValue({ data: { content: {
      notificationEmail: "owner@example.com",
      emailSubject: "Stored subject",
      formTitle: "Stored title",
      fields: [{ id: "name", label: "Stored label", type: "text" }],
    } }, error: null });
    const response = await request(makeApp()).post("/api/v1/submit-form").send({
      pageId: PAGE_ID, sectionId: SECTION_ID, formData: { name: "<script>value</script>" },
      notificationEmail: "attacker@example.com", emailSubject: "Attacker subject",
      pageTitle: "Attacker page", formTitle: "Attacker title",
      fields: [{ id: "name", label: "Attacker label", type: "text" }],
    });
    expect(response.status).toBe(200);
    const email = sendMock.mock.calls[0]?.[0] as { to: string[]; subject: string; html: string };
    expect(email.to).toEqual(["owner@example.com"]);
    expect(email.subject).toBe("Stored subject");
    expect(email.html).toContain("Stored title");
    expect(email.html).toContain("Stored label");
    expect(email.html).toContain("&lt;script&gt;value&lt;/script&gt;");
    expect(email.html).not.toContain("Attacker");
    expect(formQuery.eq.mock.calls).toEqual([
      ["id", SECTION_ID], ["page_id", PAGE_ID], ["type", "form"],
      ["visible", true], ["pages_v2.status", "published"],
    ]);
    expect(formQuery.select).toHaveBeenCalledWith("content, pages_v2!inner(id)");
  });

  it("rejects missing section identity before resolving a recipient", async () => {
    const response = await request(makeApp()).post("/api/v1/submit-form")
      .send({ pageId: PAGE_ID, formData: {}, notificationEmail: "attacker@example.com" });
    expect(response.status).toBe(400);
    expect(createClientMock).not.toHaveBeenCalled();
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("does not send when the page/visible published form lookup finds no match", async () => {
    envMock.RESEND_API_KEY = "re_key";
    formQuery.maybeSingle.mockResolvedValue({ data: null, error: null });
    const response = await request(makeApp()).post("/api/v1/submit-form")
      .send({ pageId: PAGE_ID, sectionId: SECTION_ID, formData: {} });
    expect(response.status).toBe(404);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("fails closed on lookup errors", async () => {
    envMock.RESEND_API_KEY = "re_key";
    formQuery.maybeSingle.mockResolvedValue({ data: null, error: { message: "database unavailable" } });
    const response = await request(makeApp()).post("/api/v1/submit-form")
      .send({ pageId: PAGE_ID, sectionId: SECTION_ID, formData: {} });
    expect(response.status).toBe(500);
    expect(sendMock).not.toHaveBeenCalled();
  });

  // L-2a: a malformed stored config (e.g. a legacy non-email notificationEmail)
  // must degrade like a missing form (404), not 500 the whole endpoint — see
  // loadPublishedFormConfig's safeParse in services/form-config.ts.
  it("treats invalid stored configuration as an unavailable form, not a 500", async () => {
    envMock.RESEND_API_KEY = "re_key";
    formQuery.maybeSingle.mockResolvedValue({ data: { content: { notificationEmail: "invalid" } }, error: null });
    const response = await request(makeApp()).post("/api/v1/submit-form")
      .send({ pageId: PAGE_ID, sectionId: SECTION_ID, formData: {} });
    expect(response.status).toBe(404);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("fails closed when the server cannot perform the lookup", async () => {
    envMock.SUPABASE_SERVICE_ROLE_KEY = undefined;
    const response = await request(makeApp()).post("/api/v1/submit-form")
      .send({ pageId: PAGE_ID, sectionId: SECTION_ID, formData: {} });
    expect(response.status).toBe(500);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("400s when the required formData is missing", async () => {
    const res = await request(makeApp())
      .post("/api/v1/submit-form")
      .send({ pageId: PAGE_ID, sectionId: SECTION_ID });

    expect(res.status).toBe(400);
  });

  it("200s without sending when no notificationEmail is provided", async () => {
    formQuery.maybeSingle.mockResolvedValue({ data: { content: {} }, error: null });
    const res = await request(makeApp())
      .post("/api/v1/submit-form")
      .send({ pageId: PAGE_ID, sectionId: SECTION_ID, formData: { name: "x" } });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      message: "Form received (no email configured)",
    });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("503s when RESEND_API_KEY is unset", async () => {
    envMock.RESEND_API_KEY = undefined;
    const res = await request(makeApp())
      .post("/api/v1/submit-form")
      .send({ pageId: PAGE_ID, sectionId: SECTION_ID, formData: { name: "x" }, notificationEmail: "to@b.com" });

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ success: false, error: "Form delivery is temporarily unavailable" });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("500s when Resend returns an error", async () => {
    envMock.RESEND_API_KEY = "re_key";
    sendMock.mockResolvedValue({ error: { message: "x" } });
    const res = await request(makeApp())
      .post("/api/v1/submit-form")
      .send({ pageId: PAGE_ID, sectionId: SECTION_ID, formData: { name: "x" }, notificationEmail: "to@b.com" });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, error: "Failed to send notification email" });
  });

  it("200s and sends when Resend resolves without an error", async () => {
    envMock.RESEND_API_KEY = "re_key";
    sendMock.mockResolvedValue({ error: null });
    const res = await request(makeApp())
      .post("/api/v1/submit-form")
      .send({ pageId: PAGE_ID, sectionId: SECTION_ID, formData: { name: "x" }, notificationEmail: "to@b.com" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
    expect(sendMock).toHaveBeenCalled();
  });

  it("500s when Resend throws", async () => {
    envMock.RESEND_API_KEY = "re_key";
    sendMock.mockRejectedValue(new Error("network down"));
    const res = await request(makeApp())
      .post("/api/v1/submit-form")
      .send({ pageId: PAGE_ID, sectionId: SECTION_ID, formData: { name: "x" }, notificationEmail: "to@b.com" });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, error: "Failed to send notification email" });
  });

  // M3: a Resend call that never settles must not hold the request (and its
  // rate-limit slot) open indefinitely — it's raced against a bounded timeout
  // and treated like any other send failure. The deadline is injectable
  // (`app.locals.resendSendTimeoutMs`; production uses 10 s), so this drives the
  // real timer path with a 25 ms deadline rather than waiting out the real one
  // (fake timers hang supertest's real socket I/O).
  it("500s via the existing failure path when Resend never resolves", async () => {
    envMock.RESEND_API_KEY = "re_key";
    sendMock.mockImplementation(() => new Promise(() => { /* never settles */ }));
    const app = makeApp();
    app.locals.resendSendTimeoutMs = 25;
    const res = await request(app)
      .post("/api/v1/submit-form")
      .send({ pageId: PAGE_ID, sectionId: SECTION_ID, formData: { name: "x" }, notificationEmail: "to@b.com" });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, error: "Failed to send notification email" });
  });
});


describe("form submission bounds", () => {
  it.each([{}, { unknown: "value" }, { name: "" }, { name: "x".repeat(10001) }])("rejects invalid values %j", async (formData) => {
    envMock.RESEND_API_KEY = "re_key";
    formQuery.maybeSingle.mockResolvedValue({ data: { content: {
      notificationEmail: "owner@example.com", fields: [{ id: "name", label: "Name", type: "text", required: true }],
    } }, error: null });
    const response = await request(makeApp()).post("/api/v1/submit-form").send({ pageId: PAGE_ID, sectionId: SECTION_ID, formData });
    expect(response.status).toBe(400);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it.each([
    ["an oversized array of invalid items", { tags: Array.from({ length: 50_000 }, () => 1) }],
    ["too many fields with invalid values", Object.fromEntries(Array.from({ length: 50_000 }, (_, i) => ["f" + String(i), {}]))],
  ])("rejects %s without a per-element issue list", async (_label, formData) => {
    const response = await request(makeApp()).post("/api/v1/submit-form").send({ pageId: PAGE_ID, sectionId: SECTION_ID, formData });
    expect(response.status).toBe(400);
    expect(JSON.stringify(response.body).length).toBeLessThan(2_000);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("still accepts a bounded multi-value field", async () => {
    envMock.RESEND_API_KEY = "re_key";
    sendMock.mockResolvedValue({ data: { id: "e1" }, error: null });
    formQuery.maybeSingle.mockResolvedValue({ data: { content: {
      notificationEmail: "owner@example.com", fields: [{ id: "styles", label: "Styles", type: "checkbox" }],
    } }, error: null });
    const response = await request(makeApp()).post("/api/v1/submit-form")
      .send({ pageId: PAGE_ID, sectionId: SECTION_ID, formData: { styles: ["Bachata", "Salsa"] } });
    expect(response.status).toBe(200);
  });
});

describe("editor / exported submit-form share one validation and subject rule", () => {
  it("rejects an empty array for a required multi-select", async () => {
    envMock.RESEND_API_KEY = "re_key";
    formQuery.maybeSingle.mockResolvedValue({ data: { content: {
      notificationEmail: "owner@example.com", fields: [{ id: "styles", label: "Styles", type: "checkbox", required: true }],
    } }, error: null });
    const response = await request(makeApp()).post("/api/v1/submit-form")
      .send({ pageId: PAGE_ID, sectionId: SECTION_ID, formData: { styles: [] } });
    expect(response.status).toBe(400);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("keeps the plain-text subject unescaped (the HTML body stays escaped)", async () => {
    envMock.RESEND_API_KEY = "re_key";
    formQuery.maybeSingle.mockResolvedValue({ data: { content: {
      notificationEmail: "owner@example.com", formTitle: "Q&A <night>", fields: [{ id: "name", label: "Name", type: "text" }],
    } }, error: null });
    const response = await request(makeApp()).post("/api/v1/submit-form")
      .send({ pageId: PAGE_ID, sectionId: SECTION_ID, formData: { name: "x" } });
    expect(response.status).toBe(200);
    const email = sendMock.mock.calls[0]?.[0] as { subject: string; html: string };
    expect(email.subject).toBe("New Form Submission: Q&A <night>");
    expect(email.html).toContain("Q&amp;A &lt;night&gt;");
  });

  it("the exported server.js's isMissingValue answers exactly like the editor's", () => {
    const template = EXPRESS_SERVER_TEMPLATE;
    const startAt = template.indexOf("function isMissingValue(value) {");
    expect(startAt).toBeGreaterThan(-1);
    const source = template.slice(startAt, template.indexOf("\n}\n", startAt) + 3);
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluates our own template source, not input
    const inline = new Function(`${source}\nreturn isMissingValue;`)() as (value: unknown) => boolean;
    for (const sample of [undefined, null, "", false, [], 0, true, "x", ["a"], 12, " "]) {
      expect(inline(sample)).toBe(isMissingValue(sample));
    }
    expect(inline([])).toBe(true);
  });
});
