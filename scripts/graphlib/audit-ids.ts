/**
 * audit-ids — audit finding IDs stay in commit and PR text, out of code, tests and current docs.
 * Checked by `npm run graph:check` (and so on every pull request), next to removed-vocabulary.
 *
 * Why: each audit round numbers its findings from 1 again (one security ID named three different
 * fixes across rounds), so an ID in a comment, a test name or a prompt does not say which finding
 * it means, and the report it points to lives in `docs/history/`. A one-line reason does not go
 * stale that way. History stays where it belongs: `docs/history/**` and the size-budget log are
 * not scanned, and neither are SQL migrations (applied history that must not change).
 *
 * Scanned (`scanAuditIds`): the current prose removed-vocabulary reads, plus every `.ts/.tsx/.mjs`
 * file under `src/`, `server/` and `scripts/` — tests included (test names and headers are read as
 * documentation), `scripts/archive/**` excluded.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { isTestSource, proseFiles, sourceFiles, walk } from "./removed-vocabulary.ts";

/** The finding-ID families of the re-audit lanes (numbered per round, so reused). */
export const AUDIT_ID = /\b(?:SEC-PUB|SEC-APP|DEAD-HYG|TEST-REGR|ARCH-SCHED|APP-CONSIST)-\d+\b/g;

/** The guard's own test has to spell IDs out. */
const SELF_TEST = "scripts/graphlib/__tests__/wording-guards.test.ts";

export interface AuditIdHit {
  file: string;
  line: number;
  id: string;
  text: string;
}

export function findAuditIds(file: string, text: string): AuditIdHit[] {
  const hits: AuditIdHit[] = [];
  for (const [i, line] of text.split("\n").entries()) {
    for (const m of line.matchAll(AUDIT_ID)) {
      hits.push({ file, line: i + 1, id: m[0], text: line.trim().slice(0, 160) });
    }
  }
  return hits;
}

function testSourceFiles(root: string): string[] {
  return ["src", "server", "scripts"].flatMap((dir) =>
    walk(root, dir, (rel) => /\.(?:ts|tsx|mjs)$/.test(rel) && isTestSource(rel) && !rel.startsWith("scripts/archive/")),
  );
}

/** Scan the repository at `root`; an empty array means no audit ID is left outside history. */
export function scanAuditIds(root: string): AuditIdHit[] {
  const files = [...proseFiles(root), ...sourceFiles(root), ...testSourceFiles(root)].filter((f) => f !== SELF_TEST);
  return files.flatMap((f) => findAuditIds(f, readFileSync(path.join(root, f), "utf8")));
}

export function formatAuditIdHit(h: AuditIdHit): string {
  return `${h.file}:${String(h.line)}: audit ID ${h.id}: IDs are reused across audit rounds; say the reason instead (keep the ID in the commit/PR text) — ${h.text}`;
}
