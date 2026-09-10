// @vitest-environment node
vi.mock("../services/job-status.js", () => ({ updateJobStatus: vi.fn() }));
vi.mock("../services/media-job-access.js", () => ({ authorizeMediaJob: vi.fn().mockResolvedValue(true) }));
/**
 * Additional coverage for server/worker/index.ts — targets the branches the
 * primary index.test.ts does not reach:
 *
 *   - Health server 404 path (non-/api/v1/health requests)
 *   - Port-bind 'error' handler (EADDRINUSE / other bind errors)
 *   - startWorker().catch path (pg-boss.start() throws → process.exit(1))
 *   - SIGTERM / SIGINT shutdown path with boss.stop()
 *   - transcode-video queue registration and job handler
 *
 * Mocks are a fresh copy (not imported) of the primary test's hoisted setup
 * so this file is self-contained and does not share module state.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ── Hoisted mocks ─────────────────────────────────────────────────────────────

const {
  pgBossStartMock,
  pgBossStopMock,
  pgBossCreateQueueMock,
  pgBossWorkMock,
} = vi.hoisted(() => ({
  pgBossStartMock: vi.fn().mockResolvedValue(undefined),
  pgBossStopMock: vi.fn().mockResolvedValue(undefined),
  pgBossCreateQueueMock: vi.fn().mockResolvedValue(undefined),
  pgBossWorkMock: vi.fn().mockResolvedValue(undefined),
}));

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

vi.mock("pg-boss", () => ({
  default: class PgBossMock {
    on = vi.fn();
    start = pgBossStartMock;
    stop = pgBossStopMock;
    createQueue = pgBossCreateQueueMock;
    work = pgBossWorkMock;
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

  it("calls process.exit(1) when startWorker() rejects (pg-boss.start throws)", async () => {
    pgBossStartMock.mockRejectedValueOnce(new Error("DB connection failed"));
    const exitStub = vi.spyOn(process, "exit").mockImplementation((() => undefined) as () => never);
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    await import("../index.js");
    await new Promise((r) => setTimeout(r, 50));

    expect(exitStub).toHaveBeenCalledWith(1);

    exitStub.mockRestore();
    errorSpy.mockRestore();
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

    expect(pgBossCreateQueueMock).toHaveBeenCalledWith("transcode-video");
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
