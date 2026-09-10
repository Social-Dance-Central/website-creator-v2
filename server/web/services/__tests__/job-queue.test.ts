// @vitest-environment node
import { createServer, type Socket } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// job-queue.ts imports the web env module (server/web/config/env.ts), which
// requires SUPABASE_SERVICE_ROLE_KEY. Stub it so the module's own env
// validation succeeds; the tests below only care about DATABASE_URL.
beforeEach(() => {
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc-key");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("queue readiness with the real pg-boss pool", () => {
  it("closes a connection that stalls during startup instead of retaining it forever", async () => {
    const sockets = new Set<Socket>();
    const server = createServer((socket) => {
      sockets.add(socket);
      socket.on("data", () => { /* Accept the startup message but never respond. */ });
      socket.on("close", () => { sockets.delete(socket); });
    });
    await new Promise<void>((resolve) => { server.listen(0, "127.0.0.1", resolve); });
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing TCP port");
    vi.stubEnv("DATABASE_URL", `postgres://test:test@127.0.0.1:${String(address.port)}/test?sslmode=disable`);
    const { checkQueueConnection, stopWebBoss } = await import("../job-queue.js");
    try {
      await expect(checkQueueConnection()).rejects.toThrow(/timeout|terminated/i);
      await vi.waitFor(() => { expect(sockets.size).toBe(0); });
    } finally {
      await stopWebBoss();
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => { if (error) reject(error); else resolve(); });
      });
    }
  }, 10_000);

  it("skips pool initialization for a probe whose deadline has already expired", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://test:test@127.0.0.1:1/test");
    const { checkQueueConnection } = await import("../job-queue.js");
    const controller = new AbortController();
    controller.abort(new Error("deadline expired"));
    await expect(checkQueueConnection(controller.signal)).rejects.toThrow("deadline expired");
  });
});

describe("shared pg-boss instance lifecycle (mocked pg-boss)", () => {
  /** Register a pg-boss mock for this test only; afterEach resets modules + unmocks. */
  async function mockPgBoss(startImpl: () => Promise<void>) {
    const ctor = vi.fn();
    const stop = vi.fn(async () => undefined);
    const dbClose = vi.fn(async () => undefined);
    const createQueue = vi.fn(async () => undefined);
    const send = vi.fn(async () => "job-id");
    const insert = vi.fn(async () => undefined);
    vi.doMock("pg-boss", () => ({
      default: class PgBossMock {
        constructor(options: unknown) { ctor(options); }
        on = vi.fn();
        start = vi.fn(startImpl);
        stop = stop;
        createQueue = createQueue;
        send = send;
        insert = insert;
        getDb = () => ({ opened: true, close: dbClose, executeSql: async () => ({ rows: [] }) });
      },
    }));
    vi.stubEnv("DATABASE_URL", "postgres://test:test@127.0.0.1:1/test");
    const mod = await import("../job-queue.js");
    return { mod, ctor, stop, dbClose, createQueue, send, insert };
  }

  afterEach(() => {
    vi.doUnmock("pg-boss");
  });

  it("caps the web pool at 2 and disables the cron scheduler + maintenance (worker owns those)", async () => {
    const { mod, ctor } = await mockPgBoss(async () => undefined);
    await mod.enqueue("generate-export", { jobId: "j1" });
    expect(ctor).toHaveBeenCalledTimes(1);
    expect(ctor).toHaveBeenCalledWith(expect.objectContaining({
      max: 2,
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 10_000,
      application_name: "pgboss-web",
      schedule: false,
      supervise: false,
    }));
  });

  it("closes the orphaned pool when start() fails and builds a fresh instance on the next call", async () => {
    let calls = 0;
    const { mod, ctor, dbClose, send } = await mockPgBoss(async () => {
      calls += 1;
      if (calls === 1) throw new Error("max clients reached in session mode");
    });

    await expect(mod.enqueue("generate-export", { jobId: "j1" })).rejects.toThrow(/max clients/);
    // pg-boss stop() is a no-op after a failed start, so the pool must be
    // closed directly — otherwise every retry stacks another leaked pool.
    expect(dbClose).toHaveBeenCalledTimes(1);

    await mod.enqueue("generate-export", { jobId: "j2" });
    expect(ctor).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledWith("generate-export", { jobId: "j2" }, expect.objectContaining({ retryLimit: 3, deadLetter: "failed-jobs" }));
    await mod.stopWebBoss();
  });

  it("refuses to build a new pool once shutdown has begun", async () => {
    const { mod, ctor, stop } = await mockPgBoss(async () => undefined);
    await mod.enqueue("generate-export", { jobId: "j1" });
    await mod.stopWebBoss();
    expect(stop).toHaveBeenCalledWith(expect.objectContaining({ graceful: true }));

    // A late readiness probe / enqueue must not open sockets moments before exit.
    await expect(mod.checkQueueConnection()).rejects.toThrow(/shutting down/);
    await expect(mod.enqueue("generate-export", { jobId: "j2" })).rejects.toThrow(/shutting down/);
    expect(ctor).toHaveBeenCalledTimes(1);
  });
});

describe("enqueueMany (mocked pg-boss)", () => {
  /** Register a pg-boss mock for this test only; afterEach resets modules + unmocks. */
  async function mockPgBoss() {
    const createQueue = vi.fn(async () => undefined);
    const insert = vi.fn<(jobs: Array<Record<string, unknown>>) => Promise<undefined>>(async () => undefined);
    vi.doMock("pg-boss", () => ({
      default: class PgBossMock {
        on = vi.fn();
        start = vi.fn(async () => undefined);
        stop = vi.fn(async () => undefined);
        createQueue = createQueue;
        insert = insert;
        getDb = () => ({ opened: true, close: async () => undefined, executeSql: async () => ({ rows: [] }) });
      },
    }));
    vi.stubEnv("DATABASE_URL", "postgres://test:test@127.0.0.1:1/test");
    const mod = await import("../job-queue.js");
    return { mod, createQueue, insert };
  }

  afterEach(() => {
    vi.doUnmock("pg-boss");
  });

  it("enqueues every item in a single insert() call carrying the queue's retry/expiry/dead-letter policy", async () => {
    const { mod, createQueue, insert } = await mockPgBoss();

    await mod.enqueueMany("generate-image-variants", [
      { key: "a.jpg" },
      { key: "b.jpg" },
      { key: "c.jpg" },
    ]);

    // Queue creation mirrors enqueue(): dead-letter sink + the queue itself,
    // stamped with the same queueRowPolicy() the per-item path uses.
    expect(createQueue).toHaveBeenCalledWith("failed-jobs");
    expect(createQueue).toHaveBeenCalledWith(
      "generate-image-variants",
      expect.objectContaining({ policy: "standard", retryLimit: 3, deadLetter: "failed-jobs" }),
    );

    // A single round-trip for all 3 items, each row spelling out the same
    // policy queuePolicy() would apply per-item via send().
    expect(insert).toHaveBeenCalledTimes(1);
    const jobs = insert.mock.calls[0]![0];
    expect(jobs).toHaveLength(3);
    for (const [i, key] of ["a.jpg", "b.jpg", "c.jpg"].entries()) {
      expect(jobs[i]).toMatchObject({
        name: "generate-image-variants",
        data: { key },
        retryLimit: 3,
        retryDelay: 60,
        retryBackoff: true,
        expireInSeconds: 3600,
        deadLetter: "failed-jobs",
      });
    }
  });

  it("does not open a pool or call insert() for an empty batch", async () => {
    const { mod, createQueue, insert } = await mockPgBoss();
    await mod.enqueueMany("generate-image-variants", []);
    expect(createQueue).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
  });

  it("refuses a short-policy queue, which insert() cannot dedup the way send() does", async () => {
    const { mod, insert } = await mockPgBoss();
    await expect(mod.enqueueMany("push-to-github", [{ x: 1 }])).rejects.toThrow(/standard-policy/);
    expect(insert).not.toHaveBeenCalled();
  });
});
