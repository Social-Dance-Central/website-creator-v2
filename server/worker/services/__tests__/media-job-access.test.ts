// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const { check } = vi.hoisted(() => ({ check: vi.fn() }));
vi.mock("../../config/env.js", () => ({ env: { VITE_SUPABASE_URL: "https://test.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test" } }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc: () => ({ abortSignal: check }) }) }));
import { authorizeMediaJob } from "../media-job-access.js";
const pageId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const job = { pageId, userId: "user", key: `pages/${pageId}/media/photo.jpg` };
beforeEach(() => { check.mockReset(); });
describe("queued media authorization", () => {
  it("rechecks access for each job and honors revocation", async () => {
    check.mockResolvedValueOnce({ data: true, error: null }).mockResolvedValueOnce({ data: false, error: null });
    expect(await authorizeMediaJob(job)).toBe(true);
    expect(await authorizeMediaJob(job)).toBe(false);
    expect(check).toHaveBeenCalledTimes(2);
  });
  it("skips missing identity and foreign keys before performing work", async () => {
    expect(await authorizeMediaJob({ key: job.key })).toBe(false);
    expect(await authorizeMediaJob({ ...job, key: "pages/another-page/media/photo.jpg" })).toBe(false);
    expect(check).not.toHaveBeenCalled();
  });
  it("propagates provider failure for queue retry", async () => {
    check.mockResolvedValue({ data: null, error: { message: "unavailable" } });
    await expect(authorizeMediaJob(job)).rejects.toThrow("authorization unavailable");
  });
});
