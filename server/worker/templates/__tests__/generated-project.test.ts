// @vitest-environment node
import { execFile } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import { generateWebapp } from "../../services/webapp-generator.js";
import { writeGeneratedFilesToLocalDir } from "../../services/local-fs-sink.js";
import { PRERENDER_MJS } from "../scaffold.js";

const runFile = promisify(execFile);

describe("generated project compilation", () => {
  it("builds client and SSR bundles and runs the shipped prerender program", async () => {
    const project = mkdtempSync(join(tmpdir(), "generated-project-"));
    const marker = "Generated project content";
    try {
      const output = await generateWebapp({
        pageData: {
          id: "compile-site", slug: "compile-site", title: "Export compilation fixture",
          default_language: "en", canonical_url: "https://export.example",
          sections: [{
            id: "about", type: "about", show: true, layout: "full", label: "About",
            navigation_mode: "page", page_slug: "about",
            content: { title: "About export", text: `<p>${marker}</p>` },
          }],
        },
        blogData: [{
          id: "post", slug: "sample", title: "A published post", content: "Blog fixture content",
          excerpt: "Blog fixture excerpt", date: "2026-01-01", published: true,
        }],
        supabaseUrl: "https://example.supabase.co", supabaseAnonKey: "fixture",
      }, project);
      expect(output.success).toBe(true);
      expect(output.errors ?? []).toEqual([]);
      writeGeneratedFilesToLocalDir(project, output.files, output.mediaFiles);
      // Reuse installed packages: this test never installs dependencies or needs
      // external services. Builds resolve only the generated site's source tree.
      symlinkSync(join(process.cwd(), "node_modules"), join(project, "node_modules"), "dir");
      expect(readFileSync(join(project, "prerender.mjs"), "utf8")).toBe(PRERENDER_MJS);
      expect(PRERENDER_MJS).toBe(readFileSync(new URL("../prerender.mjs", import.meta.url), "utf8"));

      const vite = join(process.cwd(), "node_modules/vite/bin/vite.js");
      const options = { cwd: project, maxBuffer: 8 * 1024 * 1024 };
      await runFile(process.execPath, ["--check", "server.js"], options);
      await runFile(process.execPath, [vite, "build"], options);
      await runFile(process.execPath, [vite, "build", "--ssr", "src/entry-server.tsx", "--outDir", "dist-ssr"], options);
      const rendered = await runFile(process.execPath, ["prerender.mjs"], options);
      expect(rendered.stderr).not.toContain("[prerender] Failed");
      expect(rendered.stdout).toContain("4 route(s), 4 prerendered");

      const home = new JSDOM(readFileSync(join(project, "dist/index.html"), "utf8")).window.document;
      const about = new JSDOM(readFileSync(join(project, "dist/about/index.html"), "utf8")).window.document;
      const post = new JSDOM(readFileSync(join(project, "dist/blog/sample/index.html"), "utf8")).window.document;
      const missing = new JSDOM(readFileSync(join(project, "dist/404.html"), "utf8")).window.document;
      expect(home.querySelector("#root")?.textContent).toContain("Export compilation fixture");
      expect(about.querySelector("#root")?.textContent).toContain(marker);
      expect(post.querySelector("#root")?.textContent).toContain("A published post");
      expect(missing.querySelector("main h1")?.textContent).toBe("404");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  }, 120_000);
});
