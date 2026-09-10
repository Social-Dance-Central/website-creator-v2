/** Apply deterministic generated artifacts, or report drift without writing. */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * Remove directories left empty by a deletion (git does not track them, but a stale
 * `…/__tests__/` shell in the prompt tree misleads anyone browsing the graph).
 * Stops at `root` and at the first non-empty directory.
 */
function pruneEmptyDirs(root: string, startDir: string): void {
  let dir = startDir;
  while (dir.startsWith(root) && dir !== root) {
    if (!existsSync(dir) || readdirSync(dir).length > 0) return;
    rmSync(dir, { recursive: false });
    dir = path.dirname(dir);
  }
}

export function syncArtifacts(
  root: string,
  artifacts: ReadonlyMap<string, string>,
  deletions: readonly string[] = [],
  check = false,
): string[] {
  const differences: string[] = [];
  for (const [relativePath, content] of [...artifacts].sort(([a], [b]) => a.localeCompare(b))) {
    const absolutePath = path.join(root, relativePath);
    if (existsSync(absolutePath) && readFileSync(absolutePath, "utf8") === content) continue;
    differences.push(relativePath);
    if (!check) {
      mkdirSync(path.dirname(absolutePath), { recursive: true });
      writeFileSync(absolutePath, content);
    }
  }
  for (const relativePath of [...deletions].sort()) {
    const absolutePath = path.join(root, relativePath);
    if (!existsSync(absolutePath)) continue;
    differences.push(relativePath);
    if (!check) {
      rmSync(absolutePath);
      pruneEmptyDirs(root, path.dirname(absolutePath));
    }
  }
  return differences.sort();
}
