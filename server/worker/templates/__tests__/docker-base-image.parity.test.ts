// @vitest-environment node
/**
 * The editor's `Dockerfile` and the exported site's Dockerfile
 * (server/worker/export-package/Dockerfile, read by scaffold.ts as `EXPORT_DOCKERFILE`) build on
 * the same Node base image. Dependabot's `docker` entry (.github/dependabot.yml) lists both
 * directories in one group, so one bump PR edits both; this test is the backstop for a hand
 * edit of only one of them (DEAD-HYG-19, SEC-PUB-4). Pure file reader.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXPORT_DOCKERFILE } from "../scaffold.js";

function baseImages(dockerfile: string): string[] {
  return [...dockerfile.matchAll(/^FROM\s+(\S+)/gm)].map((match) => match[1] ?? "");
}

describe("Docker base image parity", () => {
  it("builds the exported site on the editor's Node base image", () => {
    const editor = baseImages(readFileSync(join(process.cwd(), "Dockerfile"), "utf8"));
    const exported = baseImages(EXPORT_DOCKERFILE);
    expect(editor.length).toBeGreaterThan(0);
    expect(exported.length).toBeGreaterThan(0);
    // One image everywhere: every stage of both files names the same tag.
    expect(new Set([...editor, ...exported]).size).toBe(1);
    expect(editor[0]).toMatch(/^node:\d+\.\d+\.\d+-/);
  });

  it("ships the export Dockerfile from a real file that Dependabot bumps with the editor's (SEC-PUB-4)", () => {
    const file = readFileSync(join(process.cwd(), "server/worker/export-package/Dockerfile"), "utf8");
    expect(EXPORT_DOCKERFILE).toBe(file);
    const dependabot = readFileSync(join(process.cwd(), ".github/dependabot.yml"), "utf8");
    const docker = dependabot.slice(dependabot.indexOf("package-ecosystem: docker"));
    expect(docker).toMatch(/^\s+- \/$/m);
    expect(docker).toMatch(/^\s+- \/server\/worker\/export-package$/m);
  });
});
