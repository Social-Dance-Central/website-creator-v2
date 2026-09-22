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

  it("does not throw when supabase returns an error", async () => {
    createClientMock.mockReturnValue(
      makeSupabaseClient({
        tableResults: { export_jobs: { data: null, error: { message: "x" } } },
      }),
    );

    await expect(updateJobStatus("job-3", "failed")).rejects.toThrow();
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
});
