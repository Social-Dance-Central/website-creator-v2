// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../job-queue.js", () => ({
  isQueueConfigured: () => false,
  checkQueueConnection: vi.fn(),
}));
vi.mock("../../../shared/r2-media.js", () => ({
  isR2MediaConfigured: () => false,
  checkR2Connection: vi.fn(),
}));
vi.mock("../../config/env.js", () => ({
  env: { VITE_SUPABASE_URL: "https://test.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "test-key" },
}));

import { runReadinessChecks } from "../health-checks.js";
import { resetSupabaseClients } from "../supabase.js";

beforeEach(() => {
  vi.useFakeTimers();
  // The service-role client is memoized and captures `globalThis.fetch` when it
  // is built; each case stubs its own fetch, so start from a fresh client.
  resetSupabaseClients();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Supabase readiness with the real SDK", () => {
  it("leaves no auth refresh timers after repeated polls", async () => {
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(
      new Response("[]", { headers: { "Content-Type": "application/json" } }),
    ));
    vi.stubGlobal("fetch", fetchMock);

    for (let i = 0; i < 3; i++) {
      const result = await runReadinessChecks();
      expect(result.checks.find((check) => check.name === "supabase")?.status).toBe("up");
    }

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("aborts a stalled fetch at the deadline and recovers on the next poll", async () => {
    let signal: AbortSignal | undefined;
    const fetchMock = vi.fn().mockImplementationOnce((_url: unknown, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        signal = init.signal ?? undefined;
        signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        }, { once: true });
      }),
    ).mockImplementation(() => Promise.resolve(new Response("[]")));
    vi.stubGlobal("fetch", fetchMock);

    const pending = runReadinessChecks();
    await vi.advanceTimersByTimeAsync(2_500);
    const result = await pending;
    expect(signal?.aborted).toBe(true);
    expect(result.checks.find((check) => check.name === "supabase")).toMatchObject({
      status: "down", error: "timed out after 2500ms",
    });
    expect((await runReadinessChecks()).checks.find((check) => check.name === "supabase")?.status).toBe("up");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
});
