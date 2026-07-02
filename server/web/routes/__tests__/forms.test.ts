// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const { envMock } = vi.hoisted(() => ({
  envMock: { SUPABASE_SERVICE_ROLE_KEY: "svc" } as Record<string, string | undefined>,
}));
const { sendMock, ResendMock } = vi.hoisted(() => {
  const sendMock = vi.fn();
  const ResendMock = vi.fn(function () {
    return { emails: { send: sendMock } };
  });
  return { sendMock, ResendMock };
});

vi.mock("../../config/env.js", () => ({ env: envMock }));

vi.mock("../../middleware/rate-limit.js", () => ({
  uploadLimiter: (_q: any, _s: any, n: any) => n(),
  formLimiter: (_q: any, _s: any, n: any) => n(),
  exportLimiter: (_q: any, _s: any, n: any) => n(),
  globalLimiter: (_q: any, _s: any, n: any) => n(),
}));

vi.mock("resend", () => ({ Resend: ResendMock }));

import express from "express";
import request from "supertest";
import { formRoutes } from "../forms.js";

function makeApp() {
  const app = express();
  app.use(express.json());
  app.use("/api/v1", formRoutes);
  return app;
}

let savedApiKey: string | undefined;
let savedFromEmail: string | undefined;

beforeEach(() => {
  vi.clearAllMocks();
  // clearAllMocks wipes the constructor's implementation; restore it so
  // `new Resend(key)` keeps returning an object with our send spy.
  ResendMock.mockImplementation(function () {
    return { emails: { send: sendMock } };
  });
  envMock.SUPABASE_SERVICE_ROLE_KEY = "svc";
  savedApiKey = process.env.RESEND_API_KEY;
  savedFromEmail = process.env.RESEND_FROM_EMAIL;
});

afterEach(() => {
  if (savedApiKey === undefined) delete process.env.RESEND_API_KEY;
  else process.env.RESEND_API_KEY = savedApiKey;
  if (savedFromEmail === undefined) delete process.env.RESEND_FROM_EMAIL;
  else process.env.RESEND_FROM_EMAIL = savedFromEmail;
});

describe("POST /submit-form", () => {
  it("400s when the required formData is missing", async () => {
    const res = await request(makeApp())
      .post("/api/v1/submit-form")
      .send({ pageId: "page-1" });

    expect(res.status).toBe(400);
  });

  it("200s without sending when no notificationEmail is provided", async () => {
    const res = await request(makeApp())
      .post("/api/v1/submit-form")
      .send({ pageId: "page-1", formData: { name: "x" } });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      success: true,
      message: "Form received (no email configured)",
    });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("200s with a warning when RESEND_API_KEY is unset", async () => {
    delete process.env.RESEND_API_KEY;
    const res = await request(makeApp())
      .post("/api/v1/submit-form")
      .send({ pageId: "page-1", formData: { name: "x" }, notificationEmail: "to@b.com" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, warning: "Email not sent (no API key)" });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("500s when Resend returns an error", async () => {
    process.env.RESEND_API_KEY = "re_key";
    sendMock.mockResolvedValue({ error: { message: "x" } });
    const res = await request(makeApp())
      .post("/api/v1/submit-form")
      .send({ pageId: "page-1", formData: { name: "x" }, notificationEmail: "to@b.com" });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, error: "Failed to send notification email" });
  });

  it("200s and sends when Resend resolves without an error", async () => {
    process.env.RESEND_API_KEY = "re_key";
    sendMock.mockResolvedValue({ error: null });
    const res = await request(makeApp())
      .post("/api/v1/submit-form")
      .send({ pageId: "page-1", formData: { name: "x" }, notificationEmail: "to@b.com" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true });
    expect(sendMock).toHaveBeenCalled();
  });

  it("500s when Resend throws", async () => {
    process.env.RESEND_API_KEY = "re_key";
    sendMock.mockRejectedValue(new Error("network down"));
    const res = await request(makeApp())
      .post("/api/v1/submit-form")
      .send({ pageId: "page-1", formData: { name: "x" }, notificationEmail: "to@b.com" });

    expect(res.status).toBe(500);
    expect(res.body).toEqual({ success: false, error: "Failed to send notification email" });
  });
});
