// @vitest-environment node
/**
 * Export route-table parity gate (drift detector #2).
 *
 * The exported site's route table is a hand-written template string (`generateAppTsx`
 * in scaffold.ts), separate from the live editor app's routes (src/App.tsx). If a new
 * PUBLIC route is added to the editor but not mirrored into the export, published sites
 * silently lose that route. This test parses both route tables and fails when they drift.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { generateAppTsx } from "../scaffold.js";

function routePaths(src: string): Set<string> {
  const out = new Set<string>();
  const re = /<Route\s+path="([^"]+)"/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) !== null) {
    if (m[1]) out.add(m[1]);
  }
  return out;
}

/**
 * Routes that exist in the editor app but are intentionally NOT in exported sites
 * (auth/editor/preview-only). Adding a NEW route to src/App.tsx that renders published
 * content requires either adding it to the export (generateAppTsx) or listing it here
 * as a conscious exclusion — otherwise the parity test below fails.
 */
const EDITOR_ONLY_ROUTES = new Set<string>([
  "/sign-in",
  "/auth/callback",
  "/oauth/consent", // where an editor account approves the Claude connector; published sites have no editor accounts
  "/edit",
  "/edit/:pageId",
  "/dev/editor",
  "/dev/manage", // dev-only harness for the published app's /manage screen (exports get it via MANAGE_PAGE)
  "/dev/app", // dev-only harness for the published app home (Notifications inbox, banners, reminders)
  "/dev/podium", // dev-only harness for the published app's /podium page (exports get it via PODIUM_PAGE)
  "/p/:slug", // in-app preview; exports serve the prerendered files directly
]);

describe("exported route table stays in sync with the editor app", () => {
  const appSrc = readFileSync(join(process.cwd(), "src/App.tsx"), "utf8");
  const editorRoutes = routePaths(appSrc);
  const exportRoutes = routePaths(generateAppTsx({}, /* hasBlog */ true));

  it("parses non-empty route sets from both sources (guards the regex itself)", () => {
    expect(editorRoutes.size).toBeGreaterThan(0);
    expect(exportRoutes.size).toBeGreaterThan(0);
  });

  it("every exported route exists in the editor app (no stale export-only routes)", () => {
    const stale = [...exportRoutes].filter((r) => !editorRoutes.has(r));
    expect(stale, `export declares routes absent from src/App.tsx: ${stale.join(", ")}`).toEqual(
      [],
    );
  });

  it("every editor public route is present in the export (no undetected drift)", () => {
    const missing = [...editorRoutes].filter(
      (r) => !EDITOR_ONLY_ROUTES.has(r) && !exportRoutes.has(r),
    );
    expect(
      missing,
      `these src/App.tsx routes render published content but are missing from the exported ` +
        `App — add them to generateAppTsx, or to EDITOR_ONLY_ROUTES if intentionally excluded: ${missing.join(", ")}`,
    ).toEqual([]);
  });

  it("always exports the core content routes", () => {
    for (const r of ["/", "/:slug", "/blog", "/blog/:slug", "*"]) {
      expect(exportRoutes.has(r), `core content route ${r} missing from exported App`).toBe(true);
    }
  });
});
