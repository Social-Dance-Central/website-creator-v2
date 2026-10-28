// @vitest-environment node
vi.mock("../services/job-status.js", () => ({ updateJobStatus: vi.fn() }));
vi.mock("../services/media-job-access.js", () => ({ authorizeMediaJob: vi.fn().mockResolvedValue(true) }));
/**
 * Tests for server/worker/index.ts bootstrap logic.
 *
 * The module runs side-effects on import (startHealthServer + env validation).
 * We use vi.mock + dynamic import (re-imported per test via vi.resetModules) to
 * exercise the two top-level branches:
 *   1. workerEnvSchema.safeParse FAILS  → stub mode (setInterval, no pg-boss)
 *   2. workerEnvSchema.safeParse PASSES → startWorker() called (pg-boss used)
 *
 * We never actually bind a real port — the http.createServer mock captures the
 * listen call but never opens a socket.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NonRetryableJobError } from "../../shared/job-errors.js";
import { queueRowPolicy, deadLetterQueueRowPolicy } from "../../shared/queue-policy.js";

// ── Hoisted mocks ─────────────────────────────────────────────────────────────

const { pgBossStartMock, pgBossStopMock, pgBossCreateQueueMock, pgBossUpdateQueueMock, pgBossSendMock, pgBossWorkMock, pgBossOffWorkMock, pgBossOnMock, pgBossDbCloseMock } =
  vi.hoisted(() => ({
    pgBossStartMock: vi.fn().mockResolvedValue(undefined),
    pgBossStopMock: vi.fn().mockResolvedValue(undefined),
    pgBossCreateQueueMock: vi.fn().mockResolvedValue(undefined),
    pgBossUpdateQueueMock: vi.fn().mockResolvedValue(undefined),
    pgBossSendMock: vi.fn().mockResolvedValue("queued-job-id"),
    pgBossWorkMock: vi.fn().mockResolvedValue(undefined),
    // The circuit breaker calls offWork(name) to pause polling on sustained DB errors.
    pgBossOffWorkMock: vi.fn().mockResolvedValue(undefined),
    // Shared so tests can retrieve the registered "error" listener and drive it.
    pgBossOnMock: vi.fn(),
    // releasePgBoss (shared/pg-boss-lifecycle) closes the pool via getDb().close()
    pgBossDbCloseMock: vi.fn().mockResolvedValue(undefined),
  }));

const { handleGenerateExportMock, pgBossInsertMock } = vi.hoisted(() => ({
  handleGenerateExportMock: vi.fn().mockResolvedValue(undefined),
  pgBossInsertMock: vi.fn().mockResolvedValue(undefined),
}));
const { handlePushToGitHubMock } = vi.hoisted(() => ({
  handlePushToGitHubMock: vi.fn().mockResolvedValue(undefined),
}));

// http.createServer — capture listen calls + the request handler, never bind a
// real port. requestHandlerRef lets tests drive the /api/v1/health route with a
// fake req/res and assert the status code (readiness gating).
const { serverListenMock, serverOnMock, requestHandlerRef } = vi.hoisted(() => ({
  serverListenMock: vi.fn((_port: number, cb?: () => void) => { cb?.(); }),
  serverOnMock: vi.fn(),
  requestHandlerRef: { current: undefined as
    | ((req: { url: string }, res: FakeRes) => void)
    | undefined },
}));

vi.mock("node:http", () => ({
  createServer: vi.fn((handler: (req: { url: string }, res: FakeRes) => void) => {
    requestHandlerRef.current = handler;
    return { listen: serverListenMock, on: serverOnMock };
  }),
}));

/** Minimal ServerResponse stand-in capturing status + JSON body. */
interface FakeRes {
  statusCode?: number;
  body?: string;
  writeHead: (code: number, headers?: Record<string, string>) => void;
  end: (chunk?: string) => void;
}

/** Invoke the captured health handler against a fresh fake response. */
function callHealth(url = "/api/v1/health"): { statusCode: number; body: unknown } {
  const res: FakeRes = {
    writeHead(code) { this.statusCode = code; },
    end(chunk) { this.body = chunk; },
  };
  if (!requestHandlerRef.current) throw new Error("health handler not registered");
  requestHandlerRef.current({ url }, res);
  return {
    statusCode: res.statusCode ?? 0,
    body: res.body ? JSON.parse(res.body) : undefined,
  };
}

vi.mock("pg-boss", () => ({
  default: class PgBossMock {
    on = pgBossOnMock;
    start = pgBossStartMock;
    stop = pgBossStopMock;
    createQueue = pgBossCreateQueueMock;
    updateQueue = pgBossUpdateQueueMock;
    send = pgBossSendMock;
    insert = pgBossInsertMock;
    work = pgBossWorkMock;
    offWork = pgBossOffWorkMock;
    getDb = () => ({ opened: true, close: pgBossDbCloseMock });
  },
}));

// @sentry/node — capture the exception tags so the dead-letter swallow test can
// assert the DISTINCT source tag. initSentry no-ops without a DSN, so init is
// never called here; only captureException/flush are exercised.
const { sentryCaptureExceptionMock, sentryAddBreadcrumbMock } = vi.hoisted(() => ({
  sentryCaptureExceptionMock: vi.fn(),
  sentryAddBreadcrumbMock: vi.fn(),
}));
vi.mock("@sentry/node", () => ({
  init: vi.fn(),
  captureException: sentryCaptureExceptionMock,
  addBreadcrumb: sentryAddBreadcrumbMock,
  flush: vi.fn().mockResolvedValue(true),
}));

vi.mock("../jobs/generate-export.js", () => ({
  handleGenerateExport: handleGenerateExportMock,
}));

vi.mock("../jobs/push-to-github.js", () => ({
  handlePushToGitHub: handlePushToGitHubMock,
}));

// transcode-video transitively loads config/env.js (which throws on invalid
// env) and the ffmpeg chain — mock it like the other job modules.
const { handleTranscodeVideoMock } = vi.hoisted(() => ({
  handleTranscodeVideoMock: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../jobs/transcode-video.js", () => ({
  handleTranscodeVideo: handleTranscodeVideoMock,
}));

// generate-image-variants transitively loads `sharp` (a heavy native addon) and
// r2-media — mock it like the other job modules so the bootstrap test stays
// isolated from real handler dependencies.
const { handleGenerateImageVariantsMock } = vi.hoisted(() => ({
  handleGenerateImageVariantsMock: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../jobs/generate-image-variants.js", () => ({
  handleGenerateImageVariants: handleGenerateImageVariantsMock,
}));

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Minimal env that satisfies workerEnvSchema */
function makeValidWorkerEnv(): Record<string, string> {
  return {
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://localhost/test",
    SUPABASE_SERVICE_ROLE_KEY: "svc-key",
    VITE_SUPABASE_URL: "https://proj.supabase.co",
  };
}

function setProcessEnv(vars: Record<string, string | undefined>): void {
  for (const [k, v] of Object.entries(vars)) {
    if (v === undefined) Reflect.deleteProperty(process.env, k);
    else process.env[k] = v;
  }
}

const WORKER_ENV_KEYS = [
  "DATABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "VITE_SUPABASE_URL",
  "NODE_ENV",
];

// ── Tests ─────────────────────────────────────────────────────────────────────

// ── Signal-listener hygiene ──────────────────────────────────────────────────
// Each full-mode import of ../index.js registers REAL SIGTERM/SIGINT handlers
// that call process.exit(0). If they leak past a test, they hijack the SIGTERM
// vitest's pool sends when retiring this fork, making the worker "exit
// unexpectedly" and failing CI even with all tests green. Snapshot the
// listeners before each test and remove any the test added.

let sigtermBefore: NodeJS.SignalsListener[] = [];
let sigintBefore: NodeJS.SignalsListener[] = [];

beforeEach(() => {
  sigtermBefore = process.listeners("SIGTERM");
  sigintBefore = process.listeners("SIGINT");
});

afterEach(() => {
  for (const l of process.listeners("SIGTERM")) {
    if (!sigtermBefore.includes(l)) process.removeListener("SIGTERM", l);
  }
  for (const l of process.listeners("SIGINT")) {
    if (!sigintBefore.includes(l)) process.removeListener("SIGINT", l);
  }
});

describe("worker/index: stub mode (invalid env)", () => {
  let savedEnv: Record<string, string | undefined>;

  beforeEach(() => {
    savedEnv = Object.fromEntries(
      WORKER_ENV_KEYS.map((k) => [k, process.env[k]]),
    );
    // Ensure env validation fails by removing required keys
    delete process.env.DATABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    vi.clearAllMocks();
    pgBossWorkMock.mockReset().mockResolvedValue(undefined);
    handleGenerateExportMock.mockReset().mockResolvedValue(undefined);
    handlePushToGitHubMock.mockReset().mockResolvedValue(undefined);
    vi.resetModules();
  });

  afterEach(() => {
    setProcessEnv(savedEnv);
  });

  it("does not start pg-boss when required env vars are absent", async () => {
    // Dynamic import triggers the module's top-level side effects
    await import("../index.js");
    // Give startWorker() (which is async) one tick to run if it were called
    await new Promise((r) => setTimeout(r, 0));

    expect(pgBossStartMock).not.toHaveBeenCalled();
    expect(pgBossCreateQueueMock).not.toHaveBeenCalled();
  });

  it("starts the health HTTP server even in stub mode", async () => {
    await import("../index.js");
    await new Promise((r) => setTimeout(r, 0));

    // serverListenMock should have been called (health server)
    expect(serverListenMock).toHaveBeenCalled();
  });

  it("reports 503 (not ready) on /api/v1/health in stub mode, naming missing env", async () => {
    await import("../index.js");
    await new Promise((r) => setTimeout(r, 0));

    const { statusCode, body } = callHealth();
    expect(statusCode).toBe(503);
    expect(body).toMatchObject({ service: "worker", ready: false, status: "stub" });
    // The missing required keys are surfaced so the stall is diagnosable.
    expect((body as { missing: string[] }).missing).toEqual(
      expect.arrayContaining(["DATABASE_URL", "SUPABASE_SERVICE_ROLE_KEY"]),
    );
  });
});

describe("worker/index: full mode (valid env)", () => {
  let savedEnv: Record<string, string | undefined>;

  beforeEach(() => {
    savedEnv = Object.fromEntries(
      WORKER_ENV_KEYS.map((k) => [k, process.env[k]]),
    );
    setProcessEnv(makeValidWorkerEnv());
    vi.clearAllMocks();
    pgBossWorkMock.mockReset().mockResolvedValue(undefined);
    handleGenerateExportMock.mockReset().mockResolvedValue(undefined);
    handlePushToGitHubMock.mockReset().mockResolvedValue(undefined);
    vi.resetModules();
  });

  afterEach(() => {
    setProcessEnv(savedEnv);
  });

  it("starts pg-boss and registers both job queues when env is valid", async () => {
    await import("../index.js");
    // startWorker() is async — wait for microtasks + one event-loop tick
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });

    expect(pgBossStartMock).toHaveBeenCalledTimes(1);
    expect(pgBossCreateQueueMock).toHaveBeenCalledWith("generate-export", expect.anything());
    expect(pgBossCreateQueueMock).toHaveBeenCalledWith("push-to-github", expect.anything());
  });

  // C7: pg-boss resolves a job's retry/expiry as COALESCE(job option, QUEUE ROW,
  // sender's constructor default, built-in). The worker's constructor config only
  // ever defaulted jobs the WORKER sends, so the queue row is the only floor that
  // protects a producer which forgets its options.
  it("writes the shared policy onto every queue row, creating the dead-letter sink first", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });

    // The dead-letter queue is an FK target for every other queue's policy, and
    // now carries an EXPLICIT policy of its own (both create + update) so its
    // retryLimit doesn't silently fall back to pg-boss's default of 2.
    const deadLetterPolicy = deadLetterQueueRowPolicy();
    expect(pgBossCreateQueueMock.mock.calls[0]).toEqual(["failed-jobs", deadLetterPolicy]);
    expect(pgBossUpdateQueueMock).toHaveBeenCalledWith("failed-jobs", deadLetterPolicy);
    expect(deadLetterPolicy.retryLimit).toBe(3);
    expect(deadLetterPolicy.deadLetter).toBeUndefined();

    for (const queue of ["generate-export", "push-to-github", "transcode-video", "generate-image-variants"]) {
      const expected = queueRowPolicy(queue as Parameters<typeof queueRowPolicy>[0]);
      expect(pgBossCreateQueueMock).toHaveBeenCalledWith(queue, expected);
      // createQueue is ON CONFLICT DO NOTHING, so only updateQueue migrates the
      // policy onto an ALREADY-EXISTING deployment's queue row.
      expect(pgBossUpdateQueueMock).toHaveBeenCalledWith(queue, expected);
      expect(expected.deadLetter).toBe("failed-jobs");
    }
    // Only push-to-github needs job-level dedupe (see the singletonKey test).
    expect(queueRowPolicy("push-to-github").policy).toBe("short");
    expect(queueRowPolicy("generate-export").policy).toBe("standard");
  });

  // generate-export now pushes INLINE (see generate-export.ts) — it no longer
  // enqueues a separate push-to-github hand-off — and polls faster than the 2s
  // default to cut enqueue→start latency.
  it("runs generate-export inline (no push hand-off) and polls at 1s", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });

    const call = pgBossWorkMock.mock.calls.find((c) => c[0] === "generate-export");
    expect(call?.[1]).toMatchObject({ pollingIntervalSeconds: 1 });
    const handler = call?.[call.length - 1] as (jobs: { data: unknown }[]) => Promise<void>;
    await handler([{ data: { jobId: "job-1" } }]);

    // Invoked with the jobId plus the variant self-heal enqueue (no push hand-off).
    expect(handleGenerateExportMock).toHaveBeenCalledWith("job-1", {
      enqueueImageVariants: expect.any(Function),
    });
    const deps = handleGenerateExportMock.mock.calls[0]?.[1] as {
      enqueueImageVariants: (jobs: object[]) => Promise<void>;
    };
    await deps.enqueueImageVariants([{ key: "pages/p/media/a.jpg", pageId: "p", userId: "u" }]);
    expect(pgBossInsertMock).toHaveBeenCalledWith([
      expect.objectContaining({ name: "generate-image-variants", data: { key: "pages/p/media/a.jpg", pageId: "p", userId: "u" } }),
    ]);
    // Nothing is sent to the push-to-github queue from the generate path.
    expect(pgBossSendMock).not.toHaveBeenCalledWith(
      "push-to-github",
      expect.anything(),
      expect.anything(),
    );
  });

  it("registers work handlers for both queues", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });

    const queueNames = pgBossWorkMock.mock.calls.map((c) => c[0] as string);
    expect(queueNames).toContain("generate-export");
    expect(queueNames).toContain("push-to-github");
  });

  it("reports 200 (ready) on /api/v1/health only after startWorker completes", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });

    const { statusCode, body } = callHealth();
    expect(statusCode).toBe(200);
    expect(body).toMatchObject({ status: "ok", service: "worker", ready: true });
  });

  it("propagates generation failures to pg-boss for retry", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });
    handleGenerateExportMock.mockRejectedValue(new Error("generate failed"));
    const call = pgBossWorkMock.mock.calls.find(c => c[0] === "generate-export");
    const handler = call?.[call.length - 1] as (jobs: unknown[]) => Promise<void>;
    await expect(handler([{ data: { jobId: "test-job-id" } }])).rejects.toThrow("generate failed");
    expect(handleGenerateExportMock).toHaveBeenCalledWith("test-job-id", expect.anything());
  });

  it("propagates push failures to pg-boss for retry", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });
    handlePushToGitHubMock.mockRejectedValue(new Error("push failed"));
    const handler = pgBossWorkMock.mock.calls.find(c => c[0] === "push-to-github")?.[1] as (jobs: unknown[]) => Promise<void>;
    await expect(handler([{ data: { jobId: "push-job-id", targetRepo: "owner/repo", files: [] } }])).rejects.toThrow("push failed");
    expect(handlePushToGitHubMock).toHaveBeenCalledWith("push-job-id", "owner/repo", []);
  });

  it("completes generate-export without retry when the job failed permanently", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });
    handleGenerateExportMock.mockRejectedValue(new NonRetryableJobError("Export authorization denied"));
    const call = pgBossWorkMock.mock.calls.find(c => c[0] === "generate-export");
    const handler = call?.[call.length - 1] as (jobs: unknown[]) => Promise<void>;
    await expect(handler([{ data: { jobId: "test-job-id" } }])).resolves.toBeUndefined();
    expect(handleGenerateExportMock).toHaveBeenCalledTimes(1);
  });

  it("completes push-to-github without retry when the job failed permanently", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });
    handlePushToGitHubMock.mockRejectedValue(new NonRetryableJobError("target repository was deleted"));
    const handler = pgBossWorkMock.mock.calls.find(c => c[0] === "push-to-github")?.[1] as (jobs: unknown[]) => Promise<void>;
    await expect(handler([{ data: { jobId: "push-job-id", targetRepo: "owner/repo", artifactKey: "exports/push-job-id/artifact.json" } }])).resolves.toBeUndefined();
  });

  it("marks exhausted export retries as failed in the dead-letter queue", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });
    const handler = pgBossWorkMock.mock.calls.find(c => c[0] === "failed-jobs")?.[1] as (jobs: unknown[]) => Promise<void>;
    await handler([{ data: { jobId: "exhausted-job" } }]);
    const { updateJobStatus } = await import("../services/job-status.js");
    expect(updateJobStatus).toHaveBeenCalledWith("exhausted-job", "failed", expect.objectContaining({ error: expect.any(String) }));
  });

  // M3: updateJobStatus re-throws on a Supabase error. The dead-letter handler
  // must swallow that (never rethrow — pg-boss would just re-run the dead-letter
  // job and re-fire the generic capture) and report it under a DISTINCT tag.
  it("swallows a throwing dead-letter status update and reports it distinctly", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });
    const { updateJobStatus } = await import("../services/job-status.js");
    (updateJobStatus as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("supabase unavailable"));

    const handler = pgBossWorkMock.mock.calls.find(c => c[0] === "failed-jobs")?.[1] as (jobs: unknown[]) => Promise<void>;
    // Handler resolves (does NOT rethrow) despite updateJobStatus rejecting.
    await expect(handler([{ data: { jobId: "exhausted-job" } }])).resolves.toBeUndefined();

    // The failure is reported under the distinct dead-letter-status-update tag,
    // separate from the generic "exhausted retries" capture.
    expect(sentryCaptureExceptionMock).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        tags: expect.objectContaining({ source: "dead-letter-status-update-failed" }),
      }),
    );
  });

  // The boss.on("error") handler classifies transient pooler blips (e.g. the
  // maintenance sweep's "timeout exceeded when trying to connect") as
  // self-recovering noise: warn + breadcrumb, no Sentry error — unless they
  // become sustained. Real errors keep the generic captureException path.
  function getBossErrorHandler(): (error: unknown) => void {
    const call = pgBossOnMock.mock.calls.find((c) => c[0] === "error");
    if (!call) throw new Error("boss error handler not registered");
    return call[1] as (error: unknown) => void;
  }

  it("does not send a lone transient pg-boss error to Sentry, but drops a breadcrumb", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });

    getBossErrorHandler()(new Error("timeout exceeded when trying to connect"));

    expect(sentryCaptureExceptionMock).not.toHaveBeenCalled();
    expect(sentryAddBreadcrumbMock).toHaveBeenCalledWith(
      expect.objectContaining({ category: "pg-boss", level: "warning" }),
    );
  });

  it("captures a non-transient pg-boss error under the generic source tag", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });

    const err = new Error("boom");
    getBossErrorHandler()(err);

    expect(sentryCaptureExceptionMock).toHaveBeenCalledWith(err, { tags: { source: "pg-boss" } });
  });

  it("escalates SUSTAINED transient pg-boss errors to Sentry with a distinct tag", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });

    const handler = getBossErrorHandler();
    // Default limiter escalates at 10 within the window.
    for (let i = 0; i < 10; i++) handler(new Error("timeout exceeded when trying to connect"));

    expect(sentryCaptureExceptionMock).toHaveBeenCalledTimes(1);
    expect(sentryCaptureExceptionMock).toHaveBeenCalledWith(
      expect.any(Error),
      { tags: { source: "pg-boss", transient: "sustained" } },
    );
  });

  // Circuit breaker: sustained transient errors mean the DB/pooler is down, so
  // the worker stops polling (offWork) for a cooldown instead of hammering the
  // recovering database every 1–2s per poller (the connection storm). The
  // offWork calls are issued synchronously while building the Promise.allSettled
  // array, so no await is needed to observe them. Fake timers are enabled after
  // startup so the deferred 30s re-registration timer is discarded on teardown.
  it("pauses every poller (offWork) when transient errors go sustained", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });

    vi.useFakeTimers();
    try {
      const handler = getBossErrorHandler();
      for (let i = 0; i < 10; i++) handler(new Error("timeout exceeded when trying to connect"));

      for (const q of ["failed-jobs", "generate-export", "push-to-github", "transcode-video", "generate-image-variants"]) {
        expect(pgBossOffWorkMock).toHaveBeenCalledWith(q);
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it("re-registers workers after the pause cooldown (self-healing)", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });
    const initialWorkCalls = pgBossWorkMock.mock.calls.length;

    vi.useFakeTimers();
    try {
      const handler = getBossErrorHandler();
      for (let i = 0; i < 10; i++) handler(new Error("timeout exceeded when trying to connect"));
      // Advance past the 30s pause so the deferred re-registration runs;
      // advanceTimersByTimeAsync also drains the awaited work() calls.
      await vi.advanceTimersByTimeAsync(31_000);
      expect(pgBossWorkMock.mock.calls.length).toBeGreaterThan(initialWorkCalls);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not pause again while already paused (single-flight)", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });

    vi.useFakeTimers();
    try {
      const handler = getBossErrorHandler();
      // First sustained burst pauses.
      for (let i = 0; i < 10; i++) handler(new Error("timeout exceeded when trying to connect"));
      const offWorkCallsAfterFirstBurst = pgBossOffWorkMock.mock.calls.length;
      expect(offWorkCallsAfterFirstBurst).toBeGreaterThan(0);

      // A second burst DURING the pause (before the 30s cooldown) must not issue
      // another round of offWork.
      for (let i = 0; i < 10; i++) handler(new Error("timeout exceeded when trying to connect"));
      expect(pgBossOffWorkMock.mock.calls.length).toBe(offWorkCallsAfterFirstBurst);
    } finally {
      vi.useRealTimers();
    }
  });

  it("calls boss.stop with graceful:true when SIGTERM handler is triggered", async () => {
    // Stub process.exit so the shutdown handler doesn't kill the test runner.
    const exitStub = vi.spyOn(process, "exit").mockImplementation((() => undefined) as () => never);

    const processOnCalls: Array<[string, () => void]> = [];
    const origOn = process.on.bind(process);
    const onSpy = vi
      .spyOn(process, "on")
      .mockImplementation((event: string | symbol, listener: (...args: unknown[]) => void) => {
        if (typeof event === "string" && (event === "SIGTERM" || event === "SIGINT")) {
          processOnCalls.push([event, listener as () => void]);
        }
        return origOn(event as NodeJS.Signals, listener as NodeJS.SignalsListener);
      });

    await import("../index.js");
    await vi.waitFor(() => { expect(callHealth().statusCode).toBe(200); });

    const sigtermHandler = processOnCalls.find(([e]) => e === "SIGTERM")?.[1];
    expect(sigtermHandler).toBeDefined();

    // Invoke the SIGTERM handler; boss.stop should be called
    if (sigtermHandler) {
      sigtermHandler();
      await new Promise((r) => setTimeout(r, 0));
    }

    expect(pgBossStopMock).toHaveBeenCalledWith(
      expect.objectContaining({ graceful: true }),
    );

    onSpy.mockRestore();
    exitStub.mockRestore();
  });
});
