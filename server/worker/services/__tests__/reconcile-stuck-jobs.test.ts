// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../config/env.js", () => ({
  env: {
    VITE_SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  },
}));

let rpcResult: { data: unknown; error: { message: string } | null } = { data: 0, error: null };
const rpc = vi.fn(() => Promise.resolve(rpcResult));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));

import { reconcileStuckJobs, DEFAULT_STUCK_TIMEOUT_MINUTES } from "../reconcile-stuck-jobs.js";

describe("reconcileStuckJobs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    rpcResult = { data: 0, error: null };
  });

  it("passes the default timeout to the RPC and returns the reconciled count", async () => {
    rpcResult = { data: 3, error: null };
    const count = await reconcileStuckJobs();
    expect(count).toBe(3);
    expect(rpc).toHaveBeenCalledWith("reconcile_stuck_export_jobs", {
      p_timeout_minutes: DEFAULT_STUCK_TIMEOUT_MINUTES,
    });
  });

  it("forwards a custom timeout", async () => {
    rpcResult = { data: 0, error: null };
    await reconcileStuckJobs(30);
    expect(rpc).toHaveBeenCalledWith("reconcile_stuck_export_jobs", { p_timeout_minutes: 30 });
  });

  it("returns 0 when the RPC yields null", async () => {
    rpcResult = { data: null, error: null };
    await expect(reconcileStuckJobs()).resolves.toBe(0);
  });

  it("throws on RPC error (so the scheduled run is recorded as failed)", async () => {
    rpcResult = { data: null, error: { message: "connection reset" } };
    await expect(reconcileStuckJobs()).rejects.toThrow(/connection reset/);
  });
});
