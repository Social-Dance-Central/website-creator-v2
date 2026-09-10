// @vitest-environment node
/**
 * Additional coverage for server/worker/index.ts — targets the branches the
 * primary index.test.ts does not reach:
 *
 *   - Health server 404 path (non-/api/v1/health requests)
 *   - Port-bind 'error' handler (EADDRINUSE / other bind errors)
 *   - startWorker().catch path (pg-boss.start() throws → process.exit(1))
 *   - Startup connect retry (transient pooler errors → backoff → success/exit)
 *   - SIGTERM / SIGINT shutdown path with boss.stop()
 *   - transcode-video queue registration and job handler
 *
 * Mocks are a fresh copy (not imported) of the primary test's hoisted setup
 * so this file is self-contained and does not share module state.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type * as Lifecycle from "../../shared/pg-boss-lifecycle.js";
import { STARTUP_BACKOFF } from "../../shared/pg-boss-lifecycle.js";

// ── Hoisted mocks ─────────────────────────────────────────────────────────────

const {
  pgBossStartMock,
  pgBossStopMock,
  pgBossCreateQueueMock,
  pgBossUpdateQueueMock,
  pgBossWorkMock,
  pgBossDbCloseMock,
  pgBossCtorMock,
} = vi.hoisted(() => ({
  pgBossStartMock: vi.fn().mockResolvedValue(undefined),
  pgBossStopMock: vi.fn().mockResolvedValue(undefined),
  pgBossCreateQueueMock: vi.fn().mockResolvedValue(undefined),
  pgBossUpdateQueueMock: vi.fn().mockResolvedValue(undefined),
  pgBossWorkMock: vi.fn().mockResolvedValue(undefined),
  // releasePgBoss (shared/pg-boss-lifecycle) closes the pool via getDb().close()
  pgBossDbCloseMock: vi.fn().mockResolvedValue(undefined),
  // Captures constructor options so the pool budget/timeouts are asserted.
  pgBossCtorMock: vi.fn(),
}));

// The retry loop sleeps between attempts. Instead of fake timers (fragile with
// vitest's async module re-imports), keep the REAL lifecycle helpers but make
// the sleep a gate the test opens explicitly: each pending sleep pushes its
// resolver here, so a test can inspect mid-retry state (503 "connecting", pool
// released) before letting the next attempt run.
const { retrySleeps } = vi.hoisted(() => ({
  retrySleeps: [] as Array<() => void>,
}));
vi.mock("../../shared/pg-boss-lifecycle.js", async (importOriginal) => {
  const mod = await importOriginal<typeof Lifecycle>();
  return {
    ...mod,
    connectWithRetry: <T,>(opts: Parameters<typeof mod.connectWithRetry<T>>[0]) =>
      mod.connectWithRetry<T>({
        ...opts,
        sleep: () => new Promise<void>((resolve) => { retrySleeps.push(resolve); }),
      }),
  };
});

/** Wait for the retry loop to park on its next sleep, then release it. */
async function releaseNextRetrySleep(): Promise<void> {
  await vi.waitFor(() => { expect(retrySleeps.length).toBeGreaterThan(0); });
  retrySleeps.shift()?.();
}

/** The Supavisor session-pooler cap error, as pg surfaces it. */
function poolerExhausted(): Error {
  return Object.assign(
    new Error("(EMAXCONNSESSION) max clients reached in session mode - max clients are limited to pool_size: 15"),
    { code: "XX000" },
  );
}

const { handleGenerateExportMock } = vi.hoisted(() => ({
  handleGenerateExportMock: vi.fn().mockResolvedValue(undefined),
}));
const { handlePushToGitHubMock } = vi.hoisted(() => ({
  handlePushToGitHubMock: vi.fn().mockResolvedValue(undefined),
}));
const { handleTranscodeVideoMock } = vi.hoisted(() => ({
  handleTranscodeVideoMock: vi.fn().mockResolvedValue(undefined),
}));

// http mock — we capture the request handler AND the server event emitter
// so we can invoke both the 404 path and the error path from tests.
type HttpHandler = (req: { url: string }, res: {
  writeHead: (code: number, headers?: Record<string, string>) => void;
  end: (body?: string) => void;
}) => void;

const { capturedHandlers, createServerMock } =
  vi.hoisted(() => {
    const capturedHandlers: {
      requestHandler?: HttpHandler;
      errorHandler?: (err: NodeJS.ErrnoException) => void;
    } = {};

    const serverListenMock = vi.fn((_port: number, cb?: () => void) => { cb?.(); });
    const serverOnMock = vi.fn((event: string, handler: (err: NodeJS.ErrnoException) => void) => {
      if (event === "error") capturedHandlers.errorHandler = handler;
    });

    const createServerMock = vi.fn((handler: HttpHandler) => {
      capturedHandlers.requestHandler = handler;
      return { listen: serverListenMock, on: serverOnMock };
    });

    return { capturedHandlers, serverListenMock, serverOnMock, createServerMock };
  });

vi.mock("node:http", () => ({
  createServer: createServerMock,
}));

// Models pg-boss's real lifecycle: start() flips `started`; stop() only closes
// the pool when started (after a FAILED start it is a no-op, which is why
// releasePgBoss closes the db directly); Db.close() flips `opened` false so a
// second close is skipped. Keeps the release-path assertions honest.
vi.mock("pg-boss", () => ({
  default: class PgBossMock {
    started = false;
    db = {
      opened: true,
      close: async () => {
        this.db.opened = false;
        await pgBossDbCloseMock();
      },
    };
    constructor(options: unknown) { pgBossCtorMock(options); }
    on = vi.fn();
    start = async () => {
      await pgBossStartMock();
      this.started = true;
    };
    stop = async (options?: unknown) => {
      await pgBossStopMock(options);
      if (this.started && this.db.opened) await this.db.close();
    };
    createQueue = pgBossCreateQueueMock;
    updateQueue = pgBossUpdateQueueMock;
    work = pgBossWorkMock;
    send = vi.fn().mockResolvedValue("sent-job-id");
    getDb = () => this.db;
  },
}));

vi.mock("../jobs/generate-export.js", () => ({
  handleGenerateExport: handleGenerateExportMock,
}));
vi.mock("../jobs/push-to-github.js", () => ({
  handlePushToGitHub: handlePushToGitHubMock,
}));
vi.mock("../jobs/transcode-video.js", () => ({
  handleTranscodeVideo: handleTranscodeVideoMock,
}));
// generate-image-variants pulls in `sharp` (native addon) — mock it like the
// other job modules so importing index.js stays isolated.
const { handleGenerateImageVariantsMock } = vi.hoisted(() => ({
  handleGenerateImageVariantsMock: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../jobs/generate-image-variants.js", () => ({
  handleGenerateImageVariants: handleGenerateImageVariantsMock,
}));

// Capture structured logger calls (index.ts logs via getLogger(), not console)
// and make runWithLogger a passthrough so wrapped job handlers still execute.
const { loggerMock } = vi.hoisted(() => {
  const l = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    fatal: vi.fn(),
    child: () => l,
  };
  return { loggerMock: l };
});
vi.mock("../../shared/logger.js", () => ({
  getLogger: () => loggerMock,
  setRootLogger: () => loggerMock,
  runWithLogger: (_bindings: unknown, fn: () => unknown) => fn(),
}));

// ── Env helpers ───────────────────────────────────────────────────────────────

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

// ── Signal-listener cleanup (same hygiene as primary test) ────────────────────

let sigtermBefore: NodeJS.SignalsListener[] = [];
let sigintBefore: NodeJS.SignalsListener[] = [];

beforeEach(() => {
  sigtermBefore = process.listeners("SIGTERM");
  sigintBefore = process.listeners("SIGINT");
  // Never let a pending backoff gate from an earlier test satisfy a later one.
  retrySleeps.length = 0;
});

afterEach(() => {
  for (const l of process.listeners("SIGTERM")) {
    if (!sigtermBefore.includes(l)) process.removeListener("SIGTERM", l);
  }
  for (const l of process.listeners("SIGINT")) {
    if (!sigintBefore.includes(l)) process.removeListener("SIGINT", l);
  }
});

// ── Tests ─────────────────────────────────────────────────────────────────────

describe("worker/index coverage: health server 404 path", () => {
  let savedEnv: Record<string, string | undefined>;

  beforeEach(() => {
    savedEnv = Object.fromEntries(WORKER_ENV_KEYS.map((k) => [k, process.env[k]]));
    setProcessEnv(makeValidWorkerEnv());
    vi.clearAllMocks();
    vi.resetModules();
    // Reset captured handlers
    capturedHandlers.requestHandler = undefined;
    capturedHandlers.errorHandler = undefined;
  });

  afterEach(() => {
    setProcessEnv(savedEnv);
  });

  it("responds 404 for non-health URLs", async () => {
    await import("../index.js");
    await new Promise((r) => setTimeout(r, 10));

    expect(capturedHandlers.requestHandler).toBeDefined();

    const writeHeadMock = vi.fn();
    const endMock = vi.fn();
    capturedHandlers.requestHandler!(
      { url: "/some-other-path" },
      { writeHead: writeHeadMock, end: endMock },
    );

    expect(writeHeadMock).toHaveBeenCalledWith(404);
    expect(endMock).toHaveBeenCalled();
  });

  it("responds 200 with JSON for /api/v1/health", async () => {
    await import("../index.js");
    await new Promise((r) => setTimeout(r, 10));

    const writeHeadMock = vi.fn();
    const endMock = vi.fn();
    capturedHandlers.requestHandler!(
      { url: "/api/v1/health" },
      { writeHead: writeHeadMock, end: endMock },
    );

    expect(writeHeadMock).toHaveBeenCalledWith(200, expect.objectContaining({ "Content-Type": "application/json" }));
    const body = JSON.parse(endMock.mock.calls[0]?.[0] as string) as { status: string; service: string };
    expect(body).toMatchObject({ status: "ok", service: "worker" });
  });
});

describe("worker/index coverage: health server error handler (port-bind failure)", () => {
  let savedEnv: Record<string, string | undefined>;

  beforeEach(() => {
    savedEnv = Object.fromEntries(WORKER_ENV_KEYS.map((k) => [k, process.env[k]]));
    setProcessEnv(makeValidWorkerEnv());
    vi.clearAllMocks();
    vi.resetModules();
    capturedHandlers.requestHandler = undefined;
    capturedHandlers.errorHandler = undefined;
  });

  afterEach(() => {
    setProcessEnv(savedEnv);
  });

  it("logs a warning and does not throw when the health server fails to bind", async () => {
    await import("../index.js");
    await new Promise((r) => setTimeout(r, 10));

    expect(capturedHandlers.errorHandler).toBeDefined();

    loggerMock.warn.mockClear();
    const err = Object.assign(new Error("EADDRINUSE"), { code: "EADDRINUSE" }) as NodeJS.ErrnoException;

    expect(() => { capturedHandlers.errorHandler!(err); }).not.toThrow();
    expect(loggerMock.warn).toHaveBeenCalledWith(
      expect.objectContaining({ err }),
      expect.stringContaining("could not bind"),
    );
  });
});

describe("worker/index coverage: startWorker failure path", () => {
  let savedEnv: Record<string, string | undefined>;
  let exitStub: ReturnType<typeof vi.spyOn>;
  let errorSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    savedEnv = Object.fromEntries(WORKER_ENV_KEYS.map((k) => [k, process.env[k]]));
    setProcessEnv(makeValidWorkerEnv());
    vi.clearAllMocks();
    vi.resetModules();
    capturedHandlers.requestHandler = undefined;
    capturedHandlers.errorHandler = undefined;
    exitStub = vi.spyOn(process, "exit").mockImplementation((() => undefined) as () => never);
    errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    // Restore in afterEach so a failing assertion cannot leave process.exit
    // stubbed (or a rejecting start()) for every later test in the file.
    exitStub.mockRestore();
    errorSpy.mockRestore();
    setProcessEnv(savedEnv);
  });

  it("calls process.exit(1) when startWorker() rejects (pg-boss.start throws)", async () => {
    pgBossStartMock.mockRejectedValueOnce(new Error("DB connection failed"));

    await import("../index.js");
    await new Promise((r) => setTimeout(r, 50));

    expect(exitStub).toHaveBeenCalledWith(1);
    // A non-transient error is NOT retried — one attempt, then exit — and the
    // pool of the failed instance is released before the process goes down
    // (start() failed → pg-boss stop() is a no-op → closed directly).
    expect(pgBossStartMock).toHaveBeenCalledTimes(1);
    expect(pgBossDbCloseMock).toHaveBeenCalledTimes(1);
    expect(retrySleeps).toHaveLength(0);
  });

  it("releases the pool and exits when a handler registration fails after connect", async () => {
    pgBossWorkMock.mockRejectedValueOnce(new Error("work registration failed"));

    await import("../index.js");
    await vi.waitFor(() => { expect(exitStub).toHaveBeenCalledWith(1); });

    // Started instance → stop({graceful:false}) is what closes the pool; the
    // direct close is skipped because stop already flipped db.opened.
    expect(pgBossStopMock).toHaveBeenCalledWith(expect.objectContaining({ graceful: false }));
    expect(pgBossDbCloseMock).toHaveBeenCalledTimes(1);
    expect(capturedHandlers.requestHandler).toBeDefined();
    const res = {
      statusCode: 0,
      body: "",
      writeHead(code: number) { this.statusCode = code; },
      end(chunk?: string) { this.body = chunk ?? ""; },
    };
    capturedHandlers.requestHandler?.({ url: "/api/v1/health" }, res);
    expect(res.statusCode).toBe(503);
    expect(JSON.parse(res.body)).toMatchObject({ ready: false, status: "startup-failed" });
  });
});

describe("worker/index coverage: startup connect retry (session pooler exhausted)", () => {
  let savedEnv: Record<string, string | undefined>;
  let exitStub: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    savedEnv = Object.fromEntries(WORKER_ENV_KEYS.map((k) => [k, process.env[k]]));
    setProcessEnv(makeValidWorkerEnv());
    vi.clearAllMocks();
    vi.resetModules();
    capturedHandlers.requestHandler = undefined;
    capturedHandlers.errorHandler = undefined;
    exitStub = vi.spyOn(process, "exit").mockImplementation((() => undefined) as () => never);
  });

  afterEach(() => {
    // Cleanup here (not at the end of a test body) so one failed assertion
    // cannot cascade into every later test via a still-rejecting start().
    exitStub.mockRestore();
    pgBossStartMock.mockReset();
    pgBossStartMock.mockResolvedValue(undefined);
    setProcessEnv(savedEnv);
  });

  function health(): { statusCode: number; body: Record<string, unknown> } {
    const res = {
      statusCode: 0,
      body: "",
      writeHead(code: number) { this.statusCode = code; },
      end(chunk?: string) { this.body = chunk ?? ""; },
    };
    capturedHandlers.requestHandler?.({ url: "/api/v1/health" }, res);
    return { statusCode: res.statusCode, body: res.body ? (JSON.parse(res.body) as Record<string, unknown>) : {} };
  }

  it("constructs pg-boss with the budgeted pool cap, timeouts and no cron scheduler", async () => {
    await import("../index.js");
    await vi.waitFor(() => { expect(pgBossWorkMock).toHaveBeenCalled(); });

    expect(pgBossCtorMock).toHaveBeenCalledTimes(1);
    expect(pgBossCtorMock).toHaveBeenCalledWith(expect.objectContaining({
      connectionString: "postgresql://localhost/test",
      max: 2,
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 10_000,
      query_timeout: 60_000,
      statement_timeout: 60_000,
      keepAlive: true,
      application_name: "pgboss-worker",
      schedule: false,
    }));
    // C7/A-24: constructor-level retry/expiry only defaults jobs sent by THIS
    // instance, so the real policy lives on the queue rows instead.
    const options = pgBossCtorMock.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(options).not.toHaveProperty("retryLimit");
    expect(options).not.toHaveProperty("retryDelay");
    expect(options).not.toHaveProperty("expireInSeconds");
  });

  it("retries a transient createQueue failure with a fresh instance and reports 'connecting' meanwhile", async () => {
    // start() succeeds, then the first createQueue hits the pooler cap — the
    // exact production frame from Sentry issue 146037164.
    pgBossCreateQueueMock.mockRejectedValueOnce(poolerExhausted());

    await import("../index.js");

    // Parked on the backoff sleep: not ready, attempt 2 announced, pool released.
    await vi.waitFor(() => { expect(retrySleeps.length).toBe(1); });
    const parked = health();
    expect(parked.statusCode).toBe(503);
    expect(parked.body).toMatchObject({ service: "worker", ready: false, status: "connecting", attempt: 2 });
    expect(parked.body.retryInMs).toBeGreaterThan(0);
    // start() had succeeded, so the started-instance path releases the pool
    // via stop({graceful:false}) — exactly once, no double close.
    expect(pgBossStopMock).toHaveBeenCalledWith(expect.objectContaining({ graceful: false }));
    expect(pgBossDbCloseMock).toHaveBeenCalledTimes(1);
    expect(loggerMock.warn).toHaveBeenCalledWith(
      expect.objectContaining({ attempt: 1 }),
      expect.stringMatching(/retrying/),
    );

    retrySleeps.shift()?.();

    await vi.waitFor(() => { expect(health().statusCode).toBe(200); });
    // Second attempt used a brand-new instance (never start() the same one twice).
    expect(pgBossCtorMock).toHaveBeenCalledTimes(2);
    expect(pgBossStartMock).toHaveBeenCalledTimes(2);
    // 1 failed call on attempt 1 + the full 6-queue pass on attempt 2.
    expect(pgBossCreateQueueMock).toHaveBeenCalledTimes(1 + 6);
    expect(exitStub).not.toHaveBeenCalled();
  });

  it("gives up after the bounded retry budget, releasing every pool, then exits 1", async () => {
    pgBossStartMock.mockRejectedValue(poolerExhausted());
    const { maxAttempts } = STARTUP_BACKOFF;

    await import("../index.js");

    // The loop parks once per retry: maxAttempts − 1 gates before it gives up.
    for (let i = 0; i < maxAttempts - 1; i++) {
      await releaseNextRetrySleep();
    }
    await vi.waitFor(() => { expect(exitStub).toHaveBeenCalledWith(1); });

    expect(exitStub).toHaveBeenCalledTimes(1);
    expect(pgBossStartMock).toHaveBeenCalledTimes(maxAttempts);
    expect(pgBossCtorMock).toHaveBeenCalledTimes(maxAttempts);
    // Every attempt failed in start() → stop() is a no-op → closed directly.
    expect(pgBossDbCloseMock).toHaveBeenCalledTimes(maxAttempts);
    expect(retrySleeps).toHaveLength(0);
    expect(loggerMock.fatal).toHaveBeenCalledWith(
      expect.objectContaining({ err: expect.objectContaining({ message: expect.stringMatching(/max clients/) }) }),
      "worker failed to start",
    );
  });
});

describe("worker/index coverage: transcode-video queue registration", () => {
  let savedEnv: Record<string, string | undefined>;

  beforeEach(() => {
    savedEnv = Object.fromEntries(WORKER_ENV_KEYS.map((k) => [k, process.env[k]]));
    setProcessEnv(makeValidWorkerEnv());
    vi.clearAllMocks();
    vi.resetModules();
    capturedHandlers.requestHandler = undefined;
    capturedHandlers.errorHandler = undefined;
  });

  afterEach(() => {
    setProcessEnv(savedEnv);
  });

  it("registers transcode-video queue and work handler", async () => {
    await import("../index.js");
    await new Promise((r) => setTimeout(r, 10));

    expect(pgBossCreateQueueMock).toHaveBeenCalledWith(
      "transcode-video",
      expect.objectContaining({ name: "transcode-video" }),
    );
    const queueNames = pgBossWorkMock.mock.calls.map((c) => c[0] as string);
    expect(queueNames).toContain("transcode-video");
  });

  it("transcode-video handler calls handleTranscodeVideo with the job key", async () => {
    handleTranscodeVideoMock.mockResolvedValueOnce(undefined);

    let capturedHandler: ((jobs: unknown[]) => Promise<void>) | undefined;
    pgBossWorkMock.mockImplementation(
      async (queueName: string, handler: (jobs: unknown[]) => Promise<void>) => {
        if (queueName === "transcode-video") {
          capturedHandler = handler;
        }
      },
    );

    await import("../index.js");
    await new Promise((r) => setTimeout(r, 10));

    expect(capturedHandler).toBeDefined();
    await capturedHandler!([{ data: { key: "uploads/video.mp4" } }]);
    expect(handleTranscodeVideoMock).toHaveBeenCalledWith("uploads/video.mp4");
  });

  it("transcode-video handler rethrows errors so pg-boss can retry", async () => {
    const transcodeError = new Error("ffmpeg failed");
    handleTranscodeVideoMock.mockRejectedValueOnce(transcodeError);

    let capturedHandler: ((jobs: unknown[]) => Promise<void>) | undefined;
    pgBossWorkMock.mockImplementation(
      async (queueName: string, handler: (jobs: unknown[]) => Promise<void>) => {
        if (queueName === "transcode-video") {
          capturedHandler = handler;
        }
      },
    );

    await import("../index.js");
    await new Promise((r) => setTimeout(r, 10));

    expect(capturedHandler).toBeDefined();
    await expect(
      capturedHandler!([{ data: { key: "uploads/video.mp4" } }]),
    ).rejects.toThrow("ffmpeg failed");
  });
});

describe("worker/index coverage: SIGINT shutdown path", () => {
  let savedEnv: Record<string, string | undefined>;

  beforeEach(() => {
    savedEnv = Object.fromEntries(WORKER_ENV_KEYS.map((k) => [k, process.env[k]]));
    setProcessEnv(makeValidWorkerEnv());
    vi.clearAllMocks();
    vi.resetModules();
    capturedHandlers.requestHandler = undefined;
    capturedHandlers.errorHandler = undefined;
  });

  afterEach(() => {
    setProcessEnv(savedEnv);
  });

  it("SIGINT handler calls boss.stop with graceful:true", async () => {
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

    const sigintHandler = processOnCalls.find(([e]) => e === "SIGINT")?.[1];
    expect(sigintHandler).toBeDefined();

    if (sigintHandler) {
      sigintHandler();
      await new Promise((r) => setTimeout(r, 0));
    }

    expect(pgBossStopMock).toHaveBeenCalledWith(
      expect.objectContaining({ graceful: true }),
    );

    onSpy.mockRestore();
    exitStub.mockRestore();
  });
});
