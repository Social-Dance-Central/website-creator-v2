import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: [path.resolve(import.meta.dirname, "./src/test/setup.ts")],
    environmentOptions: {
      jsdom: {
        // Set a valid URL so jsdom doesn't use an opaque origin (which disables localStorage)
        url: "http://localhost:3000",
      },
    },
    coverage: {
      provider: "v8",
      include: ["src/**", "server/**"],
      exclude: ["oldeditor/**"],
      // Global lines floor — fails `test:coverage` (and therefore CI) on
      // regression. Set ~3pts under the measured ~88.9% so routine refactors
      // have headroom; raise it as coverage grows. Lines only (not per-file):
      // src/** still includes some untested client files, so a per-file floor
      // would fail immediately.
      thresholds: { lines: 85 },
    },
    // server-dist holds tsc-compiled copies of the server tests (tsc -b emits
    // them during typecheck/build); exclude it or every server test runs twice.
    exclude: ["oldeditor/**", "**/node_modules/**", "server-dist/**", ".context/**", "local-exports/**"],
    // Worker forks accumulate heap across jsdom-heavy test files; with ~2,300
    // tests a fork can exceed node's ~4GB default old-space cap and die with
    // "Worker exited unexpectedly", failing the run even when every test
    // passes. Raise the ceiling — memory-based worker recycling (vmMemoryLimit)
    // only applies to the experimental vm pools, not the default forks pool.
    execArgv: ["--max-old-space-size=5120"],
    css: true,
    // A run that matched zero test files is a mistake, not a pass: a typo'd
    // path, a renamed file or a bad filter would otherwise exit 0 and read as
    // green. The one legitimate empty run is a CI shard that gets no files, so
    // the sharded job in .github/workflows/ci.yml opts back in with an explicit
    // `--passWithNoTests` flag.
    passWithNoTests: false,
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
      "@shared": path.resolve(import.meta.dirname, "./server/shared"),
    },
  },
});
