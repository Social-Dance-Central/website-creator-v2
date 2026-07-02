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
      // regression. Set ~3pts under the measured ~26.7% so routine refactors
      // have headroom; raise it as coverage grows. Lines only (not per-file):
      // src/** still includes many untested client files, so a per-file floor
      // would fail immediately.
      thresholds: { lines: 24 },
    },
    exclude: ["oldeditor/**", "node_modules/**"],
    css: true,
    passWithNoTests: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
      "@shared": path.resolve(import.meta.dirname, "./server/shared"),
    },
  },
});
