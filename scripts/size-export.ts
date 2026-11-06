/**
 * Build the exported CUSTOMER site (not the editor) from two fixtures and size-gate it.
 *
 * `npm run size` budgets the editor bundle (dist/); nothing guarded what visitors of a
 * published site download. This generates a plain blog site and the app-mode festival
 * fixture with the real generator, runs the generated project's client `vite build`
 * (same recipe as server/worker/templates/__tests__/generated-project.test.ts: the repo's
 * node_modules are symlinked in, so nothing is installed and no service is needed), and
 * hands the output to size-limit with `.size-limit.export.cjs` (startup JS, total JS).
 *
 * Usage: npm run size:export. Budgets and their history: docs/size-budget-history.md.
 */
/* eslint-disable no-console -- CLI script: console is the intended output channel. */
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, rmSync, symlinkSync } from "node:fs";
import { join, resolve } from "node:path";

// The generator imports the VALIDATED worker env at load time; nothing here connects to
// anything, so placeholders are enough. Real values from the caller's shell win.
process.env.DATABASE_URL ??= "postgres://size:size@localhost:5432/size";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "size-export-placeholder";
process.env.LOG_LEVEL ??= "error";

const root = resolve(import.meta.dirname, "..");
const outRoot = join(root, ".size-export");

async function main(): Promise<void> {
  const { generateWebapp } = await import("../server/worker/services/webapp-generator.js");
  const { writeGeneratedFilesToLocalDir } = await import("../server/worker/services/local-fs-sink.js");
  const { appModePageData } = await import("../server/worker/services/__tests__/app-mode-export-fixture.js");

  const cases = [
    {
      name: "plain",
      input: {
        pageData: {
          id: "size-site", slug: "size-site", title: "Export size fixture", default_language: "en",
          canonical_url: "https://export.example",
          sections: [{
            id: "about", type: "about", show: true, layout: "full", label: "About",
            navigation_mode: "page", page_slug: "about", content: { title: "About", text: "<p>About</p>" },
          }],
        },
        blogData: [{
          id: "post", slug: "sample", title: "A published post", content: "Blog fixture content",
          excerpt: "Blog fixture excerpt", date: "2026-01-01", published: true,
        }],
      },
    },
    { name: "app", input: { pageData: appModePageData() } },
  ];

  rmSync(outRoot, { recursive: true, force: true });
  const vite = join(root, "node_modules/vite/bin/vite.js");
  for (const { name, input } of cases) {
    const project = join(outRoot, name);
    mkdirSync(project, { recursive: true });
    const output = await generateWebapp(
      { ...input, supabaseUrl: "https://example.supabase.co", supabaseAnonKey: "fixture" } as Parameters<typeof generateWebapp>[0],
      project,
    );
    if (!output.success) throw new Error(`export fixture "${name}" failed: ${(output.errors ?? []).join("; ")}`);
    writeGeneratedFilesToLocalDir(project, output.files, output.mediaFiles);
    symlinkSync(join(root, "node_modules"), join(project, "node_modules"), "dir");
    console.log(`[size:export] building ${name} (${String(output.files.length)} files)`);
    execFileSync(process.execPath, [vite, "build"], { cwd: project, stdio: ["ignore", "ignore", "inherit"] });
  }

  const gate = spawnSync(
    process.execPath,
    [join(root, "node_modules/size-limit/bin.js"), "--config", ".size-limit.export.cjs"],
    { cwd: root, stdio: "inherit" },
  );
  process.exit(gate.status ?? 1);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
