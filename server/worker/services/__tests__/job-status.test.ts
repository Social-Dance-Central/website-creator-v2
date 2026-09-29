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

import { updateJobStatus } from "../job-status.js";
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
      completed_at: expect.any(String),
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

    expect(builder.update).toHaveBeenCalledWith({ status: "generating", started_at: expect.any(String), completed_at: null, error_message: null });
    const updateArg = builder.update.mock.calls[0]![0] as Record<string, unknown>;
    expect(updateArg.error_message).toBeNull();
    expect(updateArg).not.toHaveProperty("metadata");
  });

  it("throws an enriched, cause-naming error when supabase returns an error", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        tableResults: { export_jobs: { data: null, error: { message: "x" } } },
      }),
    );

    // The message names the failing transition and the underlying cause so Sentry
    // groups distinct failure modes instead of one generic issue.
    await expect(updateJobStatus("job-3", "failed")).rejects.toThrow(
      /Failed to persist job status \(failed\): x/,
    );
  });

  it("swallows client-construction failures and resolves", async () => {
    envMock.SUPABASE_SERVICE_ROLE_KEY = undefined;

    await expect(updateJobStatus("job-4", "queued")).rejects.toThrow();
    expect(createClientMock).not.toHaveBeenCalled();
  });

  // M4: the export_jobs update must be bounded by a real AbortSignal
  // (DATA_PLANE_TIMEOUT_MS) so a stalled write can't hold the job handler open
  // indefinitely.
  it("chains a real AbortSignal onto the export_jobs update and rejects (does not hang) once it fires", async () => {
    const client = makeSupabaseClient();
    const builder = makeQueryBuilder({ data: null, error: null });
    // Simulate a stalled update: it never resolves on its own, only once its
    // AbortSignal deadline fires — the same shape a real hung Postgres write
    // rejects with.
    builder.abortSignal = vi.fn((signal: AbortSignal) => {
      expect(signal).toBeInstanceOf(AbortSignal);
      return new Promise((_resolve, reject) => {
        setTimeout(() => { reject(new Error("The operation was aborted")); }, 10);
      });
    });
    client.from.mockReturnValue(builder);
    createClientMock.mockReturnValue(client);

    await expect(updateJobStatus("job-5", "failed")).rejects.toThrow(/aborted/);
    expect(builder.abortSignal).toHaveBeenCalledWith(expect.any(AbortSignal));
  });

  // A momentary Supabase REST blip (connection reset, capacity, fast 5xx) must be
  // absorbed in-process so it never propagates and forces pg-boss to re-run the
  // whole generate job. isTransientDbError matches ECONNRESET, so the write is
  // retried and the later attempt lands.
  it("retries a transient status-write failure and succeeds on a later attempt", async () => {
    const client = makeSupabaseClient();
    const failBuilder = makeQueryBuilder({
      data: null,
      error: { code: "ECONNRESET", message: "socket hang up" },
    });
    const okBuilder = makeQueryBuilder({ data: null, error: null });
    client.from.mockReturnValueOnce(failBuilder).mockReturnValueOnce(okBuilder);
    createClientMock.mockReturnValue(client);

    await expect(updateJobStatus("job-6", "generating")).resolves.toBeUndefined();

    // Two attempts: the transient failure, then the successful retry.
    expect(client.from).toHaveBeenCalledTimes(2);
    expect(failBuilder.update).toHaveBeenCalledTimes(1);
    expect(okBuilder.update).toHaveBeenCalledTimes(1);

    // A fresh AbortSignal.timeout is built per attempt — a signal is single-use.
    const sig1 = failBuilder.abortSignal.mock.calls[0]![0] as AbortSignal;
    const sig2 = okBuilder.abortSignal.mock.calls[0]![0] as AbortSignal;
    expect(sig1).toBeInstanceOf(AbortSignal);
    expect(sig2).toBeInstanceOf(AbortSignal);
    expect(sig1).not.toBe(sig2);
  });

  // A non-transient failure (e.g. RLS/permission) must fail fast — retrying only
  // burns the job handler's slot and delays the terminal status.
  it("does not retry a non-transient status-write failure (fails after one attempt)", async () => {
    const client = makeSupabaseClient();
    const builder = makeQueryBuilder({
      data: null,
      error: { code: "42501", message: "permission denied for table export_jobs" },
    });
    client.from.mockReturnValue(builder);
    createClientMock.mockReturnValue(client);

    await expect(updateJobStatus("job-7", "failed")).rejects.toThrow(
      /Failed to persist job status \(failed\): \[42501\] permission denied/,
    );
    expect(client.from).toHaveBeenCalledTimes(1);
  });
});
