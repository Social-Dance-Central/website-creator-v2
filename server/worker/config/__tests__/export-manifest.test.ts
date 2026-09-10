// @vitest-environment node
import { describe, it, expect } from "vitest";
import { join, resolve } from "node:path";
import { existsSync } from "node:fs";

import { EXPORT_MANIFEST, assertManifestPaths, manifestPaths } from "../export-manifest.js";

const REPO_ROOT = resolve(import.meta.dirname, "../../../..");

describe("EXPORT_MANIFEST paths", () => {
  it("every explicit entry resolves against the REAL repository tree", () => {
    // Guards the registry against describing files that no longer (or never)
    // exist — the collector would otherwise skip them silently and publish a
    // customer site with a broken import.
    const missing = manifestPaths().filter((p) => !existsSync(join(REPO_ROOT, p)));
    expect(missing).toEqual([]);
    expect(() => { assertManifestPaths(REPO_ROOT); }).not.toThrow();
  });

  it("assertManifestPaths names every missing entry and throws", () => {
    const gone = new Set(["src/lib/colors.ts", "server/shared/color-tokens.ts"]);
    const exists = (p: string) => !gone.has(p.slice("/root/".length));

    expect(() => { assertManifestPaths("/root", exists); }).toThrow(
      /EXPORT_MANIFEST references files that do not exist[\s\S]*src\/lib\/colors\.ts[\s\S]*server\/shared\/color-tokens\.ts/,
    );
  });

  it("covers every manifest section", () => {
    const paths = manifestPaths();
    for (const asset of EXPORT_MANIFEST.staticAssets) expect(paths).toContain(asset.source);
    for (const lib of EXPORT_MANIFEST.rootLibFiles) expect(paths).toContain(lib);
    for (const schema of EXPORT_MANIFEST.rootSchemaFiles) expect(paths).toContain(schema);
    for (const shared of EXPORT_MANIFEST.sharedRegistryFiles) {
      expect(paths).toContain(`server/shared/${shared}`);
    }
  });
});
