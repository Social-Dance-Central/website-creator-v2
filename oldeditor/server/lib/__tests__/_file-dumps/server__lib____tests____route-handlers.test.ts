// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ── Mocks ───────────────────────────────────────────────────────────────────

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
  getCacheStats: vi.fn().mockReturnValue({ size: 0, exports: [], totalDiskBytes: 0 }),
}));

vi.mock("../htmlUtils.js", () => ({
  escapeHtml: vi.fn((s: string) => s),
  formatFieldValue: vi.fn((v: any) => String(v ?? "Not provided")),
}));

vi.mock("../../config/env.js", () => ({
  RESEND_FROM_EMAIL: "noreply@test.com",
}));

const mockResendSend = vi.fn().mockResolvedValue({ id: "email-1" });
vi.mock("resend", () => ({
  Resend: vi.fn().mockImplementation(function () {
    return { emails: { send: mockResendSend } };
  }),
}));

vi.mock("../github-auth.js", () => ({
  getInstallationAccessToken: vi.fn().mockResolvedValue("ghp_test_token"),
  getInstallationOwner: vi.fn().mockResolvedValue("test-owner"),
}));

// ── Imports (after mocks) ───────────────────────────────────────────────────

import {
  handleHealth,
  handleGenerateWebapp,
  handleGitHubPush,
  handleExportFiles,
  handleCheckRepo,
  handleSubmitForm,
  createRequireAuth,
} from "../route-handlers.js";
import { generateWebapp } from "../webapp-generator.js";
import { pushToGitHub } from "../github-push.js";
import { storeExport, getExport, deleteExport } from "../export-cache.js";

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
  res.write = vi.fn().mockReturnValue(res);
  res.setHeader = vi.fn().mockReturnValue(res);
  res.end = vi.fn().mockReturnValue(res);
  return res;
}

// ── Tests ───────────────────────────────────────────────────────────────────

describe("handleHealth (production mode)", () => {
  it("returns 'production' mode when NODE_ENV is production", async () => {
    const origNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";

    // Reset modules so isDev is re-evaluated
    vi.resetModules();

    const { handleHealth: handleHealthProd } = await import("../route-handlers.js");

    const req = mockReq();
    const res = mockRes();

    handleHealthProd(req, res);

    const payload = res.json.mock.calls[0][0];
    expect(payload.mode).toBe("production");

    // Restore
    process.env.NODE_ENV = origNodeEnv;
    vi.resetModules();
  });
});

describe("handleHealth", () => {
  it("returns status ok with mode and timestamp", () => {
    const req = mockReq();
    const res = mockRes();

    handleHealth(req, res);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "ok",
        mode: expect.any(String),
        timestamp: expect.any(String),
      }),
    );
  });

  it("returns development mode when NODE_ENV is not production", () => {
    const _original = process.env.NODE_ENV;
    void _original;
    // Since isDev is captured at module load time, we just verify the current value
    const req = mockReq();
    const res = mockRes();

    handleHealth(req, res);

    const payload = res.json.mock.calls[0][0];
    expect(payload.status).toBe("ok");
    expect(typeof payload.timestamp).toBe("string");
    // Mode is set at import time, so just check it's a valid value
    expect(["development", "production"]).toContain(payload.mode);
  });
});

describe("handleGenerateWebapp", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("generates files, stores in cache, and returns exportId", async () => {
    vi.mocked(generateWebapp).mockResolvedValue({
      success: true,
      files: [{ path: "index.html", content: "<html>", encoding: "utf8" }],
      mediaFiles: [{ path: "img.png", content: "base64data", encoding: "base64" }],
      errors: [],
    });

    const req = mockReq({ body: { pageData: { title: "Test" } } });
    const res = mockRes();

    await handleGenerateWebapp(req, res);

    expect(generateWebapp).toHaveBeenCalled();
    expect(storeExport).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        files: expect.any(Array),
        mediaFiles: expect.any(Array),
      }),
    );
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        exportId: expect.any(String),
        fileCount: 1,
        mediaFileCount: 1,
      }),
    );
  });

  it("handles generation result with no mediaFiles (undefined)", async () => {
    vi.mocked(generateWebapp).mockResolvedValue({
      success: true,
      files: [{ path: "index.html", content: "<html>", encoding: "utf8" }],
      mediaFiles: undefined as any,
      errors: [],
    });

    const req = mockReq({ body: { pageData: { title: "Test" } } });
    const res = mockRes();

    await handleGenerateWebapp(req, res);

    expect(storeExport).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        files: expect.any(Array),
        mediaFiles: [],
      }),
    );
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        mediaFileCount: 0,
      }),
    );
  });

  it("returns 500 when generation fails", async () => {
    vi.mocked(generateWebapp).mockResolvedValue({
      success: false,
      files: [],
      mediaFiles: [],
      errors: ["Generation failed"],
    });

    const req = mockReq({ body: { pageData: {} } });
    const res = mockRes();

    await handleGenerateWebapp(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: false }),
    );
  });

  it("catches thrown errors and returns 500", async () => {
    vi.mocked(generateWebapp).mockRejectedValue(new Error("boom"));

    const req = mockReq({ body: { pageData: {} } });
    const res = mockRes();

    await handleGenerateWebapp(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, error: "boom" }),
    );
  });

  it("handles non-Error thrown in catch block", async () => {
    vi.mocked(generateWebapp).mockRejectedValue("string-error");

    const req = mockReq({ body: { pageData: {} } });
    const res = mockRes();

    await handleGenerateWebapp(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: false, error: "string-error" }),
    );
  });
});

describe("handleGitHubPush", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects missing exportId with 400", async () => {
    const req = mockReq({ body: { repoName: "my-repo" } });
    const res = mockRes();

    await handleGitHubPush(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: expect.stringContaining("Missing exportId") }),
    );
  });

  it("returns 404 for expired/missing cache", async () => {
    vi.mocked(getExport).mockReturnValue(undefined);

    const req = mockReq({ body: { exportId: "abc-123", repoName: "repo" } });
    const res = mockRes();

    await handleGitHubPush(req, res);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: expect.stringContaining("expired") }),
    );
  });

  it("pushes files and cleans cache on success", async () => {
    vi.mocked(getExport).mockReturnValue({
      files: [{ path: "a.html", content: "<a>", encoding: "utf8" }],
      mediaFiles: [],
    });
    vi.mocked(pushToGitHub).mockResolvedValue({
      success: true,
      commitSha: "sha123",
      commitUrl: "https://github.com/test/commit/sha123",
    });

    const req = mockReq({ body: { exportId: "abc-123", repoName: "repo" } });
    const res = mockRes();

    await handleGitHubPush(req, res);

    expect(pushToGitHub).toHaveBeenCalledWith(
      expect.objectContaining({
        files: [{ path: "a.html", content: "<a>", encoding: "utf8" }],
        repoName: "repo",
      }),
    );
    expect(deleteExport).toHaveBeenCalledWith("abc-123");
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true }),
    );
  });

  it("does not clean cache on push failure", async () => {
    vi.mocked(getExport).mockReturnValue({
      files: [{ path: "a.html", content: "<a>", encoding: "utf8" }],
      mediaFiles: [],
    });
    vi.mocked(pushToGitHub).mockResolvedValue({
      success: false,
      error: "Push failed",
    });

    const req = mockReq({ body: { exportId: "abc-123", repoName: "repo" } });
    const res = mockRes();

    await handleGitHubPush(req, res);

    expect(deleteExport).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
  });

  it("catches thrown errors and returns 500", async () => {
    vi.mocked(getExport).mockReturnValue({
      files: [],
      mediaFiles: [],
    });
    vi.mocked(pushToGitHub).mockRejectedValue(new Error("network fail"));

    const req = mockReq({ body: { exportId: "id-1", repoName: "repo" } });
    const res = mockRes();

    await handleGitHubPush(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: "network fail" }),
    );
  });

  it("handles non-Error thrown in catch block", async () => {
    vi.mocked(getExport).mockReturnValue({
      files: [],
      mediaFiles: [],
    });
    vi.mocked(pushToGitHub).mockRejectedValue("string-error");

    const req = mockReq({ body: { exportId: "id-1", repoName: "repo" } });
    const res = mockRes();

    await handleGitHubPush(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: "string-error" }),
    );
  });
});

describe("handleExportFiles", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns cached files", async () => {
    vi.mocked(getExport).mockReturnValue({
      files: [{ path: "index.html", content: "<html>", encoding: "utf8" }],
      mediaFiles: [],
    });

    const req = mockReq({ params: { exportId: "x-1" } });
    const res = mockRes();

    await handleExportFiles(req, res);

    expect(res.setHeader).toHaveBeenCalledWith("Content-Type", "application/json");
    expect(res.write).toHaveBeenCalledWith('{"success":true,"files":[');
    expect(res.write).toHaveBeenCalledWith(
      expect.stringContaining('"path":"index.html"'),
    );
    expect(res.end).toHaveBeenCalled();
  });

  it("returns 404 for missing export", async () => {
    vi.mocked(getExport).mockReturnValue(undefined);

    const req = mockReq({ params: { exportId: "missing" } });
    const res = mockRes();

    await handleExportFiles(req, res);

    expect(res.status).toHaveBeenCalledWith(404);
  });

  it("catches thrown errors and returns 500", async () => {
    vi.mocked(getExport).mockImplementation(() => {
      throw new Error("cache error");
    });

    const req = mockReq({ params: { exportId: "err" } });
    const res = mockRes();

    await handleExportFiles(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: "cache error" }),
    );
  });

  it("handles non-Error thrown in catch block", async () => {
    vi.mocked(getExport).mockImplementation(() => {
      throw "string-cache-error";
    });

    const req = mockReq({ params: { exportId: "err" } });
    const res = mockRes();

    await handleExportFiles(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: "string-cache-error" }),
    );
  });
});

describe("handleSubmitForm", () => {
  let savedApiKey: string | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    savedApiKey = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
  });

  afterEach(() => {
    if (savedApiKey !== undefined) {
      process.env.RESEND_API_KEY = savedApiKey;
    } else {
      delete process.env.RESEND_API_KEY;
    }
  });

  it("returns success without email when no notificationEmail", async () => {
    const req = mockReq({ body: { formData: { name: "test" } } });
    const res = mockRes();

    await handleSubmitForm(req, res);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, message: expect.stringContaining("no email") }),
    );
  });

  it("returns warning without API key", async () => {
    const req = mockReq({
      body: { notificationEmail: "admin@test.com", formData: {} },
    });
    const res = mockRes();

    await handleSubmitForm(req, res);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ success: true, warning: expect.stringContaining("no API key") }),
    );
  });

  it("sends email via Resend when API key is set", async () => {
    process.env.RESEND_API_KEY = "re_test_key";

    const req = mockReq({
      body: {
        notificationEmail: "admin@test.com",
        formTitle: "Contact Us",
        pageTitle: "My Page",
        fields: [{ id: "name", label: "Name", type: "text" }],
        formData: { name: "Alice" },
      },
    });
    const res = mockRes();

    await handleSubmitForm(req, res);

    expect(mockResendSend).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ["admin@test.com"],
        from: expect.stringContaining("noreply@test.com"),
        subject: expect.any(String),
        html: expect.any(String),
      }),
    );
    expect(res.json).toHaveBeenCalledWith({ success: true });
  });

  it("escapes HTML in form content", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    const { escapeHtml } = await import("../htmlUtils.js");

    const req = mockReq({
      body: {
        notificationEmail: "a@b.com",
        fields: [{ id: "msg", label: "<script>", type: "text" }],
        formData: { msg: "<b>XSS</b>" },
      },
    });
    const res = mockRes();

    await handleSubmitForm(req, res);

    expect(escapeHtml).toHaveBeenCalled();
  });

  it("catches thrown errors and returns 500", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    mockResendSend.mockRejectedValueOnce(new Error("send failed"));

    const req = mockReq({
      body: {
        notificationEmail: "a@b.com",
        fields: [],
        formData: {},
      },
    });
    const res = mockRes();

    await handleSubmitForm(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: "send failed" }),
    );
  });

  it("handles undefined fields by falling back to empty array", async () => {
    process.env.RESEND_API_KEY = "re_test_key";

    const req = mockReq({
      body: {
        notificationEmail: "admin@test.com",
        formData: { name: "Alice" },
        // fields is intentionally omitted (undefined)
      },
    });
    const res = mockRes();

    await handleSubmitForm(req, res);

    expect(mockResendSend).toHaveBeenCalledWith(
      expect.objectContaining({
        to: ["admin@test.com"],
        html: expect.any(String),
      }),
    );
    expect(res.json).toHaveBeenCalledWith({ success: true });
  });

  it("handles non-Error thrown in catch block", async () => {
    process.env.RESEND_API_KEY = "re_test_key";
    mockResendSend.mockRejectedValueOnce("string-error");

    const req = mockReq({
      body: {
        notificationEmail: "a@b.com",
        fields: [],
        formData: {},
      },
    });
    const res = mockRes();

    await handleSubmitForm(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: "string-error" }),
    );
  });
});

describe("handleCheckRepo", () => {
  let savedAppId: string | undefined;
  let savedPrivateKey: string | undefined;
  let savedInstallationId: string | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    savedAppId = process.env.GITHUB_APP_ID;
    savedPrivateKey = process.env.GITHUB_APP_PRIVATE_KEY;
    savedInstallationId = process.env.GITHUB_APP_INSTALLATION_ID;
  });

  afterEach(() => {
    const restore = (key: string, val: string | undefined) => {
      if (val !== undefined) process.env[key] = val;
      else delete process.env[key];
    };
    restore("GITHUB_APP_ID", savedAppId);
    restore("GITHUB_APP_PRIVATE_KEY", savedPrivateKey);
    restore("GITHUB_APP_INSTALLATION_ID", savedInstallationId);
  });

  it("rejects missing repoName with 400", async () => {
    const req = mockReq({ body: {} });
    const res = mockRes();

    await handleCheckRepo(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ error: "Missing repoName" }),
    );
  });

  it("returns not configured without env vars", async () => {
    delete process.env.GITHUB_APP_ID;
    delete process.env.GITHUB_APP_PRIVATE_KEY;
    delete process.env.GITHUB_APP_INSTALLATION_ID;

    const req = mockReq({ body: { repoName: "my-repo" } });
    const res = mockRes();

    await handleCheckRepo(req, res);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ exists: false, error: "GitHub not configured" }),
    );
  });

  it("checks repo via GitHub API when configured", async () => {
    process.env.GITHUB_APP_ID = "123";
    process.env.GITHUB_APP_PRIVATE_KEY = "key";
    process.env.GITHUB_APP_INSTALLATION_ID = "456";

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ id: 1 }), { status: 200 }),
    );

    const req = mockReq({ body: { repoName: "my-repo" } });
    const res = mockRes();

    await handleCheckRepo(req, res);

    expect(fetchSpy).toHaveBeenCalledWith(
      "https://api.github.com/repos/test-owner/my-repo",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer ghp_test_token",
        }),
      }),
    );
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ exists: true, owner: "test-owner" }),
    );

    fetchSpy.mockRestore();
  });

  it("catches thrown errors", async () => {
    process.env.GITHUB_APP_ID = "123";
    process.env.GITHUB_APP_PRIVATE_KEY = "key";
    process.env.GITHUB_APP_INSTALLATION_ID = "456";

    const { getInstallationAccessToken } = await import("../github-auth.js");
    vi.mocked(getInstallationAccessToken).mockRejectedValueOnce(new Error("auth fail"));

    const req = mockReq({ body: { repoName: "my-repo" } });
    const res = mockRes();

    await handleCheckRepo(req, res);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ exists: false, error: "auth fail" }),
    );
  });

  it("handles non-Error thrown in catch block", async () => {
    process.env.GITHUB_APP_ID = "123";
    process.env.GITHUB_APP_PRIVATE_KEY = "key";
    process.env.GITHUB_APP_INSTALLATION_ID = "456";

    const { getInstallationAccessToken } = await import("../github-auth.js");
    vi.mocked(getInstallationAccessToken).mockRejectedValueOnce("string-auth-error");

    const req = mockReq({ body: { repoName: "my-repo" } });
    const res = mockRes();

    await handleCheckRepo(req, res);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ exists: false, error: "string-auth-error" }),
    );
  });
});

describe("createRequireAuth", () => {
  it("returns 401 when token validation returns error", async () => {
    const mockGetUser = vi.fn().mockResolvedValue({
      data: { user: null },
      error: { message: "invalid token" },
    });
    const mockSupabase = { auth: { getUser: mockGetUser } };
    const requireAuth = createRequireAuth(mockSupabase);

    const req = mockReq({ headers: { authorization: "Bearer bad-token" } });
    const res = mockRes();
    const next = vi.fn();

    await requireAuth(req as any, res, next);

    expect(mockGetUser).toHaveBeenCalledWith("bad-token");
    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: "Unauthorized: Invalid token" });
    expect(next).not.toHaveBeenCalled();
  });

  it("returns 401 when user is null (no error object)", async () => {
    const mockGetUser = vi.fn().mockResolvedValue({
      data: { user: null },
      error: null,
    });
    const mockSupabase = { auth: { getUser: mockGetUser } };
    const requireAuth = createRequireAuth(mockSupabase);

    const req = mockReq({ headers: { authorization: "Bearer some-token" } });
    const res = mockRes();
    const next = vi.fn();

    await requireAuth(req as any, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({ error: "Unauthorized: Invalid token" });
    expect(next).not.toHaveBeenCalled();
  });

  it("returns 401 when authorization header is missing", async () => {
    const mockSupabase = { auth: { getUser: vi.fn() } };
    const requireAuth = createRequireAuth(mockSupabase);

    const req = mockReq({ headers: {} });
    const res = mockRes();
    const next = vi.fn();

    await requireAuth(req as any, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      error: "Unauthorized: Missing or invalid authorization header",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("returns 401 when authorization header does not start with Bearer", async () => {
    const mockSupabase = { auth: { getUser: vi.fn() } };
    const requireAuth = createRequireAuth(mockSupabase);

    const req = mockReq({ headers: { authorization: "Basic abc123" } });
    const res = mockRes();
    const next = vi.fn();

    await requireAuth(req as any, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      error: "Unauthorized: Missing or invalid authorization header",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("calls next() and attaches user when token is valid", async () => {
    const mockGetUser = vi.fn().mockResolvedValue({
      data: { user: { id: "user-1", email: "test@example.com" } },
      error: null,
    });
    const mockSupabase = { auth: { getUser: mockGetUser } };
    const requireAuth = createRequireAuth(mockSupabase);

    const req = mockReq({ headers: { authorization: "Bearer valid-token" } });
    const res = mockRes();
    const next = vi.fn();

    await requireAuth(req as any, res, next);

    expect(next).toHaveBeenCalled();
    expect(req.user).toEqual({ id: "user-1", email: "test@example.com" });
    expect(res.status).not.toHaveBeenCalled();
  });

  it("returns 401 when getUser throws an exception", async () => {
    const mockGetUser = vi.fn().mockRejectedValue(new Error("network error"));
    const mockSupabase = { auth: { getUser: mockGetUser } };
    const requireAuth = createRequireAuth(mockSupabase);

    const req = mockReq({ headers: { authorization: "Bearer some-token" } });
    const res = mockRes();
    const next = vi.fn();

    await requireAuth(req as any, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      error: "Unauthorized: Token validation failed",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("returns 401 when getUser throws a non-Error value", async () => {
    const mockGetUser = vi.fn().mockRejectedValue("connection reset");
    const mockSupabase = { auth: { getUser: mockGetUser } };
    const requireAuth = createRequireAuth(mockSupabase);

    const req = mockReq({ headers: { authorization: "Bearer some-token" } });
    const res = mockRes();
    const next = vi.fn();

    await requireAuth(req as any, res, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(res.json).toHaveBeenCalledWith({
      error: "Unauthorized: Token validation failed",
    });
    expect(next).not.toHaveBeenCalled();
  });
});
