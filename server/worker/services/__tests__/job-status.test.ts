// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";

const { envMock } = vi.hoisted(() => ({
  envMock: {
    VITE_SUPABASE_URL: "https://x.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "svc",
  } as Record<string, string | undefined>,
}));
const { createClientMock } = vi.hoisted(() => ({ createClientMock: vi.fn() }));

vi.mock("../../config/env.js", () => ({ env: envMock }));
vi.mock("@supabase/supabase-js", () => ({ createClient: createClientMock }));

import { updateJobStatus, recordJobRetry, isFinalAttempt } from "../job-status.js";
import { makeSupabaseClient, makeQueryBuilder } from "../../../test/supabase-mock.js";

beforeEach(() => {
  vi.clearAllMocks();
  envMock.VITE_SUPABASE_URL = "https://x.supabase.co";
  envMock.SUPABASE_SERVICE_ROLE_KEY = "svc";
});

describe("updateJobStatus", () => {
  it("builds the update with status, error_message and metadata", async () => {
    const client = makeSupabaseClient();
    const builder = makeQueryBuilder({ data: null, error: null });
    client.from.mockReturnValue(builder);
    createClientMock.mockReturnValue(client);

    await updateJobStatus("job-1", "done", { result: { a: 1 }, error: "oops" });

    expect(client.from).toHaveBeenCalledWith("export_jobs");
    expect(builder.update).toHaveBeenCalledWith({
      status: "done",
      error_message: "oops",
      metadata: { a: 1 },
    });
    expect(builder.eq).toHaveBeenCalledWith("id", "job-1");
  });

  it("includes only status when no extra is provided", async () => {
    const client = makeSupabaseClient();
    const builder = makeQueryBuilder({ data: null, error: null });
    client.from.mockReturnValue(builder);
    createClientMock.mockReturnValue(client);

    await updateJobStatus("job-2", "generating");

    expect(builder.update).toHaveBeenCalledWith({ status: "generating" });
    const updateArg = builder.update.mock.calls[0]![0] as Record<string, unknown>;
    expect(updateArg).not.toHaveProperty("error_message");
    expect(updateArg).not.toHaveProperty("metadata");
  });

  // C4: a swallowed UPDATE let a job report success while its row still said
  // "generating" — the caller must be able to fail the pg-boss job instead.
  it("throws when supabase rejects the update", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        tableResults: { export_jobs: { data: null, error: { message: "rls denied" } } },
      }),
    );

    await expect(updateJobStatus("job-3", "failed")).rejects.toThrow(
      /Failed to update export job job-3 to "failed": rls denied/,
    );
  });

  it("throws when the service client cannot be constructed", async () => {
    envMock.SUPABASE_SERVICE_ROLE_KEY = undefined;

    await expect(updateJobStatus("job-4", "queued")).rejects.toThrow(
      /Supabase service client not configured/,
    );
    expect(createClientMock).not.toHaveBeenCalled();
  });
});

describe("isFinalAttempt", () => {
  it("treats a missing attempt as final (direct callers / scripts)", () => {
    expect(isFinalAttempt(undefined)).toBe(true);
  });

  it("is final only once retryCount has caught up with retryLimit", () => {
    // pg-boss increments retry_count when it RE-activates a job, so attempt #1
    // is retryCount 0 and the last allowed attempt is retryCount === retryLimit.
    expect(isFinalAttempt({ retryCount: 0, retryLimit: 2 })).toBe(false);
    expect(isFinalAttempt({ retryCount: 1, retryLimit: 2 })).toBe(false);
    expect(isFinalAttempt({ retryCount: 2, retryLimit: 2 })).toBe(true);
    expect(isFinalAttempt({ retryCount: 0, retryLimit: 0 })).toBe(true);
  });
});

describe("recordJobRetry", () => {
  it("records the attempt in metadata WITHOUT touching status", async () => {
    const client = makeSupabaseClient();
    const builder = makeQueryBuilder({ data: null, error: null });
    client.from.mockReturnValue(builder);
    createClientMock.mockReturnValue(client);

    await recordJobRetry("job-r", { retryCount: 1, retryLimit: 3, error: "boom" });

    const updateArg = builder.update.mock.calls[0]![0] as Record<string, unknown>;
    // export_status has no "retrying" member (see greenfield_schema.sql), and a
    // terminal "failed" here would flicker back to generating on the retry.
    expect(updateArg).not.toHaveProperty("status");
    expect(updateArg).toMatchObject({
      error_message: "boom",
      metadata: { retrying: true, attempt: 2, maxAttempts: 4, lastError: "boom" },
    });
    expect(builder.eq).toHaveBeenCalledWith("id", "job-r");
  });

  it("throws when the update fails", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        tableResults: { export_jobs: { data: null, error: { message: "nope" } } },
      }),
    );

    await expect(
      recordJobRetry("job-r2", { retryCount: 0, retryLimit: 2, error: "boom" }),
    ).rejects.toThrow(/Failed to record retry for export job job-r2: nope/);
  });
});
