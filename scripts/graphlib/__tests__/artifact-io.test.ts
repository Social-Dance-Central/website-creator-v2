// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { syncArtifacts } from "../artifact-io.ts";

const roots: string[] = [];
function root() {
  const directory = mkdtempSync(path.join(tmpdir(), "graph-artifacts-"));
  roots.push(directory);
  return directory;
}
afterEach(() => { roots.splice(0).forEach((directory) => { rmSync(directory, { recursive: true, force: true }); }); });

describe("artifact plans", () => {
  it("checks missing, changed, and orphaned artifacts without touching bytes or timestamps", () => {
    const directory = root();
    const changed = path.join(directory, "changed.md");
    writeFileSync(changed, "agent notes");
    writeFileSync(path.join(directory, "orphan.md"), "orphan notes");
    const before = statSync(changed).mtimeMs;
    const result = syncArtifacts(directory, new Map([
      ["changed.md", "updated"], ["new/nested.md", "new"],
    ]), ["orphan.md"], true);
    expect(result).toEqual(["changed.md", "new/nested.md", "orphan.md"]);
    expect(readFileSync(changed, "utf8")).toBe("agent notes");
    expect(statSync(changed).mtimeMs).toBe(before);
    expect(existsSync(path.join(directory, "orphan.md"))).toBe(true);
    expect(existsSync(path.join(directory, "new"))).toBe(false);
  });

  it("writes and deletes only planned artifacts, then reaches a byte-stable fixed point", () => {
    const directory = root();
    writeFileSync(path.join(directory, "old.md"), "old");
    writeFileSync(path.join(directory, "HANDOFF.md"), "maintained instructions");
    const artifacts = new Map([["nested/file.md", "generated"]]);
    expect(syncArtifacts(directory, artifacts, ["old.md"])).toEqual(["nested/file.md", "old.md"]);
    const before = statSync(path.join(directory, "nested/file.md")).mtimeMs;
    expect(syncArtifacts(directory, artifacts, ["old.md"])).toEqual([]);
    expect(syncArtifacts(directory, artifacts, ["old.md"], true)).toEqual([]);
    expect(statSync(path.join(directory, "nested/file.md")).mtimeMs).toBe(before);
    expect(readFileSync(path.join(directory, "HANDOFF.md"), "utf8")).toBe("maintained instructions");
  });
});
