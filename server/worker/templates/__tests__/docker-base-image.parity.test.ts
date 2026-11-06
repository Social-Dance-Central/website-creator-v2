// @vitest-environment node
/**
 * The editor's `Dockerfile` and the exported site's Dockerfile (`EXPORT_DOCKERFILE`, a template
 * string in scaffold.ts) build on the same Node base image. Dependabot's `docker` entry
 * (.github/dependabot.yml) can only see the real `Dockerfile`, so its bump PR fails here until
 * the export template is bumped in the same PR (DEAD-HYG-19). Pure file reader.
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
});
