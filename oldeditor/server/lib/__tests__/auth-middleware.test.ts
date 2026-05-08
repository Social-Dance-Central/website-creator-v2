// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Mocks (must be before imports) ──────────────────────────────────────────

vi.mock("../webapp-generator.js", () => ({
  generateWebapp: vi.fn(),
}));

vi.mock("../github-push.js", () => ({
  pushToGitHub: vi.fn(),
}));

vi.mock("../export-cache.js", () => ({
  storeExport: vi.fn(),
  getExport: vi.fn(),
  deleteExport: vi.fn(),
}));

vi.mock("../htmlUtils.js", () => ({
  escapeHtml: vi.fn((s: string) => s),
  formatFieldValue: vi.fn((v: any) => String(v ?? "Not provided")),
}));

vi.mock("../../config/env.js", () => ({
  RESEND_FROM_EMAIL: "noreply@test.com",
}));

vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(function () {
    return { emails: { send: vi.fn() } };
  }),
}));

vi.mock("../github-auth.js", () => ({
  getInstallationAccessToken: vi.fn(),
  getInstallationOwner: vi.fn(),
}));

// ── Imports (after mocks) ───────────────────────────────────────────────────

import { createRequireAuth } from "../route-handlers.js";

// ── Helpers ─────────────────────────────────────────────────────────────────

function mockReq(overrides: Record<string, any> = {}): any {
  return {
    body: {},
    headers: {},
    params: {},
    ...overrides,
  };
}

function mockRes(): any {
  const res: any = {};
  res.status = vi.fn().mockReturnValue(res);
  res.json = vi.fn().mockReturnValue(res);
  return res;
}

// ── Tests ───────────────────────────────────────────────────────────────────

describe("auth middleware (requireAuth)", () => {
  let mockGetUser: ReturnType<typeof vi.fn>;
  let mockSupabase: { auth: { getUser: ReturnType<typeof vi.fn> } };
  let requireAuth: ReturnType<typeof createRequireAuth>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetUser = vi.fn();
    mockSupabase = { auth: { getUser: mockGetUser } };
    requireAuth = createRequireAuth(mockSupabase);
  });

  // ── Valid JWT passes through ────────────────────────────────────────────

  describe("valid JWT passes through (calls next())", () => {
    it("calls next() when token resolves to a valid user", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: { id: "user-42", email: "dancer@example.com" } },
        error: null,
      });

      const req = mockReq({ headers: { authorization: "Bearer valid-jwt-token" } });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });

    it("attaches user id and email to the request object", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: { id: "user-42", email: "dancer@example.com" } },
        error: null,
      });

      const req = mockReq({ headers: { authorization: "Bearer valid-jwt-token" } });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      expect(req.user).toEqual({ id: "user-42", email: "dancer@example.com" });
    });

    it("passes the extracted token (not the full header) to getUser", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: { id: "u-1", email: "a@b.com" } },
        error: null,
      });

      const req = mockReq({ headers: { authorization: "Bearer my-secret-token" } });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      expect(mockGetUser).toHaveBeenCalledWith("my-secret-token");
    });
  });

  // ── Missing Authorization header returns 401 ──────────────────────────

  describe("missing Authorization header returns 401", () => {
    it("returns 401 when authorization header is completely absent", async () => {
      const req = mockReq({ headers: {} });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({
        error: "Unauthorized: Missing or invalid authorization header",
      });
      expect(next).not.toHaveBeenCalled();
    });

    it("does not call Supabase getUser when header is missing", async () => {
      const req = mockReq({ headers: {} });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      expect(mockGetUser).not.toHaveBeenCalled();
    });

    it("returns 401 when authorization header is undefined", async () => {
      const req = mockReq({ headers: { authorization: undefined } });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });
  });

  // ── Malformed/invalid Bearer token returns 401 ────────────────────────

  describe("malformed or invalid Bearer token returns 401", () => {
    it("returns 401 when authorization header uses Basic scheme", async () => {
      const req = mockReq({ headers: { authorization: "Basic abc123" } });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({
        error: "Unauthorized: Missing or invalid authorization header",
      });
      expect(next).not.toHaveBeenCalled();
    });

    it("returns 401 when authorization header is a bare token without Bearer prefix", async () => {
      const req = mockReq({ headers: { authorization: "some-token-without-prefix" } });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({
        error: "Unauthorized: Missing or invalid authorization header",
      });
      expect(next).not.toHaveBeenCalled();
    });

    it("returns 401 when authorization header is an empty string", async () => {
      const req = mockReq({ headers: { authorization: "" } });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it("does not call getUser for malformed headers", async () => {
      const req = mockReq({ headers: { authorization: "Token xyz" } });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      expect(mockGetUser).not.toHaveBeenCalled();
    });
  });

  // ── Token without valid Supabase user returns 401 ─────────────────────

  describe("token without valid Supabase user returns 401", () => {
    it("returns 401 when getUser returns an error object", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: null },
        error: { message: "jwt expired" },
      });

      const req = mockReq({ headers: { authorization: "Bearer expired-token" } });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: "Unauthorized: Invalid token" });
      expect(next).not.toHaveBeenCalled();
    });

    it("returns 401 when getUser returns null user with no error", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: null },
        error: null,
      });

      const req = mockReq({ headers: { authorization: "Bearer unknown-user-token" } });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: "Unauthorized: Invalid token" });
      expect(next).not.toHaveBeenCalled();
    });

    it("returns 401 when getUser throws an Error", async () => {
      mockGetUser.mockRejectedValue(new Error("network timeout"));

      const req = mockReq({ headers: { authorization: "Bearer some-token" } });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({
        error: "Unauthorized: Token validation failed",
      });
      expect(next).not.toHaveBeenCalled();
    });

    it("returns 401 when getUser throws a non-Error value", async () => {
      mockGetUser.mockRejectedValue("connection reset");

      const req = mockReq({ headers: { authorization: "Bearer some-token" } });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({
        error: "Unauthorized: Token validation failed",
      });
      expect(next).not.toHaveBeenCalled();
    });
  });

  // ── Error response format: JSON with message field ────────────────────

  describe("error response format: JSON with error message field", () => {
    it("returns JSON with an 'error' string field for missing header", async () => {
      const req = mockReq({ headers: {} });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      const responseBody = res.json.mock.calls[0][0];
      expect(responseBody).toHaveProperty("error");
      expect(typeof responseBody.error).toBe("string");
    });

    it("returns JSON with an 'error' string field for invalid token", async () => {
      mockGetUser.mockResolvedValue({
        data: { user: null },
        error: { message: "bad token" },
      });

      const req = mockReq({ headers: { authorization: "Bearer bad-token" } });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      const responseBody = res.json.mock.calls[0][0];
      expect(responseBody).toHaveProperty("error");
      expect(typeof responseBody.error).toBe("string");
    });

    it("returns JSON with an 'error' string field for thrown exceptions", async () => {
      mockGetUser.mockRejectedValue(new Error("crash"));

      const req = mockReq({ headers: { authorization: "Bearer a-token" } });
      const res = mockRes();
      const next = vi.fn();

      await requireAuth(req, res, next);

      const responseBody = res.json.mock.calls[0][0];
      expect(responseBody).toHaveProperty("error");
      expect(typeof responseBody.error).toBe("string");
    });

    it("all 401 responses use consistent JSON shape (single error key)", async () => {
      // Missing header
      const res1 = mockRes();
      await requireAuth(mockReq({ headers: {} }), res1, vi.fn());
      const body1 = res1.json.mock.calls[0][0];
      expect(Object.keys(body1)).toEqual(["error"]);

      // Invalid token
      mockGetUser.mockResolvedValue({ data: { user: null }, error: { message: "x" } });
      const res2 = mockRes();
      await requireAuth(
        mockReq({ headers: { authorization: "Bearer x" } }),
        res2,
        vi.fn(),
      );
      const body2 = res2.json.mock.calls[0][0];
      expect(Object.keys(body2)).toEqual(["error"]);

      // Exception
      mockGetUser.mockRejectedValue(new Error("fail"));
      const res3 = mockRes();
      await requireAuth(
        mockReq({ headers: { authorization: "Bearer y" } }),
        res3,
        vi.fn(),
      );
      const body3 = res3.json.mock.calls[0][0];
      expect(Object.keys(body3)).toEqual(["error"]);
    });
  });
});
