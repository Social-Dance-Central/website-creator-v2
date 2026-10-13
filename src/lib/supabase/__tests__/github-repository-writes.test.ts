/**
 * @file github-repository-writes.test.ts
 * @description Regression coverage for staged protected-repository writes,
 * including in-flight edits, retries, and initial-read races.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, single } = vi.hoisted(() => ({ rpc: vi.fn(), single: vi.fn() }));

vi.mock("../client", () => ({
  getSupabaseClient: () => ({
    rpc: (...args: unknown[]) => {
      const result = rpc(...args) as Promise<unknown>;
      return { abortSignal: () => result };
    },
    from: () => ({
      select: () => ({
        eq: () => ({ abortSignal: () => ({ single }) }),
      }),
    }),
  }),
}));

import {
  flushPageGithubRepository,
  getPageGithubRepository,
  reloadPageGithubRepository,
  stagePageGithubRepository,
} from "../queries";

function storedDraftValues(): string[] {
  return Array.from({ length: localStorage.length }, (_, index) => {
    const key = localStorage.key(index);
    const raw = key ? localStorage.getItem(key) : null;
    if (!raw) return "";
    try {
      return (JSON.parse(raw) as { desired?: string }).desired ?? raw;
    } catch {
      return raw;
    }
  });
}

describe("protected GitHub repository write queue", () => {
  const userId = "user-a";
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    single.mockResolvedValue({ data: { github_repo_name: "" }, error: null });
  });

  it("durably stages each keystroke until the protected write commits", async () => {
    const pageId = "durable-draft";
    rpc.mockResolvedValue({ error: null });

    stagePageGithubRepository(userId, pageId, "owner/repository");

    expect(storedDraftValues()).toContain("owner/repository");
    await flushPageGithubRepository(userId, pageId);
    expect(storedDraftValues()).not.toContain("owner/repository");
  });

  it("drains a newer staged value that arrives while the first RPC is pending", async () => {
    let releaseFirst!: () => void;
    rpc
      .mockImplementationOnce(() => new Promise((resolve) => {
        releaseFirst = () => { resolve({ error: null }); };
      }))
      .mockResolvedValue({ error: null });
    const pageId = "write-race";

    stagePageGithubRepository(userId, pageId, "first/repo");
    const flush = flushPageGithubRepository(userId, pageId);
    await vi.waitFor(() => { expect(rpc).toHaveBeenCalledTimes(1); });
    stagePageGithubRepository(userId, pageId, "latest/repo");
    releaseFirst();
    await flush;

    expect(rpc).toHaveBeenNthCalledWith(1, "set_page_github_repo_name", {
      p_page_id: pageId,
      p_repo_name: "first/repo",
      p_expected_repo_name: "",
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "set_page_github_repo_name", {
      p_page_id: pageId,
      p_repo_name: "latest/repo",
      p_expected_repo_name: "first/repo",
    });
  });

  it("keeps a failed desired value queued for a publish retry", async () => {
    const pageId = "write-retry";
    rpc
      .mockResolvedValueOnce({ error: { message: "temporary failure" } })
      .mockResolvedValueOnce({ error: null });
    stagePageGithubRepository(userId, pageId, "owner/repo");

    await expect(flushPageGithubRepository(userId, pageId)).rejects.toThrow("temporary failure");
    expect(storedDraftValues()).toContain("owner/repo");
    await expect(flushPageGithubRepository(userId, pageId)).resolves.toBeUndefined();

    expect(rpc).toHaveBeenCalledTimes(2);
    expect(storedDraftValues()).not.toContain("owner/repo");
  });

  it("can clear a server repository even when typing wins the initial read race", async () => {
    const pageId = "write-initial-clear";
    single.mockResolvedValueOnce({
      data: { github_repo_name: "owner/old-repository" },
      error: null,
    });
    rpc.mockResolvedValue({ error: null });

    stagePageGithubRepository(userId, pageId, "");
    await flushPageGithubRepository(userId, pageId);

    expect(rpc).toHaveBeenCalledWith("set_page_github_repo_name", {
      p_page_id: pageId,
      p_repo_name: "",
      p_expected_repo_name: "owner/old-repository",
    });
  });

  it("does not replay one account's failed draft under another account", async () => {
    const pageId = "shared-browser-page";
    rpc.mockResolvedValueOnce({ error: { message: "temporary failure" } });
    stagePageGithubRepository("admin-a", pageId, "admin-a/private-draft");
    await expect(flushPageGithubRepository("admin-a", pageId)).rejects.toThrow();

    await expect(flushPageGithubRepository("admin-b", pageId)).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledTimes(1);
  });

  it("recovers a staged draft after the module is recreated", async () => {
    const pageId = "browser-reload";
    stagePageGithubRepository(userId, pageId, "owner/recovered-after-reload");
    single.mockResolvedValue({ data: { github_repo_name: "owner/old" }, error: null });

    vi.resetModules();
    const freshQueries = await import("../queries");
    const recovered = await freshQueries.getPageGithubRepository(userId, pageId);

    expect(recovered).toBe("owner/recovered-after-reload");
  });

  it("blocks a recovered draft when another admin changed the server baseline", async () => {
    const pageId = "browser-reload-conflict";
    single.mockResolvedValueOnce({ data: { github_repo_name: "owner/original" }, error: null });
    await getPageGithubRepository(userId, pageId);
    stagePageGithubRepository(userId, pageId, "owner/draft");

    vi.resetModules();
    single.mockResolvedValue({ data: { github_repo_name: "owner/newer-admin-value" }, error: null });
    const freshQueries = await import("../queries");
    expect(await freshQueries.getPageGithubRepository(userId, pageId)).toBe("owner/draft");
    await expect(freshQueries.flushPageGithubRepository(userId, pageId)).rejects.toThrow(
      "changed in another session",
    );
    expect(rpc).not.toHaveBeenCalled();
    expect(storedDraftValues()).toContain("owner/draft");
  });

  it("settles and clears a recovered draft when the server already has the desired value", async () => {
    const pageId = "browser-reload-already-committed";
    single.mockResolvedValueOnce({ data: { github_repo_name: "owner/original" }, error: null });
    await getPageGithubRepository(userId, pageId);
    stagePageGithubRepository(userId, pageId, "owner/desired");

    vi.resetModules();
    single.mockResolvedValue({ data: { github_repo_name: "owner/desired" }, error: null });
    const freshQueries = await import("../queries");

    await expect(freshQueries.getPageGithubRepository(userId, pageId))
      .resolves.toBe("owner/desired");
    await expect(freshQueries.flushPageGithubRepository(userId, pageId))
      .resolves.toBeUndefined();
    expect(rpc).not.toHaveBeenCalled();
    expect(storedDraftValues()).not.toContain("owner/desired");
  });

  it("keeps the desired draft after a failed save and baseline refresh", async () => {
    const pageId = "failed-save-refresh";
    single.mockResolvedValue({ data: { github_repo_name: "owner/original" }, error: null });
    await getPageGithubRepository(userId, pageId);
    stagePageGithubRepository(userId, pageId, "owner/draft");
    rpc.mockResolvedValueOnce({ error: { message: "temporary failure" } });

    await expect(flushPageGithubRepository(userId, pageId)).rejects.toThrow("temporary failure");
    expect(await reloadPageGithubRepository(userId, pageId, "owner/draft")).toBe("owner/draft");
    expect(storedDraftValues()).toContain("owner/draft");

    rpc.mockResolvedValueOnce({ error: null });
    await expect(flushPageGithubRepository(userId, pageId)).resolves.toBeUndefined();
  });

  it("reports when browser storage cannot durably stage the draft", () => {
    // Spy on the prototype of the storage object the code actually uses — NOT the global
    // `Storage`: on Node >= 25 that global is Node's own Web Storage class, not jsdom's, so
    // spying on it would silently not affect window.localStorage and the failure path would not run.
    const setItem = vi.spyOn(Object.getPrototypeOf(window.localStorage) as Storage, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    expect(stagePageGithubRepository(userId, "storage-disabled", "owner/draft")).toBe(false);
    setItem.mockRestore();
  });

  // Regression: during a collab page-switch the store transiently materializes a
  // page with no id. Loading the repository setting then must fail fast and
  // locally instead of sending `id=eq.undefined` to Postgres (which rejects it as
  // `invalid input syntax for type uuid: "undefined"`).
  it("rejects a missing page id without touching Supabase", async () => {
    await expect(getPageGithubRepository(userId, undefined as unknown as string))
      .rejects.toThrow("Missing page id.");
    expect(single).not.toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
  });
});
