// @vitest-environment node
import { execFile } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import { generateWebapp } from "../../services/webapp-generator.js";
import { writeGeneratedFilesToLocalDir } from "../../services/local-fs-sink.js";
import { PRERENDER_MJS } from "../scaffold.js";
import { appModePageData } from "../../services/__tests__/app-mode-export-fixture.js";

// webapp-generator reads the VALIDATED worker env (config/env.ts throws at import
// time when DATABASE_URL & friends are absent). Stub it so this suite needs no
// database; R2 unset means media is embedded on disk, which is what we want here.
vi.mock("../../config/env.js", () => ({
  env: { R2_ENDPOINT: "", R2_ACCESS_KEY: "", R2_SECRET_KEY: "" } as Record<string, string | undefined>,
}));


const runFile = promisify(execFile);

describe("generated project compilation", () => {
  it.each([false, true])("builds client/SSR and prerenders Blog (editable landing: %s)", async (editableBlog) => {
    const project = mkdtempSync(join(tmpdir(), "generated-project-"));
    const marker = "Generated project content";
    try {
      const output = await generateWebapp({
        pageData: {
          id: "compile-site", slug: "compile-site", title: "Export compilation fixture",
          default_language: "en", canonical_url: "https://export.example",
          sections: [...(editableBlog ? [{
            id: "blog", type: "metadata", show: true, layout: "full-width", label: "Health journal",
            navigation_mode: "page", page_slug: "blog", content: {
              advanced_seo: true, seo_title: "Clínica Ando Blog", seo_description: "Advice from our team",
              canonical_url: "https://export.example/blog", noindex: true,
            },
          }, {
            id: "intro", type: "about", show: true, layout: "full", label: "Journal introduction",
            navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "blog",
            content: { title: "Our health journal", text: "Editable blog introduction" },
          }, {
            id: "listing", type: "blog", show: true, layout: "full-width", label: "Articles",
            navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "blog",
            content: { title: "Latest advice", blogLayout: "list", postCount: 2, showViewAll: false },
          }] : []), {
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

      // C5: a route that fails to render used to write the CSR shell and exit 0,
      // so a build shipped pages with an empty #root and no per-route SEO head.
      // Break entry-server's render and prove the build now fails loudly.
      const ssrEntry = join(project, "dist-ssr/entry-server.js");
      const originalSsr = readFileSync(ssrEntry, "utf8");
      try {
        // Deterministic break: same route table, a render() that always throws.
        writeFileSync(
          ssrEntry,
          [
            "export function getRoutes() { return ['/', '/about']; }",
            "export function render() { throw new Error('boom'); }",
          ].join("\n"),
        );
        const failed = await runFile(process.execPath, ["prerender.mjs"], options).then(
          () => undefined,
          (err: unknown) => err as { code?: number; stderr?: string; stdout?: string },
        );
        expect(failed, "prerender must exit non-zero when a route fails").toBeDefined();
        expect(failed?.code).toBe(1);
        expect(failed?.stderr).toContain("[prerender] BUILD FAILED");
        expect(failed?.stderr).toContain("/about");
      } finally {
        writeFileSync(ssrEntry, originalSsr);
      }
      // Re-run the good prerender so the assertions below read real output.
      await runFile(process.execPath, ["prerender.mjs"], options);

      const home = new JSDOM(readFileSync(join(project, "dist/index.html"), "utf8")).window.document;
      const about = new JSDOM(readFileSync(join(project, "dist/about/index.html"), "utf8")).window.document;
      const post = new JSDOM(readFileSync(join(project, "dist/blog/sample/index.html"), "utf8")).window.document;
      const blog = new JSDOM(readFileSync(join(project, "dist/blog/index.html"), "utf8")).window.document;
      const sitemap = readFileSync(join(project, "public/sitemap.xml"), "utf8");
      expect(blog.querySelector('a[href="/blog/sample"]')).not.toBeNull();
      if (editableBlog) {
        expect(blog.title).toBe("Clínica Ando Blog");
        expect(blog.querySelector('meta[name="description"]')?.getAttribute("content")).toBe("Advice from our team");
        expect(blog.querySelector('meta[name="robots"]')?.getAttribute("content")).toContain("noindex");
        expect(blog.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe("https://export.example/blog");
        expect(blog.querySelector("#root")?.textContent).toContain("Editable blog introduction");
        expect(blog.querySelector("#root")?.textContent).toContain("Latest advice");
        expect(blog.querySelectorAll('a[href="/blog/sample"]')).toHaveLength(1);
        expect(sitemap).not.toContain("<loc>https://export.example/blog</loc>");
      } else {
        expect(blog.title).toBe("Blog - Export compilation fixture");
        expect(sitemap.match(/<loc>https:\/\/export.example\/blog<\/loc>/g)).toHaveLength(1);
      }
      const missing = new JSDOM(readFileSync(join(project, "dist/404.html"), "utf8")).window.document;
      expect(home.querySelector("#root")?.textContent).toContain("Export compilation fixture");
      expect(about.querySelector("#root")?.textContent).toContain(marker);
      expect(post.querySelector("#root")?.textContent).toContain("A published post");
      expect(missing.querySelector("main h1")?.textContent).toBe("404");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  }, 120_000);

  // A post published with a future date is SCHEDULED: its text must not be in anything
  // the site serves as a static file (the client bundle, dist/ pages, sitemap, llms.txt)
  // before its time. Its page is prerendered into dist-scheduled/ for server.js instead.
  it("keeps a scheduled post out of dist/ and prerenders it into dist-scheduled/", async () => {
    const project = mkdtempSync(join(tmpdir(), "generated-scheduled-project-"));
    const secret = "Scheduled secret paragraph";
    try {
      const output = await generateWebapp({
        pageData: {
          id: "scheduled-site", slug: "scheduled-site", title: "Scheduled fixture",
          default_language: "en", canonical_url: "https://export.example", sections: [],
        },
        blogData: [{
          id: "later", slug: "later", title: "Scheduled title", content: `<p>${secret}</p>`,
          excerpt: "Scheduled excerpt", published: true, published_at: "2099-01-01T09:00:00.000Z",
        }, {
          id: "live", slug: "live", title: "Live title", content: "<p>Live body</p>",
          excerpt: "Live excerpt", published: true, published_at: "2026-01-01T09:00:00.000Z",
        }],
        supabaseUrl: "https://example.supabase.co", supabaseAnonKey: "fixture",
      }, project);
      expect(output.success).toBe(true);
      writeGeneratedFilesToLocalDir(project, output.files, output.mediaFiles);
      symlinkSync(join(process.cwd(), "node_modules"), join(project, "node_modules"), "dir");
      const vite = join(process.cwd(), "node_modules/vite/bin/vite.js");
      const options = { cwd: project, maxBuffer: 8 * 1024 * 1024 };
      await runFile(process.execPath, ["--check", "server.js"], options);
      await runFile(process.execPath, [vite, "build"], options);
      await runFile(process.execPath, [vite, "build", "--ssr", "src/entry-server.tsx", "--outDir", "dist-ssr"], options);
      const rendered = await runFile(process.execPath, ["prerender.mjs"], options);
      expect(rendered.stdout).toContain("4 route(s), 4 prerendered (1 scheduled, in dist-scheduled/).");

      const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
        entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]);
      for (const file of walk(join(project, "dist"))) {
        expect(readFileSync(file, "utf8"), file).not.toContain(secret);
      }
      const blog = new JSDOM(readFileSync(join(project, "dist/blog/index.html"), "utf8")).window.document;
      expect(blog.querySelector('a[href="/blog/live"]')).not.toBeNull();
      expect(blog.querySelector('a[href="/blog/later"]')).toBeNull();
      expect(readFileSync(join(project, "dist/sitemap.xml"), "utf8")).not.toContain("/blog/later");
      expect(readFileSync(join(project, "dist/llms.txt"), "utf8")).not.toContain("/blog/later");

      const page = new JSDOM(readFileSync(join(project, "dist-scheduled/blog/later/index.html"), "utf8")).window.document;
      expect(page.querySelector("#root")?.textContent).toContain(secret);
      expect(page.title).toContain("Scheduled title");
      const data = JSON.parse(page.getElementById("sdc-released-blog")?.textContent ?? "[]") as Array<{ slug: string }>;
      expect(data.map((post) => post.slug)).toEqual(["later"]);
      // The other pages render without it.
      const live = readFileSync(join(project, "dist/blog/live/index.html"), "utf8");
      expect(live).not.toContain("sdc-released-blog");
      // server.js releases it at its time.
      const server = readFileSync(join(project, "server.js"), "utf8");
      expect(server).toContain('"slug":"later","at":' + String(Date.parse("2099-01-01T09:00:00.000Z")));
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  }, 120_000);

  // The blog fixtures above never turn app mode on, so the app-only glue
  // (src/pages/Manage.tsx, the app branches of App.tsx / entry-server / index.html,
  // the schedule + page_menu renderers) was never compiled in CI; a broken import there
  // would first fail in the Railway build of a customer app site.
  it("builds client/SSR and prerenders an app-mode site (wristbands, notifications, schedule, page_menu)", async () => {
    const project = mkdtempSync(join(tmpdir(), "generated-app-project-"));
    try {
      const output = await generateWebapp({
        pageData: appModePageData(),
        supabaseUrl: "https://example.supabase.co", supabaseAnonKey: "fixture",
      }, project);
      expect(output.success).toBe(true);
      expect(output.errors ?? []).toEqual([]);
      expect(output.files.map((file) => file.path)).toEqual(expect.arrayContaining(["src/pages/Manage.tsx", "public/sw.js"]));
      writeGeneratedFilesToLocalDir(project, output.files, output.mediaFiles);
      symlinkSync(join(process.cwd(), "node_modules"), join(project, "node_modules"), "dir");

      const vite = join(process.cwd(), "node_modules/vite/bin/vite.js");
      const options = { cwd: project, maxBuffer: 8 * 1024 * 1024 };
      await runFile(process.execPath, ["--check", "server.js"], options);
      await runFile(process.execPath, [vite, "build"], options);
      await runFile(process.execPath, [vite, "build", "--ssr", "src/entry-server.tsx", "--outDir", "dist-ssr"], options);
      const rendered = await runFile(process.execPath, ["prerender.mjs"], options);
      expect(rendered.stderr).not.toContain("[prerender] Failed");
      expect(rendered.stdout).toMatch(/(\d+) route\(s\), \1 prerendered/);

      // The management screen is a route of the app-mode export and was compiled into it.
      const manage = new JSDOM(readFileSync(join(project, "dist/manage/index.html"), "utf8")).window.document;
      expect(manage.querySelector("#root")).not.toBeNull();
      // Its own chunk, loaded only there: prerender waited for it (the shell, not an empty
      // Suspense fallback), and the attendees' pages never preload it.
      expect(manage.querySelector("#root")?.textContent).toContain("Loading…");
      const manageChunk = readdirSync(join(project, "dist/assets")).find((f) => /^Manage-.*\.js$/.test(f));
      expect(manageChunk).toBeDefined();
      expect(readFileSync(join(project, "dist/index.html"), "utf8")).not.toContain(manageChunk);
      // ...and installs as its own app (the staff app): its manifest, icon and home-screen title.
      expect(manage.querySelector('link[rel="manifest"]')?.getAttribute("href")).toBe("/manage.webmanifest");
      expect(manage.querySelector('link[rel="apple-touch-icon"]')?.getAttribute("href")).toBe("/manage-icons/apple-touch-icon.png");
      expect(manage.querySelector('meta[name="apple-mobile-web-app-title"]')?.getAttribute("content")).toBe("Fixture Fest Staff");
      // ...and is shared as the staff app (link preview), kept out of search engines.
      expect(manage.querySelector('meta[property="og:title"]')?.getAttribute("content")).toBe("Fixture Fest Staff");
      expect(manage.querySelector('meta[property="og:image"]')?.getAttribute("content")).toBe("https://app-fixture.example/manage-icons/icon-512.png");
      expect(manage.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex, nofollow");
      expect(JSON.parse(readFileSync(join(project, "dist/manage.webmanifest"), "utf8"))).toMatchObject({ id: "/manage", start_url: "/manage", scope: "/manage" });
      const home = new JSDOM(readFileSync(join(project, "dist/index.html"), "utf8")).window.document;
      expect(home.querySelector('link[rel="manifest"]')?.getAttribute("href")).toBe("/manifest.webmanifest");
      expect(home.querySelector('meta[name="apple-mobile-web-app-title"]')?.getAttribute("content")).toBe("Fixture Fest");
      expect(home.querySelector("#root")?.textContent ?? "").not.toBe("");
      expect(readFileSync(join(project, "dist/sw.js"), "utf8")).toContain('addEventListener("push"');
      const missing = new JSDOM(readFileSync(join(project, "dist/404.html"), "utf8")).window.document;
      expect(missing.querySelector("main h1")?.textContent).toBe("404");
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  }, 120_000);
});
