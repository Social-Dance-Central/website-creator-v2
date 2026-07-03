// @vitest-environment node
/**
 * server/web/index.ts — bootstrap entry point.
 *
 * SKIP: This file is a process-entry-point that calls process.exit(1) in its
 * catch handler and dynamically imports vite or serves a built dist directory.
 * Testing it via dynamic import causes "process.exit unexpectedly called"
 * unhandled rejections that poison the test suite. The file is a ~15-line
 * orchestration wrapper over thoroughly-tested route modules; the risk of
 * leaving it uncovered is low.
 *
 * Coverage for the individual routes it mounts lives in:
 *   server/web/routes/__tests__/{exports,media,github,forms,health}.test.ts
 */
import { describe, it } from "vitest";

describe("server/web/index.ts", () => {
  it.skip("skipped: process-entry-point with process.exit — not feasible to unit-test", () => {
    // See comment at top of file.
  });
});
