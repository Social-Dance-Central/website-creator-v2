// @vitest-environment node
/**
 * The exported site's package.json (server/worker/export-package/package.json) mirrors the
 * editor's exact pins by hand, and only the editor's root package.json is ever bumped. A
 * package both declare must carry the SAME pin, unless it is listed below with the reason it
 * differs (DEAD-HYG-7). `overrides` are per dependency tree and not compared; `web-push` is
 * export-only. Pure file reader.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

interface Manifest {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

function pins(path: string): Record<string, string> {
  const manifest = JSON.parse(readFileSync(join(process.cwd(), path), "utf8")) as Manifest;
  return { ...manifest.dependencies, ...manifest.devDependencies };
}

/** Packages pinned differently on purpose, and the root pin that must match the export instead. */
const INTENTIONAL_DIFF: Record<string, { reason: string; rootAlias?: string }> = {
  express: {
    reason: "server.js is an Express 4 program; the editor runs Express 5. The root keeps the export's Express 4 as the express-4-export alias for the runtime tests",
    rootAlias: "express-4-export",
  },
  "@types/express": { reason: "types of the export's Express 4" },
};

describe("export package pins", () => {
  const root = pins("package.json");
  const exported = pins("server/worker/export-package/package.json");

  it("pins every package it shares with the editor to the editor's version", () => {
    const drift = Object.keys(exported)
      .filter((name) => name in root && !(name in INTENTIONAL_DIFF) && root[name] !== exported[name])
      .map((name) => `${name}: editor ${String(root[name])}, export ${String(exported[name])}`);
    expect(drift).toEqual([]);
  });

  it("lists only real differences, and the root alias tracks the export's pin", () => {
    for (const [name, { rootAlias }] of Object.entries(INTENTIONAL_DIFF)) {
      expect(exported[name], name).toBeDefined();
      expect(root[name], name).not.toBe(exported[name]);
      if (rootAlias) expect(root[rootAlias]).toBe(`npm:${name}@${String(exported[name])}`);
    }
  });
});
