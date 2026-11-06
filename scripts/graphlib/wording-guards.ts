/**
 * wording-guards — the checks `graph:check` runs over WORDING, which the freshness hash cannot see:
 *   - removed-vocabulary.ts: names and phrases of removed features;
 *   - path-references.ts: repo paths, file names and `@file` headers that do not exist;
 *   - audit-ids.ts: audit finding IDs outside history.
 * `checkFails` is the one exit decision of `scripts/graphify.ts`, kept here so it is unit-tested
 * (a regression there would silently switch every guard off on pull requests).
 */
import { formatAuditIdHit, scanAuditIds } from "./audit-ids.ts";
import { formatPathReferenceHit, scanPathReferences } from "./path-references.ts";
import { formatRemovedVocabularyHit, scanRemovedVocabulary } from "./removed-vocabulary.ts";

export interface WordingProblem {
  kind: "REMOVED VOCABULARY" | "MISSING PATH" | "AUDIT ID";
  message: string;
}

export function wordingProblems(root: string): WordingProblem[] {
  return [
    ...scanRemovedVocabulary(root).map((h) => ({ kind: "REMOVED VOCABULARY" as const, message: formatRemovedVocabularyHit(h) })),
    ...scanPathReferences(root).map((h) => ({ kind: "MISSING PATH" as const, message: formatPathReferenceHit(h) })),
    ...scanAuditIds(root).map((h) => ({ kind: "AUDIT ID" as const, message: formatAuditIdHit(h) })),
  ];
}

export interface CheckOutcome {
  check: boolean;
  errors: number;
  ratchetViolations: number;
  staleArtifacts: number;
  wordingProblems: number;
}

/** Build errors always fail; under `--check` so do ratchet, stale artifacts and every wording problem. */
export function checkFails(o: CheckOutcome): boolean {
  if (o.errors > 0) return true;
  return o.check && (o.ratchetViolations > 0 || o.staleArtifacts > 0 || o.wordingProblems > 0);
}
