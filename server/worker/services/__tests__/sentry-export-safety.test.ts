// @vitest-environment node
/**
 * @file sentry-export-safety.test.ts
 * @description Regression guard: Sentry must NEVER reach an exported customer site.
 *
 * Sentry is an editor/server-only concern. The editor SPA (`@sentry/react`, via
 * `src/sentry.client.ts` + `src/main.tsx`) and the two Node services
 * (`@sentry/node`, via the per-service instrument.ts modules + server/shared/sentry.ts)
 * initialize it (via the server instrument.ts modules + server/shared/sentry.ts),
 * but a generated customer site has none of that runtime and must ship no Sentry
 * code or dependency. `@sentry/{node,react}` are simply never listed in the export
 * scaffold's committed manifest (server/worker/export-package/package.json — see
 * generatePackageJson() in scaffold.ts); this test proves the *collected source*
 * is clean too, mirroring chrome-export-safety.test.ts.
 *
 * It runs the REAL generator and asserts no exported file imports `@sentry/*`
 * and that the Sentry init modules were not collected.
 *
 * See: src/sentry.client.ts, server/shared/sentry.ts,
 *      server/worker/export-package/package.json (committed export manifest).
 */
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generateWebapp } from "../webapp-generator.js";
import type { InMemoryFile } from "../../../shared/types.js";

// webapp-generator reads the VALIDATED worker env (config/env.ts throws at import
// time when DATABASE_URL & friends are absent). Stub it so this suite needs no
// database; R2 unset means media is embedded on disk, which is what we want here.
vi.mock("../../config/env.js", () => ({
  env: { R2_ENDPOINT: "", R2_ACCESS_KEY: "", R2_SECRET_KEY: "" } as Record<string, string | undefined>,
}));


describe("sentry export-safety guard", () => {
  let files: InMemoryFile[];
  let tmpDir: string;

  beforeAll(async () => {
    tmpDir = mkdtempSync(join(tmpdir(), "sentry-export-guard-"));
    const output = await generateWebapp(
      {
        pageData: { sections: [] },
        blogData: [
          { id: 1, slug: "sample", title: "Sample", excerpt: "x", content: "x", date: "2026-01-01" },
        ],
        supabaseUrl: "https://example.supabase.co",
        supabaseAnonKey: "test-anon-key",
        siteConfig: {},
      },
      tmpDir,
    );
    expect(output.success).toBe(true);
    files = output.files;
  });

  afterAll(() => {
    if (tmpDir) rmSync(tmpDir, { recursive: true, force: true });
  });

  it("collects a non-trivial set of files (sanity)", () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it("never imports @sentry/* in any exported file", () => {
    const offenders = files
      .filter((f) => f.encoding === "utf8")
      .filter((f) => /["']@sentry\//.test(f.content))
      .map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it("never collects the editor/server Sentry init modules", () => {
    const paths = new Set(files.map((f) => f.path));
    expect(paths.has("src/sentry.client.ts")).toBe(false);
    // Guard against any future accidental collection of the server init helpers.
    const strays = [...paths].filter((p) => /sentry|instrument/.test(p));
    expect(strays).toEqual([]);
  });

  it("keeps @sentry out of the exported package.json dependencies", () => {
    const pkg = files.find((f) => f.path === "package.json");
    expect(pkg).toBeDefined();
    expect(pkg?.content).not.toContain("@sentry/");
  });
});
