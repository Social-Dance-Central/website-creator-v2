// @vitest-environment node
/**
 * The exported entry-server.tsx decides whether to prerender "/podium" from the
 * exported pageData (it runs inside the published site and cannot call
 * resolveAppPlugins). This pins it to the generator's own gate,
 * `resolveAppPlugins(page, ctx).teams.ready` — Teams & scores on, no backend needed —
 * which also decides whether App.tsx has the /podium route and Podium.tsx ships: they
 * must agree on every combination.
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

/** The getRoutes "/podium" condition, evaluated as the exported site would. */
function entryServerPushesPodium(pageData: Record<string, unknown>): boolean {
  const match = /if \((app\.app_mode[^\n]*)\) routes\.push\("\/podium"\);/.exec(ENTRY_SERVER_TSX);
  expect(match, "entry-server getRoutes /podium condition").not.toBeNull();
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluating a fixed template expression in a test
  const condition = new Function("app", `return Boolean(${match?.[1] ?? "false"});`) as (app: unknown) => boolean;
  return condition(pageData);
}

describe("entry-server /podium prerender ↔ the Teams & scores plugin gate", () => {
  it("agrees with App.tsx's /podium route on every app × teams × backend combination", async () => {
    const root = mkdtempSync(join(tmpdir(), "podium-parity-"));
    try {
      const backends: Record<string, Record<string, unknown>> = {
        valid: { app_backend_url: "https://abcdefghijklmnopqrst.supabase.co", app_backend_anon_key: "sb_publishable_abc" },
        none: {},
      };
      for (const app_mode of [true, false]) {
        for (const app_teams of [true, false, undefined]) {
          for (const [backendLabel, backend] of Object.entries(backends)) {
            const project = mkdtempSync(join(root, "x-"));
            const output = await generateWebapp(
              {
                pageData: { id: "site", slug: "site", title: "Fest", default_language: "en", sections: [], app_mode, app_teams, ...backend },
                supabaseUrl: "https://example.supabase.co",
                supabaseAnonKey: "fixture",
              },
              project,
            );
            const file = (path: string) => output.files.find((f) => f.path === path)?.content;
            const appHasPodium = (file("src/App.tsx") ?? "").includes('path="/podium"');
            const dataTs = file("src/data/pageData.ts") ?? "";
            const exported = JSON.parse(dataTs.slice(dataTs.indexOf("= ") + 2, dataTs.lastIndexOf(" as Page;"))) as Record<string, unknown>;
            const label = `app=${String(app_mode)} teams=${String(app_teams)} backend=${backendLabel}`;
            expect(entryServerPushesPodium(exported), label).toBe(appHasPodium);
            expect(file("src/pages/Podium.tsx") !== undefined, label).toBe(appHasPodium);
            // Teams & scores needs no backend, so the podium ships whenever app mode + teams are on.
            expect(appHasPodium, label).toBe(app_mode && app_teams === true);
          }
        }
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }, 120_000);
});
