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
    const insert = vi.fn<(jobs: unknown[]) => Promise<undefined>>(async () => undefined);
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

  it("enqueueMany batches N jobs into ONE insert() call, creating the queue once", async () => {
    const { mod, createQueue, insert, send } = await mockPgBoss(async () => undefined);
    const items = [
      { key: "a", pageId: "p", userId: "u" },
      { key: "b", pageId: "p", userId: "u" },
      { key: "c", pageId: "p", userId: "u" },
    ];
    await mod.enqueueMany("generate-image-variants", items);

    // Never falls back to per-job send().
    expect(send).not.toHaveBeenCalled();
    // A single multi-row insert carrying every job (exact 3-element array), each
    // stamped with the queue's send-side policy (retry + dead-letter); retention/
    // policy come from the queue row.
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert).toHaveBeenCalledWith([
      expect.objectContaining({
        name: "generate-image-variants",
        data: { key: "a", pageId: "p", userId: "u" },
        retryLimit: 3,
        deadLetter: "failed-jobs",
      }),
      expect.objectContaining({ name: "generate-image-variants", data: { key: "b", pageId: "p", userId: "u" } }),
      expect.objectContaining({ name: "generate-image-variants", data: { key: "c", pageId: "p", userId: "u" } }),
    ]);
    // Dead-letter sink + the work queue are ensured exactly once for the batch.
    expect(createQueue).toHaveBeenCalledWith("failed-jobs");
    expect(createQueue).toHaveBeenCalledWith("generate-image-variants", expect.objectContaining({ name: "generate-image-variants" }));
    await mod.stopWebBoss();
  });

  it("enqueueMany is a no-op on an empty batch (no pool, no insert)", async () => {
    const { mod, ctor, insert } = await mockPgBoss(async () => undefined);
    await mod.enqueueMany("generate-image-variants", []);
    expect(ctor).not.toHaveBeenCalled();
    expect(insert).not.toHaveBeenCalled();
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
