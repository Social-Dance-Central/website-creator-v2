// @vitest-environment node
//
// W-R6: `join(distDir, route)` used `route` (derived from `child_pages[].slug` /
// blog slugs — untrusted content) unguarded. A slug like `../evil` produces a
// route of `/../evil`, which `join()` happily resolves to a path OUTSIDE the
// build's `dist/` directory (e.g. `<project>/evil`), letting a page slug write
// (or overwrite) an arbitrary file inside the generated project at export
// build time. This test proves the traversal guard added to prerender.mjs
// rejects such a route instead of writing outside `dist/`, and still fails
// the build loudly (matching the existing "render failed" contract) rather
// than silently dropping the page.
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, expect, it } from "vitest";

const runFile = promisify(execFile);

const MINIMAL_TEMPLATE = `<!doctype html>
<html lang="en">
<head>
<!--ROUTE_HEAD:START-->
<!--ROUTE_HEAD:END-->
</head>
<body>
<div id="root"></div>
</body>
</html>
`;

const FAKE_ENTRY_SERVER = `export function getRoutes() {
  return ["/", "/../evil"];
}
export async function render(route) {
  return { html: "<p>" + route + "</p>", head: "<title>" + route + "</title>", lang: "en" };
}
`;

describe("prerender.mjs route traversal guard", () => {
  it("rejects a slug-derived route that escapes dist/, without writing outside it", async () => {
    const project = mkdtempSync(join(tmpdir(), "prerender-traversal-"));
    try {
      writeFileSync(join(project, "package.json"), JSON.stringify({ type: "module" }));
      writeFileSync(
        join(project, "prerender.mjs"),
        readFileSync(new URL("../prerender.mjs", import.meta.url), "utf8"),
      );
      mkdirSync(join(project, "dist"), { recursive: true });
      writeFileSync(join(project, "dist", "index.html"), MINIMAL_TEMPLATE);
      mkdirSync(join(project, "dist-ssr"), { recursive: true });
      writeFileSync(join(project, "dist-ssr", "entry-server.js"), FAKE_ENTRY_SERVER);
      // prerender.mjs imports "jsdom" at module scope.
      symlinkSync(join(process.cwd(), "node_modules"), join(project, "node_modules"), "dir");

      const result = await runFile(process.execPath, ["prerender.mjs"], {
        cwd: project,
        maxBuffer: 8 * 1024 * 1024,
      }).then(
        () => undefined,
        (err: unknown) => err as { code?: number; stderr?: string; stdout?: string },
      );

      // The malicious route must not slip through as a successful build.
      expect(result, "prerender must exit non-zero for a route escaping dist/").toBeDefined();
      expect(result?.code).toBe(1);
      expect(result?.stderr).toContain("Refusing to write outside dist dir");
      expect(result?.stderr).toContain("/../evil");
      expect(result?.stderr).toContain("[prerender] BUILD FAILED");

      // Nothing was written outside dist/ (the traversal target) or as a
      // sibling `evil` directory inside dist/ itself.
      expect(existsSync(join(project, "evil"))).toBe(false);
      expect(existsSync(join(project, "dist", "evil"))).toBe(false);

      // The well-behaved "/" route still prerendered normally.
      expect(readFileSync(join(project, "dist", "index.html"), "utf8")).toContain("<p>/</p>");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  }, 30_000);
});
