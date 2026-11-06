// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  applyImportTransforms,
  collectPublicComponentFiles,
  collectUIComponentFiles,
  collectLibFiles,
  collectRootLibFiles,
  collectSchemaFiles,
  collectConstantFiles,
  collectSharedComponentFiles,
  collectHookFiles,
  collectTypeFiles,
  collectStaticAssets,
  collectFontAssets,
  collectSharedRegistryFiles,
  pruneUnreachableUiComponents,
} from "../file-collector.js";
import { EXPORT_MANIFEST, manifestPathProblems, type HookSwap } from "../../config/export-manifest.js";

// The manifest's swap lists are empty in this repo (every static-only variant
// they used to name was deleted). These helpers temporarily install a synthetic
// entry so the swap MECHANISMS stay covered without resurrecting dead config.
// `as const` is compile-time only, so the runtime objects are mutable.
function withUiSwap(name: string, replacement: string, body: () => void): void {
  const swaps: Record<string, string> = EXPORT_MANIFEST.uiSwaps;
  const excluded = EXPORT_MANIFEST.excludedUiComponents as string[];
  Reflect.set(swaps, name, replacement);
  excluded.push(replacement.split("/").pop() ?? "");
  try {
    body();
  } finally {
    Reflect.deleteProperty(swaps, name);
    excluded.length = 0;
  }
}

function withHookSwap(swap: HookSwap, body: () => void): void {
  const swaps = EXPORT_MANIFEST.hookSwaps as HookSwap[];
  swaps.push(swap);
  try {
    body();
  } finally {
    swaps.length = 0;
  }
}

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
  for (const p of EXPORT_MANIFEST.rootComponentFiles) write(p, "export {};");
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

  // S6: the BlogSection → BlogSectionExport swap (and the blogPosts-import
  // rewrite that came with it) was deleted — BlogSectionExport.tsx has not
  // existed for a long time and the swap silently no-op'd. Public components are
  // now collected verbatim (modulo the shared import transforms).
  it("collects BlogSection verbatim — there is no export-variant swap any more", () => {
    write(
      "src/components/public/sections/BlogSection.tsx",
      `import { blogPosts } from "@/data/blogData";\nexport const BlogSection = () => null; // original`,
    );

    const files = collectPublicComponentFiles(root);
    const blog = files.find(
      (f) => f.path === "src/components/public/sections/BlogSection.tsx",
    );

    expect(blog).toBeDefined();
    expect(blog?.content).toContain("// original");
  });
});

describe("pruneUnreachableUiComponents", () => {
  const f = (path: string, content: string) => ({ path, content, encoding: "utf8" as const });

  it("keeps ui files reachable from non-ui code, transitively, and drops the rest", () => {
    const files = [
      f("src/components/public/Hero.tsx", `import { Button } from "@/components/ui/button";\nexport const Hero = () => Button;`),
      f("src/components/public/Lazy.tsx", `export const L = () => import("../ui/accordion");`),
      f("src/components/ui/button.tsx", `import { cn } from "@/lib/utils";\nimport { Label } from "./label";`),
      f("src/components/ui/label.tsx", `export const Label = 1;`),
      f("src/components/ui/accordion.tsx", `export const Accordion = 1;`),
      f("src/components/ui/resizable.tsx", `import { Group } from "react-resizable-panels";`),
      f("src/components/ui/sheet.tsx", `import { Button } from "@/components/ui/button";`),
      f("public/fonts/a.woff2", "binary"),
    ];

    expect(pruneUnreachableUiComponents(files).map((x) => x.path)).toEqual([
      "src/components/public/Hero.tsx",
      "src/components/public/Lazy.tsx",
      "src/components/ui/button.tsx",
      "src/components/ui/label.tsx",
      "src/components/ui/accordion.tsx",
      "public/fonts/a.woff2",
    ]);
  });

  it("does not let dead ui files keep each other alive", () => {
    const files = [
      f("src/App.tsx", `export const App = 1;`),
      f("src/components/ui/a.tsx", `import "./b";`),
      f("src/components/ui/b.tsx", `import "./a";`),
    ];
    expect(pruneUnreachableUiComponents(files).map((x) => x.path)).toEqual(["src/App.tsx"]);
  });
});

describe("collectUIComponentFiles", () => {
  it("collects every UI component when no swap is configured", () => {
    write("src/components/ui/button.tsx", `export const Button = () => null;`);
    write("src/components/ui/card.tsx", `export const Card = () => null;`);

    const paths = collectUIComponentFiles(root).map((f) => f.path);

    expect(paths).toContain("src/components/ui/button.tsx");
    expect(paths).toContain("src/components/ui/card.tsx");
  });

  it("emits a configured swap's replacement at the ORIGINAL path and excludes the source", () => {
    write("src/components/ui/button.tsx", `export const Button = () => null;`);
    write("src/components/ui/widget.tsx", `export const Widget = "live";`);
    write("src/components/ui/widget-static.tsx", `export const Widget = "static";`);

    withUiSwap("widget.tsx", "src/components/ui/widget-static.tsx", () => {
      const byPath = new Map(collectUIComponentFiles(root).map((f) => [f.path, f]));

      expect(byPath.has("src/components/ui/button.tsx")).toBe(true);
      expect(byPath.get("src/components/ui/widget.tsx")?.content).toBe(
        `export const Widget = "static";`,
      );
      // The replacement source is not ALSO emitted under its own path.
      expect(byPath.has("src/components/ui/widget-static.tsx")).toBe(false);
    });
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
    // Moved out of webapp-generator.ts so all export exceptions live here.
    expect(EXPORT_MANIFEST.blockedFiles).toContain("src/hooks/index.ts");
  });

  // S6: componentSwaps/uiSwaps/excludedUiComponents/hookSwaps all pointed at
  // files that had been deleted, and the collector failed open, so the stale
  // config went unnoticed. This is the ratchet that keeps it honest.
  it("names only files that actually exist in this repository", () => {
    expect(manifestPathProblems(process.cwd())).toEqual([]);
  });

  it("reports the stale entry (and only that one) when a path disappears", () => {
    withUiSwap("nope.tsx", "src/components/ui/gone.tsx", () => {
      expect(manifestPathProblems(process.cwd())).toEqual(
        expect.arrayContaining([
          "uiSwaps.target: src/components/ui/nope.tsx",
          "uiSwaps.replacement: src/components/ui/gone.tsx",
        ]),
      );
    });
    expect(manifestPathProblems(process.cwd())).toEqual([]);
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
  it("collects every public hook when no swap is configured", () => {
    write("src/hooks/public/useThing.ts", `export const useThing = () => 1;`);
    write("src/hooks/public/useOther.ts", `export const useOther = () => 2;`);

    const paths = collectHookFiles(root).map((f) => f.path);

    expect(paths).toContain("src/hooks/public/useThing.ts");
    expect(paths).toContain("src/hooks/public/useOther.ts");
  });

  it("replaces a configured hook with its swap exactly once, applying the rename", () => {
    write("src/hooks/public/useThing.ts", `export const useThing = () => 1;`);
    write("src/hooks/public/useForm.ts", `export const useForm = "live";`);
    write("src/hooks/export-swaps/useFormStatic.ts", `export const useFormStatic = "static";`);

    withHookSwap(
      {
        sourceRelative: "hooks/public/useForm.ts",
        replacement: "src/hooks/export-swaps/useFormStatic.ts",
        output: "src/hooks/public/useForm.ts",
        renameFrom: "useFormStatic",
        renameTo: "useForm",
      },
      () => {
        const files = collectHookFiles(root);
        const byPath = new Map(files.map((f) => [f.path, f]));

        expect(byPath.has("src/hooks/public/useThing.ts")).toBe(true);
        expect(byPath.get("src/hooks/public/useForm.ts")?.content).toBe(
          `export const useForm = "static";`,
        );
        expect(files.filter((f) => f.path === "src/hooks/public/useForm.ts")).toHaveLength(1);
      },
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

  it("does NOT emit the root /favicon.ico — it is built per-site by buildFaviconIcoFile", () => {
    writeBytes("public/branding/sdc-favicon.png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0a, 0x0b, 0x0c]));

    const files = collectStaticAssets(root);

    expect(files.find((f) => f.path === "public/favicon.ico")).toBeUndefined();
    // The default favicon asset is still shipped (last-resort source + unbranded <link> target).
    expect(files.find((f) => f.path === "public/branding/sdc-favicon.png")).toBeDefined();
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

// S6: the collector used to FAIL OPEN — a swap whose replacement had been
// deleted just dropped the component from the export (or shipped the
// editor-only original), and nothing failed until the Railway build.
describe("collectUIComponentFiles: missing swap replacement", () => {
  it("throws instead of silently dropping the component", () => {
    write("src/components/ui/widget.tsx", `export const Widget = "live";`);
    // widget-static.tsx intentionally NOT written

    withUiSwap("widget.tsx", "src/components/ui/widget-static.tsx", () => {
      expect(() => collectUIComponentFiles(root)).toThrow(
        /uiSwaps\["widget\.tsx"\] points at a file that does not exist/,
      );
    });
  });
});

describe("collectHookFiles: missing swap replacement", () => {
  // Previously this silently shipped NEITHER file: the original was skipped
  // because a swap was configured, and the replacement did not exist — so the
  // export carried a dangling import that only failed at deploy-time build.
  it("throws instead of dropping both the original and the replacement", () => {
    write("src/hooks/public/useForm.ts", `export const useForm = "live";`);
    // useFormStatic.ts intentionally NOT written

    withHookSwap(
      {
        sourceRelative: "hooks/public/useForm.ts",
        replacement: "src/hooks/export-swaps/useFormStatic.ts",
        output: "src/hooks/public/useForm.ts",
      },
      () => {
        expect(() => collectHookFiles(root)).toThrow(
          /hookSwaps.*src\/hooks\/export-swaps\/useFormStatic\.ts/,
        );
      },
    );
  });
});

// R1: a file that IS scanned (present on disk, matching extension) but cannot
// be read must fail the export loudly, matching resolveManifestPath's
// fail-loud behavior for missing manifest entries — it must never be silently
// dropped from the export (fail-open).
describe("file-collector: fail loud on unreadable files", () => {
  it("throws instead of silently skipping a scanned-but-unreadable lib file", () => {
    // Permission bits don't gate root; skip there rather than flake.
    if (process.getuid && process.getuid() === 0) return;

    write("src/lib/public/broken.ts", "export const ok = true;");
    const target = join(root, "src/lib/public/broken.ts");
    chmodSync(target, 0o000);
    try {
      expect(() => collectLibFiles(root)).toThrow(/failed to read lib file/);
    } finally {
      chmodSync(target, 0o644);
    }
  });
});

describe("manifest source files", () => {
  it.each([
    ["rootLibFiles", "src/lib/section-layout-matrix.ts", collectRootLibFiles],
    ["rootSchemaFiles", "src/schemas/button.ts", collectSchemaFiles],
  ] as const)("fails loudly when a %s entry disappears", (field, source, collect) => {
    rmSync(join(root, source));
    expect(() => collect(root)).toThrow(`EXPORT_MANIFEST.${field} points at a file that does not exist: "${source}"`);
  });
});
