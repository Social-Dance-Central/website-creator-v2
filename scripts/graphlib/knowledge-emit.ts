/** Read semantic inputs and apply or check the pure knowledge compilation plan. */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { ROOT } from "./structural.ts";
import type { StructuralResult } from "./structural.ts";
import type { ScanResult } from "./types.ts";
import { KNOWLEDGE_DIR_REL, PROMPTS_DIR_REL } from "./prompts.ts";
import { compileKnowledge } from "./knowledge-compile.ts";
import type { BuildOptions, BuildOutcome, KnowledgeInputs } from "./knowledge-compile.ts";
import { syncArtifacts } from "./artifact-io.ts";

/** Snapshot only the inputs maintained by agents; generated graph parts are outputs. */
export function readKnowledgeInputs(root = ROOT): KnowledgeInputs {
  const files = new Map<string, string>();
  const promptsAbs = path.join(root, PROMPTS_DIR_REL);
  if (existsSync(promptsAbs)) {
    for (const entry of readdirSync(promptsAbs, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".prompt.md")) continue;
      const abs = path.join(entry.parentPath, entry.name);
      files.set(path.relative(root, abs).split(path.sep).join("/"), readFileSync(abs, "utf8"));
    }
  }
  const ratchetPath = `${KNOWLEDGE_DIR_REL}/ratchet.json`;
  if (existsSync(path.join(root, ratchetPath))) {
    files.set(ratchetPath, readFileSync(path.join(root, ratchetPath), "utf8"));
  }
  return { files };
}

/** Build writes artifacts; check compares the same plan without mutating any file. */
export function buildKnowledge(
  structural: StructuralResult,
  scan: ScanResult,
  opts: BuildOptions & { check?: boolean },
): BuildOutcome & { differences: string[] } {
  const { artifacts, deletions, outcome } = compileKnowledge(structural, scan, opts, readKnowledgeInputs());
  const differences = syncArtifacts(ROOT, artifacts, deletions, opts.check ?? false);
  return { ...outcome, differences };
}
