// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  applyImportTransforms,
  collectPublicComponentFiles,
  collectUIComponentFiles,
  collectLibFiles,
  collectRootLibFiles,
  collectConstantFiles,
  collectSharedComponentFiles,
  collectHookFiles,
  collectTypeFiles,
  collectStaticAssets,
  collectFontAssets,
  collectSharedRegistryFiles,
} from "../file-collector.js";
import { EXPORT_MANIFEST } from "../../config/export-manifest.js";

/** The real repository root — the manifest paths are resolved against it. */
const PROJECT_ROOT = process.cwd();

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "fc-"));
  seedManifestFiles();
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function write(rel: string, content: string) {
  const p = join(root, rel);
  mkdirSync(join(p, ".."), { recursive: true });
  writeFileSync(p, content);
}

function writeBytes(rel: string, bytes: Buffer) {
  const p = join(root, rel);
  mkdirSync(join(p, ".."), { recursive: true });
  writeFileSync(p, bytes);
}

/**
 * Every path declared in EXPORT_MANIFEST must exist or the collector throws by
 * design (see resolveManifestPath). Seed placeholders for all of them into the
 * temp root so each test only has to write the files it actually asserts on;
 * individual tests overwrite the placeholders they care about.
 */
function seedManifestFiles() {
  for (const asset of EXPORT_MANIFEST.staticAssets) writeBytes(asset.source, Buffer.from([0x00]));
  for (const p of EXPORT_MANIFEST.rootComponentFiles as readonly string[]) write(p, "export {};");
  for (const p of Object.values(EXPORT_MANIFEST.componentSwaps)) write(p, "export {};");
  for (const p of Object.values(EXPORT_MANIFEST.uiSwaps)) write(p, "export {};");
  for (const p of EXPORT_MANIFEST.rootLibFiles) write(p, "export {};");
  for (const p of EXPORT_MANIFEST.rootSchemaFiles) write(p, "export {};");
  for (const name of EXPORT_MANIFEST.sharedRegistryFiles) write(`server/shared/${name}`, "export {};");
  for (const swap of EXPORT_MANIFEST.hookSwaps) write(swap.replacement, "export {};");
}

describe("applyImportTransforms", () => {
  it("strips @/integrations/supabase imports", () => {
    const input = `import X from "@/integrations/supabase/client";\nconst a = 1;`;
    const out = applyImportTransforms(input);
    expect(out).not.toContain("@/integrations/supabase/client");
    expect(out).toContain("// Supabase client not available in static export");
    expect(out).toContain("const a = 1;");
  });

  it("strips @/lib/supabase imports", () => {
    const input = `import { y } from "@/lib/supabase/foo";\nconst b = 2;`;
    const out = applyImportTransforms(input);
    expect(out).not.toContain("@/lib/supabase/foo");
    expect(out).toContain("// Supabase client not available in static export");
    expect(out).toContain("const b = 2;");
  });

  it("injects JSX type import after the react import when JSX.Element is used", () => {
    const input = `import { useState } from "react";\nfunction C(): JSX.Element { return null; }`;
    const out = applyImportTransforms(input);
    expect(out).toContain('import type { JSX } from "react";');
    // injected immediately after the react import line
    expect(out).toMatch(
      /import \{ useState \} from "react";\nimport type \{ JSX \} from "react";/,
    );
  });

  it("does not inject JSX import again when already present", () => {
    const input = `import { useState } from "react";\nimport type { JSX } from "react";\nfunction C(): JSX.Element { return null; }`;
    const out = applyImportTransforms(input);
    const occurrences = out.split('import type { JSX } from "react";').length - 1;
    expect(occurrences).toBe(1);
  });

  it("leaves unrelated content unchanged", () => {
    const input = `const greeting = "hello world";\nexport default greeting;`;
    expect(applyImportTransforms(input)).toBe(input);
  });
});

describe("collectPublicComponentFiles", () => {
  it("collects public components with transforms and skips __tests__ dirs", () => {
    write(
      "src/components/public/sections/Hero.tsx",
      `import sb from "@/integrations/supabase/client";\nexport const Hero = () => null;`,
    );
    write(
      "src/components/public/__tests__/Skip.tsx",
      `export const Skip = () => null;`,
    );

    const files = collectPublicComponentFiles(root);
    const paths = files.map((f) => f.path);

    expect(paths).toContain("src/components/public/sections/Hero.tsx");
    expect(paths).not.toContain("src/components/public/__tests__/Skip.tsx");

    const hero = files.find(
      (f) => f.path === "src/components/public/sections/Hero.tsx",
    );
    expect(hero?.encoding).toBe("utf8");
    expect(hero?.content).not.toContain("@/integrations/supabase/client");
    expect(hero?.content).toContain(
      "// Supabase client not available in static export",
    );
  });

  it("collects every public section verbatim now that componentSwaps is empty", () => {
    write(
      "src/components/public/sections/BlogSection.tsx",
      `export const BlogSection = () => null; // original`,
    );

    const files = collectPublicComponentFiles(root);
    const blog = files.find(
      (f) => f.path === "src/components/public/sections/BlogSection.tsx",
    );

    expect(EXPORT_MANIFEST.componentSwaps).toEqual({});
    expect(blog?.content).toContain("// original");
  });
});

describe("collectUIComponentFiles", () => {
  it("collects every ui component now that uiSwaps/excludedUiComponents are empty", () => {
    write("src/components/ui/button.tsx", `export const Button = () => null;`);
    write("src/components/ui/sonner.tsx", `export const Sonner = "live";`);

    const files = collectUIComponentFiles(root);
    const byPath = new Map(files.map((f) => [f.path, f]));

    expect(EXPORT_MANIFEST.uiSwaps).toEqual({});
    expect(EXPORT_MANIFEST.excludedUiComponents).toEqual([]);
    expect(byPath.has("src/components/ui/button.tsx")).toBe(true);
    expect(byPath.get("src/components/ui/sonner.tsx")?.content).toBe(
      `export const Sonner = "live";`,
    );
  });
});

describe("collectRootLibFiles", () => {
  it("returns only allowlisted root lib files", () => {
    write("src/lib/utils.ts", `export const u = 1;`);
    write("src/lib/colors.ts", `export const c = 2;`);
    write("src/lib/secret.ts", `export const s = 3;`);

    const files = collectRootLibFiles(root);
    const paths = files.map((f) => f.path);

    expect(paths).toContain("src/lib/utils.ts");
    expect(paths).toContain("src/lib/colors.ts");
    expect(paths).not.toContain("src/lib/secret.ts");
  });
});

describe("EXPORT_MANIFEST", () => {
  it("keeps every exceptional export classification in one discoverable registry", () => {
    expect(EXPORT_MANIFEST.rootLibFiles).toContain("src/lib/section-layout-matrix.ts");
    expect(EXPORT_MANIFEST.rootSchemaFiles).toContain("src/schemas/button.ts");
    expect(EXPORT_MANIFEST.sharedRegistryFiles).toEqual(
      expect.arrayContaining(["color-tokens.ts", "image-variants.ts"]),
    );
  });

  /**
   * The manifest is a hand-maintained allowlist and every lookup used to be
   * `existsSync`-guarded, so an entry whose file had been deleted or renamed just
   * stopped applying — silently. (That is exactly how the BlogSectionExport /
   * sonner-static / calendar-export / export-swaps hook entries survived long
   * after their files were gone.) The collector now throws on a dangling path;
   * this test catches it at the manifest level, before any export runs.
   */
  it("every EXPORT_MANIFEST path exists on disk", () => {
    const declared: { key: string; path: string }[] = [
      ...EXPORT_MANIFEST.staticAssets.map((a) => ({ key: "staticAssets", path: a.source })),
      ...(EXPORT_MANIFEST.rootComponentFiles as readonly string[]).map((p) => ({
        key: "rootComponentFiles",
        path: p,
      })),
      // Component swaps are keyed by the source path and valued by the replacement;
      // both sides must exist or the swap is a no-op.
      ...Object.entries(EXPORT_MANIFEST.componentSwaps).flatMap(([source, replacement]) => [
        { key: "componentSwaps (source)", path: source },
        { key: "componentSwaps (replacement)", path: replacement },
      ]),
      // uiSwaps keys are bare file names under src/components/ui/; values are full paths.
      ...Object.entries(EXPORT_MANIFEST.uiSwaps).flatMap(([fileName, replacement]) => [
        { key: "uiSwaps (source)", path: `src/components/ui/${fileName}` },
        { key: "uiSwaps (replacement)", path: replacement },
      ]),
      ...EXPORT_MANIFEST.rootLibFiles.map((p) => ({ key: "rootLibFiles", path: p })),
      ...EXPORT_MANIFEST.rootSchemaFiles.map((p) => ({ key: "rootSchemaFiles", path: p })),
      // sharedRegistryFiles are bare names resolved under server/shared/.
      ...EXPORT_MANIFEST.sharedRegistryFiles.map((name) => ({
        key: "sharedRegistryFiles",
        path: `server/shared/${name}`,
      })),
      ...EXPORT_MANIFEST.hookSwaps.flatMap((swap) => [
        { key: "hookSwaps.sourceRelative", path: `src/${swap.sourceRelative}` },
        { key: "hookSwaps.replacement", path: swap.replacement },
      ]),
    ];

    const missing = declared
      .filter(({ path }) => !existsSync(join(PROJECT_ROOT, path)))
      .map(({ key, path }) => `EXPORT_MANIFEST.${key} → ${path}`);

    expect(missing).toEqual([]);
  });

  it("throws (naming the manifest key and path) when a declared file is missing", () => {
    // Fabricate the failure the guard above prevents: delete a seeded manifest file.
    rmSync(join(root, "src/lib/section-layout-matrix.ts"));

    expect(() => collectRootLibFiles(root)).toThrow(
      /EXPORT_MANIFEST\.rootLibFiles points at a file that does not exist: "src\/lib\/section-layout-matrix\.ts"/,
    );
  });
});

describe("collectLibFiles", () => {
  it("collects src/lib/public files with transforms applied", () => {
    write(
      "src/lib/public/cta-link.ts",
      `import sb from "@/lib/supabase/foo";\nexport const cta = 1;`,
    );

    const files = collectLibFiles(root);
    const cta = files.find((f) => f.path === "src/lib/public/cta-link.ts");

    expect(cta).toBeDefined();
    expect(cta?.encoding).toBe("utf8");
    expect(cta?.content).not.toContain("@/lib/supabase/foo");
    expect(cta?.content).toContain(
      "// Supabase client not available in static export",
    );
  });
});

describe("collectConstantFiles", () => {
  it("collects files under src/constants/", () => {
    write("src/constants/site.ts", `export const SITE = "x";`);
    const files = collectConstantFiles(root);
    expect(files.map((f) => f.path)).toContain("src/constants/site.ts");
  });
});

describe("collectSharedComponentFiles", () => {
  it("collects files under src/components/shared/", () => {
    write(
      "src/components/shared/Logo.tsx",
      `export const Logo = () => null;`,
    );
    const files = collectSharedComponentFiles(root);
    expect(files.map((f) => f.path)).toContain(
      "src/components/shared/Logo.tsx",
    );
  });
});

describe("collectTypeFiles", () => {
  it("collects src/types files and injects default vite-env when absent", () => {
    write("src/types/index.ts", `export type Foo = { a: number };`);

    const files = collectTypeFiles(root);
    const paths = files.map((f) => f.path);

    expect(paths).toContain("src/types/index.ts");

    const viteEnv = files.find((f) => f.path === "src/vite-env.d.ts");
    expect(viteEnv).toBeDefined();
    expect(viteEnv?.content).toBe('/// <reference types="vite/client" />\n');
  });

  it("uses the existing vite-env.d.ts content when present", () => {
    write("src/types/index.ts", `export type Foo = { a: number };`);
    write("src/vite-env.d.ts", `/// <reference types="custom" />\n`);

    const files = collectTypeFiles(root);
    const viteEnv = files.find((f) => f.path === "src/vite-env.d.ts");
    expect(viteEnv?.content).toBe(`/// <reference types="custom" />\n`);
  });
});

describe("collectHookFiles", () => {
  it("collects src/hooks/public verbatim now that hookSwaps is empty", () => {
    write("src/hooks/public/useThing.ts", `export const useThing = () => 1;`);
    write(
      "src/hooks/public/useFormSubmit.ts",
      `export const useFormSubmit = "live";`,
    );

    const files = collectHookFiles(root);
    const byPath = new Map(files.map((f) => [f.path, f]));

    expect(EXPORT_MANIFEST.hookSwaps).toEqual([]);
    expect(byPath.has("src/hooks/public/useThing.ts")).toBe(true);
    expect(byPath.get("src/hooks/public/useFormSubmit.ts")?.content).toBe(
      `export const useFormSubmit = "live";`,
    );
  });
});

describe("collectStaticAssets", () => {
  it("returns branding assets base64-encoded", () => {
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x01, 0x02, 0x03]);
    writeBytes("public/branding/sdc-symbol.png", bytes);

    const files = collectStaticAssets(root);
    const symbol = files.find(
      (f) => f.path === "public/branding/sdc-symbol.png",
    );

    expect(symbol).toBeDefined();
    expect(symbol?.encoding).toBe("base64");
    expect(symbol?.content).toBe(bytes.toString("base64"));
  });

  it("ships a root /favicon.ico (copy of the SDC favicon) so the crawler probe returns 200", () => {
    const bytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0a, 0x0b, 0x0c]);
    writeBytes("public/branding/sdc-favicon.png", bytes);

    const files = collectStaticAssets(root);
    const ico = files.find((f) => f.path === "public/favicon.ico");

    expect(ico).toBeDefined();
    expect(ico?.encoding).toBe("base64");
    expect(ico?.content).toBe(bytes.toString("base64"));
  });

  it("throws when a declared static asset is missing", () => {
    rmSync(join(root, "public/branding/sdc-logo.png"));
    expect(() => collectStaticAssets(root)).toThrow(
      /EXPORT_MANIFEST\.staticAssets .*public\/branding\/sdc-logo\.png/,
    );
  });
});

describe("collectFontAssets", () => {
  it("returns [] when public/fonts is absent", () => {
    expect(collectFontAssets(root)).toEqual([]);
  });

  it("collects font files base64-encoded and excludes non-font files", () => {
    const fontBytes = Buffer.from([0x00, 0x01, 0x00, 0x00, 0xff]);
    writeBytes("public/fonts/Unbounded.ttf", fontBytes);
    writeBytes("public/fonts/notes.txt", Buffer.from("not a font"));

    const files = collectFontAssets(root);
    const paths = files.map((f) => f.path);

    expect(paths).toContain("public/fonts/Unbounded.ttf");
    expect(paths).not.toContain("public/fonts/notes.txt");

    const font = files.find((f) => f.path === "public/fonts/Unbounded.ttf");
    expect(font?.encoding).toBe("base64");
    expect(font?.content).toBe(fontBytes.toString("base64"));
  });
});

describe("collectSharedRegistryFiles", () => {
  it("throws when a declared shared registry file does not exist", () => {
    rmSync(join(root, "server/shared/color-tokens.ts"));
    expect(() => collectSharedRegistryFiles(root)).toThrow(
      /EXPORT_MANIFEST\.sharedRegistryFiles .*server\/shared\/color-tokens\.ts/,
    );
  });

  it("collects color-tokens.ts from server/shared and emits it under src/shared/", () => {
    write("server/shared/color-tokens.ts", `export const tokens = { primary: "#fff" };`);

    const files = collectSharedRegistryFiles(root);
    const tokens = files.find((f) => f.path === "src/shared/color-tokens.ts");

    expect(files).toHaveLength(EXPORT_MANIFEST.sharedRegistryFiles.length);
    expect(tokens).toBeDefined();
    expect(tokens!.encoding).toBe("utf8");
    expect(tokens!.content).toContain("primary");
  });

  it("applies @shared/ → @/shared/ transform to the collected file content", () => {
    write(
      "server/shared/color-tokens.ts",
      `import { x } from "@shared/utils";\nexport const tokens = {};`,
    );

    const files = collectSharedRegistryFiles(root);
    const tokens = files.find((f) => f.path === "src/shared/color-tokens.ts");

    expect(tokens!.content).toContain('@/shared/utils');
    expect(tokens!.content).not.toContain('@shared/utils');
  });
});


