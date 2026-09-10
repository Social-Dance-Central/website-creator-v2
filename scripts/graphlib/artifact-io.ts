/** Apply deterministic generated artifacts, or report drift without writing. */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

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
    if (!check) rmSync(absolutePath);
  }
  return differences.sort();
}
