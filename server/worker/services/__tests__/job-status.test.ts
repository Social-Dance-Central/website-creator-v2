// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../config/env.js", () => ({
  env: {
    VITE_SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key",
  },
}));

// Each update() resolves to the next queued result ({ error } shape).
let updateResults: { error: { message: string } | null }[] = [];
const eq = vi.fn(() => Promise.resolve(updateResults.shift() ?? { error: null }));
const update = vi.fn<(payload: Record<string, unknown>) => { eq: typeof eq }>(() => ({ eq }));
const from = vi.fn(() => ({ update }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ from }) }));

import { updateJobStatus } from "../job-status.js";

const noSleep = { sleep: () => Promise.resolve() };

describe("updateJobStatus retry + terminal-throw", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    updateResults = [];
  });

  it("writes once on success", async () => {
    updateResults = [{ error: null }];
    await updateJobStatus("job-1", "done", undefined, noSleep);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("retries transient failures then succeeds (no throw)", async () => {
    updateResults = [{ error: { message: "timeout" } }, { error: null }];
    await updateJobStatus("job-1", "generated", undefined, noSleep);
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("throws after exhausting retries on a must-persist status", async () => {
    updateResults = [
      { error: { message: "down" } },
      { error: { message: "down" } },
      { error: { message: "down" } },
    ];
    await expect(updateJobStatus("job-1", "done", undefined, noSleep)).rejects.toThrow(
      /Failed to persist done/,
    );
    expect(update).toHaveBeenCalledTimes(3);
  });

  it("does NOT throw for a non-must-persist status even if all writes fail", async () => {
    updateResults = [
      { error: { message: "down" } },
      { error: { message: "down" } },
      { error: { message: "down" } },
    ];
    await expect(
      updateJobStatus("job-1", "pushing", undefined, noSleep),
    ).resolves.toBeUndefined();
    expect(update).toHaveBeenCalledTimes(3);
  });

  it("stamps completed_at on terminal statuses", async () => {
    updateResults = [{ error: null }];
    await updateJobStatus("job-1", "failed", { error: "boom" }, noSleep);
    const payload = update.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload).toHaveProperty("completed_at");
    expect(payload.error_message).toBe("boom");
  });

  it("does not stamp completed_at on intermediate 'generated'", async () => {
    updateResults = [{ error: null }];
    await updateJobStatus("job-1", "generated", undefined, noSleep);
    const payload = update.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("completed_at");
  });
});
