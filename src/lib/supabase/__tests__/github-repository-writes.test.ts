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
  stagePageGithubRepository,
} from "../queries";

describe("protected GitHub repository write queue", () => {
  const userId = "user-a";
  beforeEach(() => {
    vi.clearAllMocks();
    single.mockResolvedValue({ data: { github_repo_name: "" }, error: null });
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
    });
    expect(rpc).toHaveBeenNthCalledWith(2, "set_page_github_repo_name", {
      p_page_id: pageId,
      p_repo_name: "latest/repo",
    });
  });

  it("keeps a failed desired value queued for a publish retry", async () => {
    const pageId = "write-retry";
    rpc
      .mockResolvedValueOnce({ error: { message: "temporary failure" } })
      .mockResolvedValueOnce({ error: null });
    stagePageGithubRepository(userId, pageId, "owner/repo");

    await expect(flushPageGithubRepository(userId, pageId)).rejects.toThrow("temporary failure");
    await expect(flushPageGithubRepository(userId, pageId)).resolves.toBeUndefined();

    expect(rpc).toHaveBeenCalledTimes(2);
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
});
