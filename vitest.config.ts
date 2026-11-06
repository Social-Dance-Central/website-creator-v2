import { coverageConfigDefaults, defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    environment: "jsdom",
    globals: true,
    // The full suite (about 7,000 tests across many forks) oversubscribes CPU on this
    // hardware, so a normally-instant test (a jsdom render, a supertest round-trip,
    // a spawned-subprocess check) can get starved and either exceed the 5s default
    // timeout OR assert before its own async work settles — a DIFFERENT trivial
    // test each run (HeroBlockSection, media-transcode, RichTextEditor R-4,
    // start-all Sentry preload, …), every one green in isolation. Two systemic
    // guards for that load noise, so it doesn't read as a real failure:
    //   • raise the timeouts so a starved-but-completing test isn't killed;
    //   • retry: a starvation blip clears on re-run, while a genuine failure still
    //     fails every attempt. Only failing tests re-run, so green runs pay nothing.
    // NOT a substitute for fixing a real flaky product/test bug — those reproduce
    // in isolation and must be fixed at the source. To keep retries from hiding
    // them, src/test/setup.ts logs a `[flaky] … passed after N retries` line (and a
    // GitHub job-summary bullet in CI) for every test that only passed on a retry.
    testTimeout: 15000,
    hookTimeout: 15000,
    retry: 2,
    setupFiles: [path.resolve(import.meta.dirname, "./src/test/setup.ts")],
    environmentOptions: {
      jsdom: {
        // Set a valid URL so jsdom doesn't use an opaque origin (which disables localStorage)
        url: "http://localhost:3000",
      },
    },
    coverage: {
      provider: "v8",
      // Code only: `src/**` / `server/**` also matched JSON (server/worker/export-package/package*.json
      // read as 0%). `scripts/**` is deliberately NOT measured (one-off and build tooling, tested by
      // behaviour in scripts/__tests__); adding it would move the global floors below.
      include: ["src/**/*.{ts,tsx,mjs,js}", "server/**/*.{ts,tsx,mjs,js}"],
      // Template assets that run OUTSIDE the vitest process, so v8 can never attribute
      // their hits and they would read as 0% while being well tested:
      //   • server/worker/templates/server/*.mjs are fragments concatenated (as text) into the
      //     exported site's single server.js; their tests evaluate that assembled string with
      //     `new Function`, or import a temp-dir copy of it (express-server.runtime.test.ts,
      //     app-backend-health.test.ts, wristband-profile.test.ts, server-template.test.ts).
      //   • server/worker/templates/prerender.mjs is a build-time program executed in a child
      //     process inside a generated project (generated-project.test.ts, prerender-traversal.test.ts).
      // They are covered by that runtime harness; counting them only deflated the denominator.
      exclude: [
        ...coverageConfigDefaults.exclude,
        "server/worker/templates/server/**",
        "server/worker/templates/prerender.mjs",
      ],
      // Global floors — fail `test:coverage` (and therefore CI) on regression.
      // Measured 91.26% lines / 82.46% branches on 2026-11-02 after the Wave 6
      // coverage PR (#652; the server.js template modules are excluded above
      // because the runtime harness exercises them from a temp copy v8 can't
      // attribute). Floors sit ~2pts under the measurement: never lower them,
      // raise them as coverage grows. Global only (not per-file): src/** still
      // includes some untested client files, so a per-file floor would fail.
      thresholds: { lines: 89, branches: 80 },
    },
    // server-dist holds tsc-compiled copies of the server tests (tsc -b emits
    // them during typecheck/build); exclude it or every server test runs twice.
    exclude: ["**/node_modules/**", "server-dist/**", ".context/**", "local-exports/**", ".size-export/**"],
    // Worker forks accumulate heap across jsdom-heavy test files; with ~2,300
    // tests a fork can exceed node's ~4GB default old-space cap and die with
    // "Worker exited unexpectedly", failing the run even when every test
    // passes. Raise the ceiling — memory-based worker recycling (vmMemoryLimit)
    // only applies to the experimental vm pools, not the default forks pool.
    execArgv: ["--max-old-space-size=5120", "--disable-warning=ExperimentalWarning"],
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
