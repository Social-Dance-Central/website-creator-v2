// @vitest-environment node
import { createServer, type Socket } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";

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
