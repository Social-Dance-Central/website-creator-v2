// @vitest-environment node
/**
 * Tests for server/shared/logger.ts — the AsyncLocalStorage correlation that
 * makes `getLogger()` return a request/job-scoped child carrying its bindings.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { getLogger, runWithLogger, setRootLogger } from "../logger.js";

describe("logger startup", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    ["development", "debug"],
    ["production", "info"],
  ])("uses the %s default when LOG_LEVEL is blank", async (mode, level) => {
    vi.stubEnv("NODE_ENV", mode);
    vi.stubEnv("LOG_LEVEL", "");
    vi.stubEnv("VITEST", ""); // not under the test runner
    vi.resetModules();
    const mod = await import("../logger.js");
    expect(mod.getLogger().level).toBe(level);
    expect(mod.setRootLogger("test").level).toBe(level);
  });

  it("is silent under vitest (so the test log shows [flaky] lines and failures), unless LOG_LEVEL says otherwise", async () => {
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("LOG_LEVEL", "");
    vi.resetModules();
    const mod = await import("../logger.js");
    expect(mod.getLogger().level).toBe("silent");
    expect(mod.setRootLogger("test").level).toBe("silent");
    // A test that gives the logger its own destination wants the lines.
    expect(mod.setRootLogger("test", { write: () => undefined }).level).toBe("debug");
    vi.stubEnv("LOG_LEVEL", "warn");
    expect(mod.setRootLogger("test").level).toBe("warn");
  });
});

describe("shared logger", () => {
  it("getLogger() returns the process root outside any scope", () => {
    const log = getLogger();
    expect(typeof log.info).toBe("function");
  });

  it("runWithLogger binds fields onto the scoped child logger", () => {
    runWithLogger({ requestId: "req-1" }, () => {
      const child = getLogger();
      // pino exposes the accumulated child bindings on `.bindings()`.
      expect(child.bindings()).toMatchObject({ requestId: "req-1" });
    });
  });

  it("propagates the scoped logger across await boundaries", async () => {
    await runWithLogger({ jobId: "job-9" }, async () => {
      await Promise.resolve();
      expect(getLogger().bindings()).toMatchObject({ jobId: "job-9" });
    });
  });

  it("nested scopes merge bindings and restore the outer scope on exit", () => {
    runWithLogger({ requestId: "outer" }, () => {
      runWithLogger({ sub: "inner" }, () => {
        expect(getLogger().bindings()).toMatchObject({ requestId: "outer", sub: "inner" });
      });
      // Inner scope has unwound; only the outer binding remains.
      expect(getLogger().bindings()).toMatchObject({ requestId: "outer" });
      expect(getLogger().bindings().sub).toBeUndefined();
    });
  });

  it("does not leak scoped bindings back to the root logger", () => {
    runWithLogger({ requestId: "scoped" }, () => {
      /* inside scope */
    });
    expect(getLogger().bindings().requestId).toBeUndefined();
  });

  it("setRootLogger tags the root logger with the service name", () => {
    const log = setRootLogger("test-service");
    expect(log.bindings()).toMatchObject({ service: "test-service" });
  });
});
