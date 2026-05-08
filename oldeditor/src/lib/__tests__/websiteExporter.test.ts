import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ── Hoisted mock variables ──────────────────────────────────────────────────

const { mockGetSession, mockFile, mockGenerateAsync } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockFile: vi.fn(),
  mockGenerateAsync: vi.fn(),
}));

// ── Mocks ───────────────────────────────────────────────────────────────────

vi.mock("@/lib/supabase/externalClient", () => ({
  supabase: {
    auth: { getSession: mockGetSession },
  },
  SUPABASE_URL: "https://test.supabase.co",
  SUPABASE_ANON_KEY: "test-key",
}));

vi.mock("jszip", () => ({
  default: vi.fn().mockImplementation(function () {
    return { file: mockFile, generateAsync: mockGenerateAsync };
  }),
}));

// ── Imports (after mocks) ───────────────────────────────────────────────────

import { exportWebsiteToZip } from "@/lib/websiteExporter";
import type { Page } from "@/types/page";

// ── Helpers ─────────────────────────────────────────────────────────────────

const basePage: Page = {
  id: "page-1",
  title: "Test Site",
  sections: [],
} as unknown as Page;

function mockFetchResponses(...responses: Array<{ ok: boolean; status?: number; body?: any }>) {
  const fetchMock = vi.spyOn(globalThis, "fetch");
  for (const resp of responses) {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(resp.body ?? {}), {
        status: resp.status ?? (resp.ok ? 200 : 500),
        headers: { "Content-Type": "application/json" },
      }),
    );
  }
  return fetchMock;
}

// ── Test Suite ──────────────────────────────────────────────────────────────

describe("exportWebsiteToZip", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGenerateAsync.mockResolvedValue(new Blob(["zip-data"]));

    // Mock URL methods in jsdom
    if (typeof URL.createObjectURL !== "function") {
      (URL as any).createObjectURL = vi.fn().mockReturnValue("blob:fake-url");
    } else {
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:fake-url");
    }
    if (typeof URL.revokeObjectURL !== "function") {
      (URL as any).revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns error when not logged in", async () => {
    mockGetSession.mockResolvedValue({ data: { session: null } });

    const result = await exportWebsiteToZip({ page: basePage });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/logged in/i);
  });

  it("calls /api/generate-webapp with auth token", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    const fetchMock = mockFetchResponses(
      { ok: true, body: { success: true, exportId: "exp-1", fileCount: 2 } },
      {
        ok: true,
        body: {
          success: true,
          files: [
            { path: "index.html", content: "<html>", encoding: "utf8" },
          ],
        },
      },
    );

    await exportWebsiteToZip({ page: basePage });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/generate-webapp",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer tok-123",
        }),
      }),
    );
  });

  it("calls /api/export-files/:exportId to retrieve files", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    const fetchMock = mockFetchResponses(
      { ok: true, body: { success: true, exportId: "exp-2", fileCount: 1 } },
      {
        ok: true,
        body: {
          success: true,
          files: [{ path: "app.js", content: "code", encoding: "utf8" }],
        },
      },
    );

    await exportWebsiteToZip({ page: basePage });

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/export-files/exp-2",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer tok-123" }),
      }),
    );
  });

  it("creates a ZIP and triggers download", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    mockFetchResponses(
      { ok: true, body: { success: true, exportId: "exp-3", fileCount: 1 } },
      {
        ok: true,
        body: {
          success: true,
          files: [{ path: "index.html", content: "<html>", encoding: "utf8" }],
        },
      },
    );

    const result = await exportWebsiteToZip({ page: basePage });

    expect(result.success).toBe(true);
    expect(mockFile).toHaveBeenCalledWith("index.html", "<html>");
    expect(mockGenerateAsync).toHaveBeenCalledWith({ type: "blob" });
  });

  it("handles generate-webapp failure", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    mockFetchResponses({ ok: false, status: 500, body: { error: "Server error" } });

    const result = await exportWebsiteToZip({ page: basePage });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Server error/);
  });

  it("calls onProgress callback", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    mockFetchResponses(
      { ok: true, body: { success: true, exportId: "exp-4", fileCount: 1 } },
      {
        ok: true,
        body: {
          success: true,
          files: [{ path: "a.js", content: "code", encoding: "utf8" }],
        },
      },
    );

    const onProgress = vi.fn();
    await exportWebsiteToZip({ page: basePage, onProgress });

    expect(onProgress).toHaveBeenCalled();
    const calls = onProgress.mock.calls.map((c: any[]) => c[0]);
    expect(calls.some((c: string) => c.includes("Preparing"))).toBe(true);
  });

  it("includes blog posts in ZIP", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    mockFetchResponses(
      { ok: true, body: { success: true, exportId: "exp-5", fileCount: 1 } },
      {
        ok: true,
        body: {
          success: true,
          files: [{ path: "index.html", content: "<html>", encoding: "utf8" }],
        },
      },
    );

    const blogPosts = [{ id: "blog-1", title: "Post 1" }];
    await exportWebsiteToZip({ page: basePage, blogPosts });

    expect(mockFile).toHaveBeenCalledWith(
      "data/blog-posts.json",
      expect.any(String),
    );
  });

  it("handles fetch error gracefully", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Network error"));

    const result = await exportWebsiteToZip({ page: basePage });

    expect(result.success).toBe(false);
    expect(result.error).toBe("Network error");
  });

  it("falls back to JSON export when file retrieval fails", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    mockFetchResponses(
      { ok: true, body: { success: true, exportId: "exp-6", fileCount: 1 } },
      { ok: false, status: 404, body: { error: "Not found" } },
    );

    const result = await exportWebsiteToZip({ page: basePage });

    expect(result.success).toBe(true);
    expect(mockFile).toHaveBeenCalledWith(
      "page-data.json",
      expect.any(String),
    );
  });

  it("returns error when generate returns success false", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    mockFetchResponses({
      ok: true,
      body: { success: false, error: "Generation failed" },
    });

    const result = await exportWebsiteToZip({ page: basePage });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Generation failed/);
  });

  it("handles base64-encoded files in export", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    mockFetchResponses(
      { ok: true, body: { success: true, exportId: "exp-7", fileCount: 1 } },
      {
        ok: true,
        body: {
          success: true,
          files: [
            { path: "image.png", content: "aGVsbG8=", encoding: "base64" },
          ],
        },
      },
    );

    const result = await exportWebsiteToZip({ page: basePage });

    expect(result.success).toBe(true);
    expect(mockFile).toHaveBeenCalledWith("image.png", "aGVsbG8=", {
      base64: true,
    });
  });

  it("includes child pages in ZIP when provided", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    mockFetchResponses(
      { ok: true, body: { success: true, exportId: "exp-8", fileCount: 1 } },
      {
        ok: true,
        body: {
          success: true,
          files: [{ path: "index.html", content: "<html>", encoding: "utf8" }],
        },
      },
    );

    const childPages = [{ id: "child-1", title: "Child Page" }];
    await exportWebsiteToZip({ page: basePage, childPages });

    expect(mockFile).toHaveBeenCalledWith(
      "data/child-pages.json",
      expect.any(String),
    );
  });

  it("handles generate-webapp failure with non-JSON response body (line 80)", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    // Return a non-ok response with non-JSON body so response.json() rejects
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response("Internal Server Error", {
        status: 500,
        headers: { "Content-Type": "text/plain" },
      }),
    );

    const result = await exportWebsiteToZip({ page: basePage });

    expect(result.success).toBe(false);
    // The .catch(() => ({})) means errorData is {}, so it falls through to the status code message
    expect(result.error).toMatch(/500/);
  });

  it("handles non-Error thrown in catch block", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    vi.spyOn(globalThis, "fetch").mockRejectedValue("string error");

    const result = await exportWebsiteToZip({ page: basePage });

    expect(result.success).toBe(false);
    expect(result.error).toBe("Export failed");
  });

  it("returns error when generate response has success true but no exportId (line 89)", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    mockFetchResponses({
      ok: true,
      body: { success: true },
    });

    const result = await exportWebsiteToZip({ page: basePage });

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Failed to generate export/);
  });

  it("falls back to JSON when files response has success false (line 105)", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    mockFetchResponses(
      { ok: true, body: { success: true, exportId: "exp-ok", fileCount: 1 } },
      { ok: true, body: { success: false, error: "cache expired" } },
    );

    const result = await exportWebsiteToZip({ page: basePage });

    // When filesResponse.ok is true but success is false, no files are added
    // from the server response — only supplementary data (blog/child) would be added.
    expect(result.success).toBe(true);
    // The server files branch is skipped; page-data.json fallback is NOT used
    // because filesResponse.ok was true. So mockFile is only called for
    // generateAsync, not for page-data.json.
    expect(mockFile).not.toHaveBeenCalledWith("page-data.json", expect.any(String));
  });

  it("skips sections.json in fallback when page has no sections (line 118)", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    const pageWithoutSections = {
      id: "page-no-sections",
      title: "No Sections",
    } as unknown as Page;

    mockFetchResponses(
      { ok: true, body: { success: true, exportId: "exp-ns", fileCount: 1 } },
      { ok: false, status: 404, body: { error: "Not found" } },
    );

    const result = await exportWebsiteToZip({ page: pageWithoutSections });

    expect(result.success).toBe(true);
    expect(mockFile).toHaveBeenCalledWith("page-data.json", expect.any(String));
    expect(mockFile).not.toHaveBeenCalledWith("sections.json", expect.any(String));
  });

  it("uses 'website' as filename when page title is empty (line 135)", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "tok-123" } },
    });

    const pageWithEmptyTitle = {
      id: "page-empty-title",
      title: "",
      sections: [],
    } as unknown as Page;

    mockFetchResponses(
      { ok: true, body: { success: true, exportId: "exp-et", fileCount: 1 } },
      {
        ok: true,
        body: {
          success: true,
          files: [{ path: "index.html", content: "<html>", encoding: "utf8" }],
        },
      },
    );

    // Spy on createElement to capture the download filename
    const mockLink = {
      href: "",
      download: "",
      click: vi.fn(),
    };
    vi.spyOn(document, "createElement").mockReturnValue(mockLink as any);
    vi.spyOn(document.body, "appendChild").mockImplementation(() => mockLink as any);
    vi.spyOn(document.body, "removeChild").mockImplementation(() => mockLink as any);

    const result = await exportWebsiteToZip({ page: pageWithEmptyTitle });

    expect(result.success).toBe(true);
    expect(mockLink.download).toMatch(/^website-backup-/);
  });
});
