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
      thresholds: {
        lines: 70,
        functions: 70,
        statements: 70,
      },
    },
    css: true,
    passWithNoTests: true,
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
