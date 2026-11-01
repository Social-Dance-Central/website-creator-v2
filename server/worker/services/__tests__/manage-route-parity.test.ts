// @vitest-environment node
/**
 * The exported entry-server.tsx decides whether to prerender "/manage" from the
 * exported pageData (it runs inside the published site and cannot call
 * resolveAppPlugins). This pins it to the generator's own gate,
 * `resolveAppPlugins(page, ctx).wristbands.ready`, which decides whether App.tsx
 * has the /manage route and Manage.tsx ships: they must agree on every combination.
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../config/env.js", () => ({
  env: { R2_ENDPOINT: "", R2_ACCESS_KEY: "", R2_SECRET_KEY: "", NODE_ENV: "production" } as Record<string, string | undefined>,
}));

import { generateWebapp } from "../webapp-generator.js";
import { ENTRY_SERVER_TSX } from "../../templates/scaffold.js";

/** The getRoutes "/manage" condition, evaluated as the exported site would. */
function entryServerPushesManage(pageData: Record<string, unknown>): boolean {
  const match = /if \((app\.app_mode[^\n]*)\) routes\.push\("\/manage"\);/.exec(ENTRY_SERVER_TSX);
  expect(match, "entry-server getRoutes /manage condition").not.toBeNull();
  // The condition is plain JS over `app` (the exported pageData); evaluate it as such.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluating a fixed template expression in a test
  const condition = new Function("app", `return Boolean(${match?.[1] ?? "false"});`) as (app: unknown) => boolean;
  return condition(pageData);
}

describe("entry-server /manage prerender ↔ the wristbands plugin gate", () => {
  it("agrees with App.tsx's /manage route on every app × wristbands × backend combination", async () => {
    const root = mkdtempSync(join(tmpdir(), "manage-parity-"));
    try {
      const backends: Record<string, Record<string, unknown>> = {
        valid: { app_backend_url: "https://abcdefghijklmnopqrst.supabase.co", app_backend_anon_key: "sb_publishable_abc" },
        invalid: { app_backend_url: "https://example.com", app_backend_anon_key: "sb_secret_leak" },
        none: {},
      };
      for (const app_mode of [true, false]) {
        for (const app_wristbands of [true, false, undefined]) {
          for (const [backendLabel, backend] of Object.entries(backends)) {
            const project = mkdtempSync(join(root, "x-"));
            const output = await generateWebapp(
              {
                pageData: { id: "site", slug: "site", title: "Fest", default_language: "en", sections: [], app_mode, app_wristbands, ...backend },
                supabaseUrl: "https://example.supabase.co",
                supabaseAnonKey: "fixture",
              },
              project,
            );
            const file = (path: string) => output.files.find((f) => f.path === path)?.content;
            const appHasManage = (file("src/App.tsx") ?? "").includes('path="/manage"');
            const dataTs = file("src/data/pageData.ts") ?? "";
            const exported = JSON.parse(dataTs.slice(dataTs.indexOf("= ") + 2, dataTs.lastIndexOf(" as Page;"))) as Record<string, unknown>;
            const label = `app=${String(app_mode)} wristbands=${String(app_wristbands)} backend=${backendLabel}`;
            expect(entryServerPushesManage(exported), label).toBe(appHasManage);
            expect(file("src/pages/Manage.tsx") !== undefined, label).toBe(appHasManage);
            expect(appHasManage, label).toBe(app_mode && app_wristbands === true && backendLabel === "valid");
          }
        }
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 120_000);
});
