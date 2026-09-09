// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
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

let root: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "fc-"));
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

  it("applies COMPONENT_SWAP using the export variant for BlogSection", () => {
    write(
      "src/components/public/sections/BlogSection.tsx",
      `declare const blogPosts: BlogPost[];\nexport const BlogSection = () => null;`,
    );
    write(
      "src/components/public/sections/BlogSectionExport.tsx",
      `declare const blogPosts: BlogPost[];\nexport const BlogSection = () => null; // export variant`,
    );

    const files = collectPublicComponentFiles(root);
    const blog = files.find(
      (f) => f.path === "src/components/public/sections/BlogSection.tsx",
    );

    expect(blog).toBeDefined();
    expect(blog?.content).toContain(
      'import { blogPosts } from "@/data/blogData";',
    );
    expect(blog?.content).not.toContain("declare const blogPosts");
    expect(blog?.content).toContain("// export variant");

    // The Export variant itself is still collected under its own path
    // (it lives in the public sections dir), but the swapped path content
    // must come from the export file.
    expect(blog?.content).toContain("// blogPosts imported from data");
  });
});

describe("collectUIComponentFiles", () => {
  it("includes normal UI components and swaps sonner/calendar for static variants", () => {
    write("src/components/ui/button.tsx", `export const Button = () => null;`);
    write("src/components/ui/sonner.tsx", `export const Sonner = "live";`);
    write(
      "src/components/ui/sonner-static.tsx",
      `export const Sonner = "static";`,
    );
    write("src/components/ui/calendar.tsx", `export const Calendar = "live";`);
    write(
      "src/components/ui/calendar-export.tsx",
      `export const Calendar = "export";`,
    );

    const files = collectUIComponentFiles(root);
    const byPath = new Map(files.map((f) => [f.path, f]));

    expect(byPath.has("src/components/ui/button.tsx")).toBe(true);

    // sonner.tsx content comes from the static variant
    expect(byPath.get("src/components/ui/sonner.tsx")?.content).toBe(
      `export const Sonner = "static";`,
    );
    // calendar.tsx content comes from the export variant
    expect(byPath.get("src/components/ui/calendar.tsx")?.content).toBe(
      `export const Calendar = "export";`,
    );

    // The excluded source files are NOT emitted under their own paths
    expect(byPath.has("src/components/ui/sonner-static.tsx")).toBe(false);
    expect(byPath.has("src/components/ui/calendar-export.tsx")).toBe(false);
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
    expect(EXPORT_MANIFEST.hookSwaps.map((swap) => swap.output)).toEqual(
      expect.arrayContaining([
        "src/hooks/public/useFormSubmit.ts",
        "src/hooks/public/use-mobile.tsx",
      ]),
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
  it("collects allowed hooks and swaps form + mobile from export-swaps", () => {
    write("src/hooks/public/useThing.ts", `export const useThing = () => 1;`);
    write(
      "src/hooks/public/useFormSubmit.ts",
      `export const useFormSubmit = "live";`,
    );
    write(
      "src/hooks/public/use-mobile.tsx",
      `export const useMobile = "live";`,
    );
    write(
      "src/hooks/export-swaps/useFormSubmitStatic.ts",
      `export const useFormSubmitStatic = "static";`,
    );
    write(
      "src/hooks/export-swaps/use-mobile-static.tsx",
      `export const useMobile = "static";`,
    );

    const files = collectHookFiles(root);
    const byPath = new Map(files.map((f) => [f.path, f]));

    expect(byPath.has("src/hooks/public/useThing.ts")).toBe(true);

    // The guarded originals are replaced by the swap content
    const formSubmit = byPath.get("src/hooks/public/useFormSubmit.ts");
    expect(formSubmit).toBeDefined();
    expect(formSubmit?.content).toContain(
      `export const useFormSubmit = "static";`,
    );
    expect(formSubmit?.content).not.toContain("useFormSubmitStatic");

    const useMobile = byPath.get("src/hooks/public/use-mobile.tsx");
    expect(useMobile).toBeDefined();
    expect(useMobile?.content).toContain(`export const useMobile = "static";`);

    // Each swapped path should only appear once (original guarded out)
    expect(
      files.filter((f) => f.path === "src/hooks/public/useFormSubmit.ts")
        .length,
    ).toBe(1);
    expect(
      files.filter((f) => f.path === "src/hooks/public/use-mobile.tsx").length,
    ).toBe(1);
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

  it("skips missing assets without throwing", () => {
    expect(() => collectStaticAssets(root)).not.toThrow();
    expect(collectStaticAssets(root)).toEqual([]);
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
  it("returns [] when the shared registry file does not exist", () => {
    // No files written — server/shared/color-tokens.ts absent
    expect(collectSharedRegistryFiles(root)).toEqual([]);
  });

  it("collects color-tokens.ts from server/shared and emits it under src/shared/", () => {
    write("server/shared/color-tokens.ts", `export const tokens = { primary: "#fff" };`);

    const files = collectSharedRegistryFiles(root);

    expect(files).toHaveLength(1);
    expect(files[0]!.path).toBe("src/shared/color-tokens.ts");
    expect(files[0]!.encoding).toBe("utf8");
    expect(files[0]!.content).toContain("primary");
  });

  it("applies @shared/ → @/shared/ transform to the collected file content", () => {
    write(
      "server/shared/color-tokens.ts",
      `import { x } from "@shared/utils";\nexport const tokens = {};`,
    );

    const files = collectSharedRegistryFiles(root);

    expect(files[0]!.content).toContain('@/shared/utils');
    expect(files[0]!.content).not.toContain('@shared/utils');
  });
});

describe("collectPublicComponentFiles: COMPONENT_SWAP falls back to original when export variant absent", () => {
  it("reads original file when BlogSectionExport.tsx does not exist", () => {
    write(
      "src/components/public/sections/BlogSection.tsx",
      `export const BlogSection = () => null; // original`,
    );
    // BlogSectionExport.tsx intentionally NOT written

    const files = collectPublicComponentFiles(root);
    const blog = files.find((f) => f.path === "src/components/public/sections/BlogSection.tsx");

    expect(blog).toBeDefined();
    // Falls back to the original content
    expect(blog?.content).toContain("// original");
  });
});

describe("collectUIComponentFiles: sonner/calendar swap absent variants", () => {
  it("skips sonner.tsx when sonner-static.tsx does not exist", () => {
    write("src/components/ui/sonner.tsx", `export const Sonner = "live";`);
    // sonner-static.tsx intentionally NOT written

    const files = collectUIComponentFiles(root);
    const paths = files.map((f) => f.path);

    // When the static swap is absent the sonner.tsx entry is skipped entirely
    expect(paths).not.toContain("src/components/ui/sonner.tsx");
  });

  it("skips calendar.tsx when calendar-export.tsx does not exist", () => {
    write("src/components/ui/calendar.tsx", `export const Calendar = "live";`);
    // calendar-export.tsx intentionally NOT written

    const files = collectUIComponentFiles(root);
    const paths = files.map((f) => f.path);

    expect(paths).not.toContain("src/components/ui/calendar.tsx");
  });
});

describe("collectHookFiles: swap files absent", () => {
  it("excludes useFormSubmit entirely when export-swap source does not exist", () => {
    write(
      "src/hooks/public/useFormSubmit.ts",
      `export const useFormSubmit = "live";`,
    );
    // useFormSubmitStatic.ts intentionally NOT written

    const files = collectHookFiles(root);
    const paths = files.map((f) => f.path);

    // The live version is guarded out (skipped), and the static swap doesn't
    // exist, so the path must be absent.
    expect(paths).not.toContain("src/hooks/public/useFormSubmit.ts");
  });

  it("excludes use-mobile entirely when export-swap source does not exist", () => {
    write("src/hooks/public/use-mobile.tsx", `export const useMobile = "live";`);
    // use-mobile-static.tsx intentionally NOT written

    const files = collectHookFiles(root);
    const paths = files.map((f) => f.path);

    expect(paths).not.toContain("src/hooks/public/use-mobile.tsx");
  });
});
