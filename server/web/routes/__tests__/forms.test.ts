// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import express from "express";
import request from "supertest";
const { send, lookup, eq } = vi.hoisted(() => ({ send: vi.fn(), lookup: vi.fn(), eq: vi.fn() }));
vi.mock("../../config/env.js", () => ({ env: { SUPABASE_SERVICE_ROLE_KEY: "test", VITE_SUPABASE_URL: "https://example.test" } }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => {
  const query = { select: () => query, eq: (...args: unknown[]) => { eq(...args); return query; }, abortSignal: () => query, maybeSingle: lookup };
  return { from: () => query };
} }));
vi.mock("../../middleware/rate-limit.js", () => ({ formLimiter: (_req: unknown, _res: unknown, next: () => void) => { next(); } }));
vi.mock("resend", () => ({ Resend: class { emails = { send }; } }));
import { formRoutes } from "../forms.js";
const pageId = "123e4567-e89b-12d3-a456-426614174000";
const sectionId = "223e4567-e89b-12d3-a456-426614174000";
const saved = { notificationEmail: "owner@example.com", emailSubject: "Saved subject", formTitle: "Contact", fields: [{ id: "name", label: "Your name", type: "text", required: true }] };
const app = express().use(express.json()).use("/api/v1", formRoutes);
beforeEach(() => {
  vi.clearAllMocks(); vi.stubEnv("RESEND_API_KEY", "test");
  send.mockResolvedValue({ error: null }); lookup.mockResolvedValue({ data: { content: saved }, error: null });
});
afterEach(() => vi.unstubAllEnvs());
function submit(extra: object = {}) { return request(app).post("/api/v1/submit-form").send({ pageId, sectionId, formData: { name: "Visitor" }, ...extra }); }
describe("saved form configuration", () => {
  it("ignores injected notification metadata and scopes the lookup to the saved visible form", async () => {
    const res = await submit({ notificationEmail: "victim@evil.test", emailSubject: "Injected", fields: [{ id: "name", label: "Injected" }] });
    expect(res.status).toBe(200); expect(send).toHaveBeenCalledWith(expect.objectContaining({ to: [saved.notificationEmail], subject: saved.emailSubject }));
    expect(eq.mock.calls).toEqual([["id", sectionId], ["page_id", pageId], ["type", "form"], ["visible", true]]);
    expect(send.mock.calls[0]?.[0].html).toContain("Your name"); expect(send.mock.calls[0]?.[0].html).not.toContain("Injected");
  });
  it("escapes submitted HTML", async () => {
    await submit({ formData: { name: "<img src=x onerror=alert(1)>" } });
    expect(send.mock.calls[0]?.[0].html).toContain("&lt;img"); expect(send.mock.calls[0]?.[0].html).not.toContain("<img");
  });
  it.each([{ formData: {} }, { formData: { unknown: "x" } }, { formData: { name: "x".repeat(10001) } }, { sectionId: "wrong" }])("rejects invalid values/identity: %j", async (payload) => {
    expect((await submit(payload)).status).toBe(400); expect(send).not.toHaveBeenCalled();
  });
  it("does not send for a missing or cross-page form", async () => {
    lookup.mockResolvedValue({ data: null, error: null }); expect((await submit()).status).toBe(404); expect(send).not.toHaveBeenCalled();
  });
  it("reports lookup outages", async () => {
    lookup.mockResolvedValue({ data: null, error: { message: "offline" } }); expect((await submit()).status).toBe(503);
  });
  it("does not claim delivery when the mail provider is unconfigured", async () => {
    vi.stubEnv("RESEND_API_KEY", ""); expect((await submit()).status).toBe(503); expect(send).not.toHaveBeenCalled();
  });
  it("supports explicitly notification-free forms", async () => {
    lookup.mockResolvedValue({ data: { content: { ...saved, notificationEmail: "" } }, error: null });
    expect((await submit()).status).toBe(200); expect(send).not.toHaveBeenCalled();
  });
  it("returns a safe error on provider failure", async () => {
    send.mockRejectedValue(new Error("secret")); const res = await submit(); expect(res.status).toBe(500); expect(JSON.stringify(res.body)).not.toContain("secret");
  });
});
