/**
 * `npm run verify`: every gate CI runs, locally, in one command, before a PR is opened or merged.
 *
 * CI runs `lint`, `knip`, `knip:prod` and the test suite on pushes to main only (owner-approved cost
 * policy, see AGENTS.md), so a PR can merge with any of them broken and only main goes red. This
 * runs those push-only gates plus the PR `checks` gates on this machine. It stops at the first
 * failure.
 *
 *   npm run verify          fast gates + tests affected vs origin/main (about 3-4 min)
 *   npm run verify -- --full  also the full suite, build, both size budgets and the security audit
 *
 * The drift-guard file list is read from the "Drift guards" step of .github/workflows/ci.yml, so this
 * script never keeps a second copy of it.
 */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const full = process.argv.includes("--full");

/** The test paths of the ci.yml "Drift guards" step (same parsing as scripts/__tests__/ci-drift-list.test.ts). */
function driftGuards() {
  const ci = readFileSync(".github/workflows/ci.yml", "utf8");
  const rest = ci.slice(ci.indexOf("name: Drift guards"));
  const from = rest.indexOf("npx vitest run\n");
  if (from < 0) throw new Error("ci.yml: Drift guards step not found");
  const files = [];
  for (const line of rest.slice(from + "npx vitest run\n".length).split("\n")) {
    const text = line.trim();
    if (text === "" || text.startsWith("- ") || text.startsWith("#")) break;
    files.push(text);
  }
  return files;
}

/** @type {[string, string[]][]} */
const steps = [
  ["typecheck", ["npm", "run", "typecheck"]],
  ["eslint", ["npm", "run", "lint"]],
  ["knip", ["npm", "run", "knip"]],
  ["knip:prod", ["npm", "run", "knip:prod"]],
  ["graph:check", ["npm", "run", "graph:check"]],
  ["supabase-app setup.sql fresh", ["node", "scripts/build-app-setup-sql.mjs", "--check"]],
  ["drift guards", ["npx", "vitest", "run", ...driftGuards()]],
  ["i18n:check", ["npm", "run", "i18n:check"]],
  full ? ["full test suite", ["npm", "test"]] : ["tests affected vs origin/main", ["npm", "run", "test:changed"]],
];
if (full) {
  steps.push(
    ["build", ["npm", "run", "build"]],
    ["size (editor)", ["npm", "run", "size"]],
    ["size (exported site)", ["npm", "run", "size:export"]],
    ["audit:security", ["npm", "run", "audit:security"]],
  );
}

for (const [i, [name, cmd]] of steps.entries()) {
  console.log(`\n▶ verify ${i + 1}/${steps.length}: ${name}`);
  const started = Date.now();
  const { status } = spawnSync(cmd[0], cmd.slice(1), { stdio: "inherit" });
  if (status !== 0) {
    console.error(`\n✖ verify: "${name}" failed (exit ${status}). Fix it before opening or merging the PR.`);
    process.exit(status ?? 1);
  }
  console.log(`✔ ${name} (${Math.round((Date.now() - started) / 1000)} s)`);
}
console.log(`\n✔ verify${full ? " --full" : ""}: all ${steps.length} gates passed`);
