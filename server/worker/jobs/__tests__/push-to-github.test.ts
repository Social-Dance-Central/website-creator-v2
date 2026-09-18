// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

// ── Hoisted mocks ─────────────────────────────────────────────────────────────

const { envMock } = vi.hoisted(() => ({
  envMock: {
    GITHUB_APP_ID: "app-id",
    GITHUB_APP_PRIVATE_KEY: "app-key",
    GITHUB_APP_INSTALLATION_ID: "inst-id",
  } as Record<string, string | undefined>,
}));

const { updateJobStatusMock } = vi.hoisted(() => ({ updateJobStatusMock: vi.fn() }));
const { getInstallationAccessTokenMock } = vi.hoisted(() => ({
  getInstallationAccessTokenMock: vi.fn(),
}));
const { getInstallationOwnerMock } = vi.hoisted(() => ({
  getInstallationOwnerMock: vi.fn(),
}));
const { getRepositoryVisibilityMock } = vi.hoisted(() => ({
  getRepositoryVisibilityMock: vi.fn(),
}));
const { pushToGitHubMock } = vi.hoisted(() => ({ pushToGitHubMock: vi.fn() }));
const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));
const { insertPageSnapshotMock, parseFullPageSnapshotContentMock } = vi.hoisted(() => ({
  insertPageSnapshotMock: vi.fn().mockResolvedValue(undefined),
  parseFullPageSnapshotContentMock: vi.fn(),
}));

vi.mock("../../config/env.js", () => ({ env: envMock }));
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));
vi.mock("../../../shared/page-snapshot.js", () => ({
  insertPageSnapshot: insertPageSnapshotMock,
  parseFullPageSnapshotContent: parseFullPageSnapshotContentMock,
}));
vi.mock("../../services/job-status.js", () => ({ updateJobStatus: updateJobStatusMock }));
vi.mock("../../../shared/github-auth.js", () => ({
  getInstallationAccessToken: getInstallationAccessTokenMock,
  getInstallationOwner: getInstallationOwnerMock,
  getRepositoryVisibility: getRepositoryVisibilityMock,
}));
vi.mock("../../services/github-push.js", () => ({
  pushToGitHub: pushToGitHubMock,
}));

import { handlePushToGitHub } from "../push-to-github.js";
import { userFacingJobError } from "../../../shared/job-errors.js";
import type { ExportFile } from "../../services/github-push.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeFiles(count = 2): ExportFile[] {
  return Array.from({ length: count }, (_, i) => ({
    path: `file${String(i)}.html`,
    content: `<h1>${String(i)}</h1>`,
    encoding: "utf-8" as const,
  }));
}

function makeSuccessResult(overrides: Partial<{
  success: boolean;
  commitUrl: string;
  repoUrl: string;
  commitSha: string;
  fileCount: number;
  error: string;
}> = {}) {
  return {
    success: true,
    commitUrl: "https://github.com/owner/repo/commit/abc123",
    repoUrl: "https://github.com/owner/repo",
    commitSha: "abc123",
    fileCount: 2,
    ...overrides,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();
  updateJobStatusMock.mockResolvedValue(undefined);
  getInstallationAccessTokenMock.mockResolvedValue("gh-token");
  getInstallationOwnerMock.mockResolvedValue("test-owner");
  getRepositoryVisibilityMock.mockResolvedValue("private");
  envMock.GITHUB_APP_ID = "app-id";
  envMock.GITHUB_APP_PRIVATE_KEY = "app-key";
  envMock.GITHUB_APP_INSTALLATION_ID = "inst-id";
  // Snapshot-on-publish is off by default (no service client) so the existing
  // success tests don't touch it; the Phase 3 test opts in explicitly.
  envMock.VITE_SUPABASE_URL = undefined;
  envMock.SUPABASE_SERVICE_ROLE_KEY = undefined;
});

describe("handlePushToGitHub: GitHub App not configured", () => {
  it("leaves job queued for retry when GITHUB_APP_ID is missing", async () => {
    envMock.GITHUB_APP_ID = undefined;

    await expect(
      handlePushToGitHub("job-1", "owner/repo", makeFiles()),
    ).rejects.toThrow();

    const calls = updateJobStatusMock.mock.calls;
    const lastCall = calls[calls.length - 1];
    expect(lastCall?.[1]).toBe("queued");
    // The raw reason is logged, but the persisted message is generic — the
    // GitHub/config detail must never reach the site owner.
    expect(lastCall?.[2]?.error).toBe(userFacingJobError(false));
    expect(String(lastCall?.[2]?.error)).not.toMatch(/GitHub App|config/i);
  });

  it("leaves job queued for retry when GITHUB_APP_PRIVATE_KEY is missing", async () => {
    envMock.GITHUB_APP_PRIVATE_KEY = undefined;

    await expect(
      handlePushToGitHub("job-2", "owner/repo", makeFiles()),
    ).rejects.toThrow();

    const calls = updateJobStatusMock.mock.calls;
    const lastCall = calls[calls.length - 1];
    expect(lastCall?.[1]).toBe("queued");
  });

  it("leaves job queued for retry when GITHUB_APP_INSTALLATION_ID is missing", async () => {
    envMock.GITHUB_APP_INSTALLATION_ID = undefined;

    await expect(
      handlePushToGitHub("job-3", "owner/repo", makeFiles()),
    ).rejects.toThrow();

    const calls = updateJobStatusMock.mock.calls;
    const lastCall = calls[calls.length - 1];
    expect(lastCall?.[1]).toBe("queued");
  });
});

describe("handlePushToGitHub: successful push", () => {
  it("marks job as done and returns commitUrl when push succeeds", async () => {
    pushToGitHubMock.mockResolvedValue(makeSuccessResult());

    const url = await handlePushToGitHub("job-ok", "my-repo", makeFiles());

    // First call → "pushing"
    expect(updateJobStatusMock).toHaveBeenCalledWith("job-ok", "pushing");

    // Last call → "done"
    const calls = updateJobStatusMock.mock.calls;
    const doneCall = calls.find((c) => c[1] === "done");
    expect(doneCall).toBeDefined();
    expect(doneCall?.[2]).toMatchObject({
      result: expect.objectContaining({ commitUrl: "https://github.com/owner/repo/commit/abc123" }) as unknown,
    });

    expect(url).toBe("https://github.com/owner/repo/commit/abc123");
  });

  it("records a published-version snapshot from full-page.json after a successful push (Phase 3)", async () => {
    envMock.VITE_SUPABASE_URL = "https://test.supabase.co";
    envMock.SUPABASE_SERVICE_ROLE_KEY = "svc-key";
    // export_jobs lookup → page_id + user_id for the snapshot row.
    const single = vi.fn().mockResolvedValue({ data: { page_id: "page-1", user_id: "user-1" }, error: null });
    createClientMock.mockReturnValue({
      from: vi.fn(() => ({ select: () => ({ eq: () => ({ single }) }) })),
    });
    parseFullPageSnapshotContentMock.mockReturnValue({ content: { id: "page-1", version: 5 }, version: 5 });
    pushToGitHubMock.mockResolvedValue(makeSuccessResult());
    const files: ExportFile[] = [
      ...makeFiles(1),
      { path: "full-page.json", content: JSON.stringify({ kind: "full-page-v2", page: { id: "page-1", version: 5 } }), encoding: "utf-8" },
    ];

    await handlePushToGitHub("job-snap", "my-repo", files);

    expect(insertPageSnapshotMock).toHaveBeenCalledTimes(1);
    const [, params] = insertPageSnapshotMock.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(params).toMatchObject({ pageId: "page-1", createdBy: "user-1", version: 5 });
    expect(params.content).toMatchObject({ id: "page-1", version: 5 });
  });

  it("does not snapshot when no service client is configured (best-effort)", async () => {
    pushToGitHubMock.mockResolvedValue(makeSuccessResult());
    await handlePushToGitHub("job-nosnap", "my-repo", makeFiles());
    expect(insertPageSnapshotMock).not.toHaveBeenCalled();
  });

  it("passes owner from getInstallationOwner to pushToGitHub", async () => {
    getInstallationOwnerMock.mockResolvedValue("my-org");
    pushToGitHubMock.mockResolvedValue(makeSuccessResult());

    await handlePushToGitHub("job-owner", "my-repo", makeFiles());

    expect(pushToGitHubMock).toHaveBeenCalledWith(
      expect.objectContaining({ owner: "my-org", repoName: "my-repo" }),
    );
  });

  it("uses fallback commitUrl when result.commitUrl is absent", async () => {
    pushToGitHubMock.mockResolvedValue({
      ...makeSuccessResult(),
      commitUrl: undefined,
    });

    const url = await handlePushToGitHub("job-no-commit-url", "my-repo", makeFiles());

    // Falls back to https://github.com/{owner}/{targetRepo}
    expect(url).toMatch(/github\.com/);
  });
});

describe("handlePushToGitHub: repository privacy", () => {
  it("blocks a public repository before any git push", async () => {
    getRepositoryVisibilityMock.mockResolvedValue("public");

    await expect(handlePushToGitHub("job-public", "my-repo", makeFiles()))
      .rejects.toThrow(/repository is public/i);

    expect(pushToGitHubMock).not.toHaveBeenCalled();
    const lastCall = updateJobStatusMock.mock.calls.at(-1);
    expect(lastCall?.[1]).toBe("failed");
    expect(lastCall?.[2]?.error).toMatch(/repository is public/i);
  });

  it("dead-letters a missing repository before any git push", async () => {
    getRepositoryVisibilityMock.mockResolvedValue("missing");

    await expect(handlePushToGitHub("job-missing", "my-repo", makeFiles()))
      .rejects.toThrow(/not found/i);

    expect(pushToGitHubMock).not.toHaveBeenCalled();
    expect(updateJobStatusMock.mock.calls.at(-1)?.[1]).toBe("failed");
  });

  it("retries when GitHub cannot verify repository privacy", async () => {
    getRepositoryVisibilityMock.mockRejectedValue(new Error("GitHub unavailable"));

    await expect(handlePushToGitHub("job-privacy-down", "my-repo", makeFiles()))
      .rejects.toThrow(/unavailable/i);

    expect(pushToGitHubMock).not.toHaveBeenCalled();
    expect(updateJobStatusMock.mock.calls.at(-1)?.[1]).toBe("queued");
  });
});

describe("handlePushToGitHub: push returns success=false", () => {
  it("leaves job queued for retry when pushToGitHub returns success=false", async () => {
    pushToGitHubMock.mockResolvedValue({ success: false, error: "branch not found" });

    await expect(
      handlePushToGitHub("job-fail", "my-repo", makeFiles()),
    ).rejects.toThrow(/branch not found/);

    const calls = updateJobStatusMock.mock.calls;
    const lastCall = calls[calls.length - 1];
    expect(lastCall?.[1]).toBe("queued");
    // Raw "branch not found" is logged, never persisted to the user.
    expect(lastCall?.[2]?.error).toBe(userFacingJobError(false));
    expect(String(lastCall?.[2]?.error)).not.toMatch(/branch/i);
  });

  it("uses generic error message when pushToGitHub returns success=false without error", async () => {
    pushToGitHubMock.mockResolvedValue({ success: false });

    await expect(
      handlePushToGitHub("job-no-msg", "my-repo", makeFiles()),
    ).rejects.toThrow();

    const calls = updateJobStatusMock.mock.calls;
    const lastCall = calls[calls.length - 1];
    expect(lastCall?.[1]).toBe("queued");
  });

  it("dead-letters to failed (no retry) when the push is denied by permissions", async () => {
    pushToGitHubMock.mockResolvedValue({
      success: false,
      error: "remote: Permission to Social-Dance-Central/repo.git denied to app/foo.",
    });

    await expect(
      handlePushToGitHub("job-denied", "my-repo", makeFiles()),
    ).rejects.toThrow();

    const calls = updateJobStatusMock.mock.calls;
    const lastCall = calls[calls.length - 1];
    // Permanent authz failure → `failed`, not a retry-storm.
    expect(lastCall?.[1]).toBe("failed");
    expect(lastCall?.[2]?.error).toBe(userFacingJobError(true));
    // Raw GitHub text never reaches the site owner.
    expect(String(lastCall?.[2]?.error)).not.toMatch(/denied|Permission/i);
  });

  it("stays queued for retry on a non-fast-forward rejection", async () => {
    pushToGitHubMock.mockResolvedValue({
      success: false,
      error: " ! [rejected]        HEAD -> main (fetch first)\nerror: failed to push some refs",
    });

    await expect(
      handlePushToGitHub("job-nonff", "my-repo", makeFiles()),
    ).rejects.toThrow();

    const calls = updateJobStatusMock.mock.calls;
    const lastCall = calls[calls.length - 1];
    expect(lastCall?.[1]).toBe("queued");
  });
});

describe("handlePushToGitHub: getInstallationAccessToken throws", () => {
  it("leaves job queued for retry when token acquisition fails", async () => {
    getInstallationAccessTokenMock.mockRejectedValue(new Error("JWT signing failed"));

    await expect(
      handlePushToGitHub("job-token-fail", "my-repo", makeFiles()),
    ).rejects.toThrow(/JWT signing failed/);

    const calls = updateJobStatusMock.mock.calls;
    const lastCall = calls[calls.length - 1];
    expect(lastCall?.[1]).toBe("queued");
    // Raw "JWT signing failed" is logged, never persisted to the user.
    expect(lastCall?.[2]?.error).toBe(userFacingJobError(false));
    expect(String(lastCall?.[2]?.error)).not.toMatch(/JWT/i);
  });
});

describe("handlePushToGitHub: getInstallationOwner throws", () => {
  it("leaves job queued for retry when owner lookup fails", async () => {
    getInstallationAccessTokenMock.mockResolvedValue("tok");
    getInstallationOwnerMock.mockRejectedValue(new Error("owner API failed"));

    await expect(
      handlePushToGitHub("job-owner-fail", "my-repo", makeFiles()),
    ).rejects.toThrow(/owner API failed/);

    const calls = updateJobStatusMock.mock.calls;
    const lastCall = calls[calls.length - 1];
    expect(lastCall?.[1]).toBe("queued");
  });
});

describe("handlePushToGitHub: result fields propagated to done status", () => {
  it("includes repoUrl, commitSha and fileCount in the done payload", async () => {
    pushToGitHubMock.mockResolvedValue(makeSuccessResult({
      commitSha: "sha-xyz",
      repoUrl: "https://github.com/owner/my-repo",
      fileCount: 42,
    }));

    await handlePushToGitHub("job-fields", "my-repo", makeFiles());

    const calls = updateJobStatusMock.mock.calls;
    const doneCall = calls.find((c) => c[1] === "done");
    expect(doneCall?.[2]?.result).toMatchObject({
      commitSha: "sha-xyz",
      repoUrl: "https://github.com/owner/my-repo",
      fileCount: 42,
    });
  });
});
