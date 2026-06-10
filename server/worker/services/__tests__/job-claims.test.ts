// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../config/env.js", () => ({
  env: {
    VITE_SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  },
}));

// rpc() resolves to whatever the current test queues.
let rpcResult: { data: unknown; error: { message: string } | null } = { data: null, error: null };
const rpc = vi.fn(() => Promise.resolve(rpcResult));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));

import { claimJob } from "../job-claims.js";

describe("claimJob", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpcResult = { data: null, error: null };
  });

  it("returns true when the RPC claims the row (data === true)", async () => {
    rpcResult = { data: true, error: null };
    await expect(claimJob("job-1", ["queued"], "generating")).resolves.toBe(true);
  });

  it("returns false when the row was not claimable (data === false)", async () => {
    rpcResult = { data: false, error: null };
    await expect(claimJob("job-1", ["queued"], "generating")).resolves.toBe(false);
  });

  it("forwards jobId, from-states and to-state to the RPC", async () => {
    rpcResult = { data: true, error: null };
    await claimJob("job-1", ["generated", "pushing", "failed"], "pushing");
    expect(rpc).toHaveBeenCalledWith("claim_export_job", {
      p_job_id: "job-1",
      p_from: ["generated", "pushing", "failed"],
      p_to: "pushing",
    });
  });

  it("throws on RPC error (so the delivery retries rather than being dropped)", async () => {
    rpcResult = { data: null, error: { message: "deadlock detected" } };
    await expect(claimJob("job-1", ["queued"], "generating")).rejects.toThrow(/deadlock detected/);
  });

  it("treats a non-true data value as not-claimed (never a false positive)", async () => {
    rpcResult = { data: null, error: null };
    await expect(claimJob("job-1", ["queued"], "generating")).resolves.toBe(false);
  });
});
