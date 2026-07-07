// @vitest-environment node
/**
 * server/start-all.mjs — process bootstrap entry point.
 *
 * SKIP: This file spawns child processes (web server + worker) via node:child_process
 * and calls process.exit(1) in error handlers. Testing it via dynamic import would
 * actually spawn real subprocesses and open real ports, making it unsuitable for
 * unit testing. The file is a thin ~30-line orchestration wrapper; the individual
 * servers it launches are covered by their own test suites:
 *   server/web/__tests__/index.test.ts
 *   server/worker/__tests__/index.test.ts
 */
import { describe, it } from "vitest";

describe("server/start-all.mjs", () => {
  it.skip("skipped: process-bootstrap that spawns child processes — not feasible to unit-test", () => {
    // See comment at top of file.
  });
});
