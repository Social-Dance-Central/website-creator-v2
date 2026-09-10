// @vitest-environment node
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

// ── Hoisted mocks ─────────────────────────────────────────────────────────────

const {
  pgBossStartMock,
  pgBossStopMock,
  pgBossCreateQueueMock,
  pgBossUpdateQueueMock,
  pgBossWorkMock,
  pgBossSendMock,
  pgBossDbCloseMock,
} = vi.hoisted(() => ({
  pgBossStartMock: vi.fn().mockResolvedValue(undefined),
  pgBossStopMock: vi.fn().mockResolvedValue(undefined),
  pgBossCreateQueueMock: vi.fn().mockResolvedValue(undefined),
  pgBossUpdateQueueMock: vi.fn().mockResolvedValue(undefined),
  pgBossWorkMock: vi.fn().mockResolvedValue(undefined),
  pgBossSendMock: vi.fn().mockResolvedValue("sent-job-id"),
  // releasePgBoss (shared/pg-boss-lifecycle) closes the pool via getDb().close()
  pgBossDbCloseMock: vi.fn().mockResolvedValue(undefined),
}));

const { handleGenerateExportMock } = vi.hoisted(() => ({
  handleGenerateExportMock: vi.fn().mockResolvedValue(undefined),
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
    on = vi.fn();
    start = pgBossStartMock;
    stop = pgBossStopMock;
    createQueue = pgBossCreateQueueMock;
    updateQueue = pgBossUpdateQueueMock;
    work = pgBossWorkMock;
    send = pgBossSendMock;
    getDb = () => ({ opened: true, close: pgBossDbCloseMock });
  },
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
    vi.resetModules();
  });

  afterEach(() => {
    setProcessEnv(savedEnv);
  });

  it("starts pg-boss and registers both job queues when env is valid", async () => {
    await import("../index.js");
    // startWorker() is async — wait for microtasks + one event-loop tick
    await new Promise((r) => setTimeout(r, 10));

    expect(pgBossStartMock).toHaveBeenCalledTimes(1);
    const created = pgBossCreateQueueMock.mock.calls.map((c) => c[0] as string);
    expect(created).toEqual(
      expect.arrayContaining([
        "generate-export-dlq",
        "push-to-github-dlq",
        "generate-export",
        "push-to-github",
        "transcode-video",
        "generate-image-variants",
      ]),
    );
    // Dead-letter queues are FK targets, so they must be created FIRST.
    expect(created.indexOf("generate-export-dlq")).toBeLessThan(created.indexOf("generate-export"));
    expect(created.indexOf("push-to-github-dlq")).toBeLessThan(created.indexOf("push-to-github"));
  });

  // C7/A-24: the policy has to live on the QUEUE ROW, not on this instance's
  // constructor config — the web service is what sends generate-export jobs and
  // pg-boss only falls back to the SENDER's constructor defaults
  // (plans.js `COALESCE(j.retry_limit, q.retry_limit, retry_limit_default, 2)`).
  it("gives every queue an explicit retry/expiry policy on the queue row", async () => {
    await import("../index.js");
    await new Promise((r) => setTimeout(r, 10));

    const policyFor = (name: string) =>
      pgBossCreateQueueMock.mock.calls.find((c) => c[0] === name)?.[1] as
        | Record<string, unknown>
        | undefined;

    for (const queue of [
      "generate-export",
      "push-to-github",
      "transcode-video",
      "generate-image-variants",
      "generate-export-dlq",
      "push-to-github-dlq",
    ]) {
      const policy = policyFor(queue);
      expect(policy, queue).toBeDefined();
      expect(policy).toMatchObject({
        name: queue,
        retryLimit: expect.any(Number) as unknown,
        retryDelay: expect.any(Number) as unknown,
        // expireInSeconds (NOT expireInMinutes): pg-boss v10's createQueue reads
        // options.expireInSeconds and silently drops expireInMinutes.
        expireInSeconds: expect.any(Number) as unknown,
      });
    }

    expect(policyFor("generate-export")).toMatchObject({ deadLetter: "generate-export-dlq" });
    expect(policyFor("push-to-github")).toMatchObject({
      deadLetter: "push-to-github-dlq",
      // `singletonKey` on the send is inert under the default `standard` policy.
      policy: "short",
    });
    // The push can legitimately run for a long time (batched blob uploads with
    // backoff + tree retries); expiry must not re-activate it mid-push.
    expect(
      (policyFor("push-to-github") as { expireInSeconds: number }).expireInSeconds,
    ).toBeGreaterThanOrEqual(30 * 60);
  });

  it("migrates the policy onto queues that already exist (createQueue is ON CONFLICT DO NOTHING)", async () => {
    await import("../index.js");
    await new Promise((r) => setTimeout(r, 10));

    for (const call of pgBossCreateQueueMock.mock.calls) {
      const [name, options] = call as [string, Record<string, unknown>];
      expect(pgBossUpdateQueueMock).toHaveBeenCalledWith(name, options);
    }
  });

  it("does not set retry/expiry defaults on the pg-boss constructor", async () => {
    const PgBossMod = (await import("pg-boss")) as unknown as {
      default: new (options: Record<string, unknown>) => unknown;
    };
    const ctorSpy = vi.fn();
    const Original = PgBossMod.default;
    class Spied extends (Original as new (o: Record<string, unknown>) => object) {
      constructor(options: Record<string, unknown>) {
        ctorSpy(options);
        super(options);
      }
    }
    PgBossMod.default = Spied as unknown as new (o: Record<string, unknown>) => unknown;
    try {
      await import("../index.js");
      await new Promise((r) => setTimeout(r, 10));
      const options = ctorSpy.mock.calls[0]?.[0] as Record<string, unknown> | undefined;
      expect(options).toBeDefined();
      expect(options).not.toHaveProperty("retryLimit");
      expect(options).not.toHaveProperty("retryDelay");
      expect(options).not.toHaveProperty("expireInSeconds");
    } finally {
      PgBossMod.default = Original;
    }
  });

  it("registers work handlers for both queues", async () => {
    await import("../index.js");
    await new Promise((r) => setTimeout(r, 10));

    const queueNames = pgBossWorkMock.mock.calls.map((c) => c[0] as string);
    expect(queueNames).toContain("generate-export");
    expect(queueNames).toContain("push-to-github");
  });

  it("reports 200 (ready) on /api/v1/health only after startWorker completes", async () => {
    await import("../index.js");
    await new Promise((r) => setTimeout(r, 10));

    const { statusCode, body } = callHealth();
    expect(statusCode).toBe(200);
    expect(body).toMatchObject({ status: "ok", service: "worker", ready: true });
  });

  // C6/A-23: these handlers used to log the error and return, so pg-boss saw a
  // SUCCESS and never retried or dead-lettered a failed export. The rejection
  // must propagate out of the work() callback.
  it("dispatches the generate-export handler and propagates its rejection to pg-boss", async () => {
    const boom = new Error("generate failed");
    handleGenerateExportMock.mockRejectedValue(boom);

    let handlerResult: Promise<void> | undefined;
    pgBossWorkMock.mockImplementation(
      (queueName: string, ...rest: unknown[]) => {
        const handler = rest[rest.length - 1] as (jobs: unknown[]) => Promise<void>;
        if (queueName === "generate-export") {
          handlerResult = handler([
            { data: { jobId: "test-job-id" }, retryCount: 0, retryLimit: 3 },
          ]);
          // Swallow here so the module bootstrap doesn't see the rejection; the
          // assertion below is what proves it propagated.
          return handlerResult.catch(() => undefined);
        }
        return Promise.resolve();
      },
    );

    await import("../index.js");
    await new Promise((r) => setTimeout(r, 10));

    // handleGenerateExport is called with the job's jobId, an injected enqueue
    // callback (reusing the worker's shared pg-boss pool) and the pg-boss
    // attempt counters (which need includeMetadata: true).
    expect(handleGenerateExportMock).toHaveBeenCalledWith(
      "test-job-id",
      expect.any(Function),
      { retryCount: 0, retryLimit: 3 },
    );
    expect(handlerResult).toBeDefined();
    await expect(handlerResult).rejects.toBe(boom);
  });

  it("dispatches the push-to-github handler and propagates its rejection to pg-boss", async () => {
    const boom = new Error("push failed");
    handlePushToGitHubMock.mockRejectedValue(boom);

    let handlerResult: Promise<void> | undefined;
    pgBossWorkMock.mockImplementation((queueName: string, ...rest: unknown[]) => {
      const handler = rest[rest.length - 1] as (jobs: unknown[]) => Promise<void>;
      if (queueName === "push-to-github") {
        handlerResult = handler([
          {
            data: { jobId: "push-job-id", targetRepo: "owner/repo", files: [] },
            retryCount: 2,
            retryLimit: 2,
          },
        ]);
        return handlerResult.catch(() => undefined);
      }
      return Promise.resolve();
    });

    await import("../index.js");
    await new Promise((r) => setTimeout(r, 10));

    expect(handlePushToGitHubMock).toHaveBeenCalledWith("push-job-id", "owner/repo", [], {
      retryCount: 2,
      retryLimit: 2,
    });
    expect(handlerResult).toBeDefined();
    await expect(handlerResult).rejects.toBe(boom);
  });

  it("registers the retry-aware queues with includeMetadata so attempt counters are available", async () => {
    await import("../index.js");
    await new Promise((r) => setTimeout(r, 10));

    for (const queue of ["generate-export", "push-to-github"]) {
      const call = pgBossWorkMock.mock.calls.find((c) => c[0] === queue);
      expect(call, queue).toBeDefined();
      expect(call?.[1]).toMatchObject({ includeMetadata: true });
    }
  });

  it("enqueues the push-to-github hand-off with singletonKey = export job id", async () => {
    handleGenerateExportMock.mockImplementation(
      async (_jobId: string, enqueue: (payload: unknown) => Promise<unknown>) => {
        await enqueue({ jobId: "dedupe-me", targetRepo: "repo", files: [] });
      },
    );
    pgBossWorkMock.mockImplementation((queueName: string, ...rest: unknown[]) => {
      const handler = rest[rest.length - 1] as (jobs: unknown[]) => Promise<void>;
      if (queueName === "generate-export") {
        return handler([{ data: { jobId: "dedupe-me" }, retryCount: 1, retryLimit: 3 }]);
      }
      return Promise.resolve();
    });

    await import("../index.js");
    await new Promise((r) => setTimeout(r, 10));

    expect(pgBossSendMock).toHaveBeenCalledWith(
      "push-to-github",
      expect.objectContaining({ jobId: "dedupe-me" }),
      { singletonKey: "dedupe-me" },
    );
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
    await new Promise((r) => setTimeout(r, 10));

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
