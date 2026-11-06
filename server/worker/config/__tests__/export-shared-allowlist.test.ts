// @vitest-environment node
/**
 * Guards the eslint public/export zone against drift from the export: the
 * `@shared/*` modules a public file may import (eslint.config.js) must be EXACTLY the
 * ones the export ships (EXPORT_MANIFEST.sharedRegistryFiles). A public file that
 * imports a module the export does not ship passes lint and only breaks the export
 * build; a shipped module missing from the allow-list is dead weight. AGENTS.md spells the
 * editor's list out in prose, so that copy is pinned to the eslint config here too.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ESLint } from "eslint";
import { EXPORT_MANIFEST } from "../export-manifest.js";

const ROOT = path.resolve(__dirname, "../../../..");

interface RestrictedPattern {
  group?: string[];
}

/** The `@shared/<name>` modules a file is allowed to import (the `!@shared/<name>` re-includes). */
async function allowedSharedModules(repoRelativeFile: string): Promise<string[]> {
  const eslint = new ESLint({ cwd: ROOT });
  const config = (await eslint.calculateConfigForFile(path.join(ROOT, repoRelativeFile))) as {
    rules?: Record<string, unknown>;
  };
  const rule = config.rules?.["no-restricted-imports"] as [unknown, { patterns?: RestrictedPattern[] }] | undefined;
  const patterns = rule?.[1]?.patterns ?? [];
  const sharedGroup = patterns.find((pattern) => pattern.group?.includes("@shared/*"));
  expect(sharedGroup, `${repoRelativeFile} has no @shared/* import rule`).toBeDefined();
  return (sharedGroup?.group ?? [])
    .filter((entry) => entry.startsWith("!@shared/"))
    .map((entry) => entry.slice("!@shared/".length))
    .sort();
}

const shippedModules = EXPORT_MANIFEST.sharedRegistryFiles.map((file) => file.replace(/\.ts$/, "")).sort();

describe("eslint @shared/* allow-lists vs the export manifest", () => {
  it.each([
    "src/lib/public/app-config.ts",
    "src/components/public/manage/ManageApp.tsx",
    "src/hooks/public/use-push-notifications.ts",
  ])("public zone (%s) allows exactly the shared modules the export ships", async (file) => {
    expect(await allowedSharedModules(file)).toEqual(shippedModules);
  });

  it("the editor (src/) allow-list is a superset of what the export ships", async () => {
    const editorModules = await allowedSharedModules("src/lib/editor/format.ts");
    expect(editorModules).toEqual(expect.arrayContaining(shippedModules));
  });

  it("AGENTS.md names exactly the editor's allow-list (EDITOR_SHARED_MODULES)", async () => {
    const agents = readFileSync(path.join(ROOT, "AGENTS.md"), "utf8");
    const start = agents.indexOf("(`EDITOR_SHARED_MODULES`: today");
    expect(start, "AGENTS.md lists EDITOR_SHARED_MODULES").toBeGreaterThan(-1);
    const prose = agents.slice(start, agents.indexOf(");", start));
    const named = [...prose.matchAll(/`([\w-]+)`/g)].map((m) => m[1]).filter((name) => name !== "EDITOR_SHARED_MODULES");
    expect(named.sort()).toEqual(await allowedSharedModules("src/lib/editor/format.ts"));
  });
});
