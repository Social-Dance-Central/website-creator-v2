// @vitest-environment node
/**
 * @file ci-drift-list.test.ts
 * @description The PR "Drift guards" step in `.github/workflows/ci.yml` lists, by hand, the cheap
 * tests that compare one copy of a fact with its mirror. Nothing forced a new parity test onto that
 * list, so a guard could exist and never run on a pull request. This fails when a `*parity*.test.*`
 * file is neither in the list nor in the explicit exemptions below (with the reason), and when the
 * list names a file that does not exist. A mirror guard is not always named `*parity*` (the
 * exported server.js copies of `limiterKey` and `isMissingValue` were checked by tests named
 * otherwise and ran only after merge), so any test that reads or evaluates the exported server.js
 * (`templates/server/*.mjs` or the assembled program) must ALSO be listed or exempt with a reason.
 * The AGENTS.md "Mirror contracts" table is checked both ways: every test a row names is listed
 * (or exempt), and every listed test is named by a row (or `LISTED_NOT_A_ROW` says why). A line of
 * the step that is not a test path fails, so a flag or comment cannot silently end the list early.
 * Pure file reader, no network.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const ci = readFileSync(join(root, ".github", "workflows", "ci.yml"), "utf8");
const agents = readFileSync(join(root, "AGENTS.md"), "utf8");

/** Parity tests deliberately NOT in the PR step: they render components (slower, jsdom), so they run in the full suite on push. */
const EXEMPT: Record<string, string> = {
  "src/components/public/__tests__/cta-parity.test.tsx": "renders sections (jsdom); runs in the full suite",
  "src/components/public/__tests__/cta-hero-parity.test.tsx": "renders the hero (jsdom); runs in the full suite",
};

/**
 * Tests that read the exported server.js but are NOT mirror guards (they test the template's own
 * behaviour or the generator), so they stay out of the PR step. A test that compares a server.js
 * copy with its TypeScript original is a mirror guard: name it `*.parity.test.ts` and list it.
 */
const SERVER_TEMPLATE_EXEMPT: Record<string, string> = {
  "server/worker/templates/__tests__/express-server.runtime.test.ts": "boots the assembled server (behaviour, not a mirror)",
  "server/worker/templates/__tests__/server-template.test.ts": "unit tests of the template assembler",
  "server/worker/templates/__tests__/scaffold.test.ts": "unit tests of the project generator",
  "server/worker/templates/__tests__/app-backend-health.test.ts": "behaviour of the health block",
  "server/worker/templates/__tests__/app-push.test.ts": "behaviour of the push block",
  "server/worker/templates/__tests__/tickets.test.ts": "behaviour of the ticket store block",
  "server/worker/templates/__tests__/wristband-profile.test.ts": "behaviour of the profile route (its id-rule mirror is in wristband-id.sql-parity)",
  "server/worker/services/__tests__/app-plugins-export.characterization.test.ts": "characterization matrix of the generator",
};

/** A test that reads or evaluates the exported server.js (a template module or the assembled program). */
const READS_SERVER_TEMPLATE = /templates\/server\/[\w-]+\.mjs|EXPRESS_SERVER_TEMPLATE|generateServerJs|assembleServerTemplate|SERVER_TEMPLATE_PARTS/;

/** The files of the `Drift guards` step's `npx vitest run` command. */
function driftList(): string[] {
  const start = ci.indexOf("name: Drift guards");
  expect(start, "ci.yml has a 'Drift guards' step").toBeGreaterThan(-1);
  const rest = ci.slice(start);
  const from = rest.indexOf("npx vitest run\n");
  expect(from, "the Drift guards step runs `npx vitest run <files>`").toBeGreaterThan(-1);
  const files: string[] = [];
  for (const line of rest.slice(from + "npx vitest run\n".length).split("\n")) {
    const text = line.trim();
    // The folded `run: >` block ends at the next step, comment or blank line.
    if (text === "" || text.startsWith("- ") || text.startsWith("#")) break;
    expect(text, "every line of the Drift guards run block is one test path").toMatch(/^[\w./-]+\.test\.tsx?$/);
    files.push(text);
  }
  return files;
}

/**
 * Drift-list tests that are not a mirror contract, so no AGENTS row names them. Everything else on
 * the list is a mirror guard and must have its row.
 */
const LISTED_NOT_A_ROW: Record<string, string> = {
  "server/worker/services/__tests__/export-import-resolution.test.ts": "every import the export ships resolves (no second copy to compare)",
  "scripts/__tests__/supabase-readme-current.test.ts": "the migration README names the migration owning each function (docs currency, not a mirror)",
};

/** The test files named in the third column ("Parity test") of the AGENTS mirror table, as repo paths. */
function mirrorTableTests(): string[] {
  const start = agents.indexOf("## Mirror contracts");
  expect(start, "AGENTS.md has a Mirror contracts section").toBeGreaterThan(-1);
  const section = agents.slice(start, agents.indexOf("\n## ", start + 1));
  const byBasename = new Map<string, string[]>();
  for (const file of testFiles()) {
    const base = file.slice(file.lastIndexOf("/") + 1);
    byBasename.set(base, [...(byBasename.get(base) ?? []), file]);
  }
  const named: string[] = [];
  for (const row of section.split("\n").filter((line) => line.startsWith("| ") && !line.startsWith("| Contract") && !line.startsWith("|---"))) {
    const cells = row.split(" | ");
    const testCell = cells[cells.length - 1] ?? "";
    for (const m of testCell.matchAll(/`([^`]*\.test\.tsx?)`/g)) {
      const ref = m[1] ?? "";
      const candidates = ref.includes("/") ? [ref] : (byBasename.get(ref) ?? []);
      expect(candidates, `AGENTS mirror table names ${ref}: exactly one test file`).toHaveLength(1);
      if (candidates[0]) named.push(candidates[0]);
    }
  }
  return [...new Set(named)].sort();
}

function testFiles(): string[] {
  const found: string[] = [];
  for (const dir of ["src", "server", "scripts"]) {
    for (const entry of readdirSync(join(root, dir), { recursive: true })) {
      const path = `${dir}/${String(entry)}`.split("\\").join("/");
      if (/\.test\.tsx?$/.test(path) && !path.includes("node_modules")) found.push(path);
    }
  }
  return found.sort();
}

function parityTests(): string[] {
  return testFiles().filter((path) => /parity[^/]*\.test\.tsx?$/.test(path));
}

function serverTemplateReaders(): string[] {
  return testFiles().filter((path) => READS_SERVER_TEMPLATE.test(readFileSync(join(root, path), "utf8")));
}

describe("ci.yml drift guard list", () => {
  it("lists only files that exist", () => {
    const missing = driftList().filter((file) => !existsSync(join(root, file)));
    expect(missing).toEqual([]);
  });

  it("lists every *parity* test (or the exemption says why not)", () => {
    const listed = new Set(driftList());
    const unlisted = parityTests().filter((file) => !listed.has(file) && !(file in EXEMPT));
    expect(unlisted, "add these to the Drift guards step in .github/workflows/ci.yml (or EXEMPT with a reason)").toEqual([]);
  });

  it("exempts only parity tests that exist and are not listed", () => {
    const listed = new Set(driftList());
    for (const file of Object.keys(EXEMPT)) {
      expect(existsSync(join(root, file)), `${file} exists`).toBe(true);
      expect(listed.has(file), `${file} is exempt but listed`).toBe(false);
    }
  });

  it("lists every test that reads the exported server.js (or SERVER_TEMPLATE_EXEMPT says why not)", () => {
    const listed = new Set(driftList());
    const unlisted = serverTemplateReaders().filter(
      (file) => !listed.has(file) && !(file in EXEMPT) && !(file in SERVER_TEMPLATE_EXEMPT),
    );
    expect(
      unlisted,
      "a test that compares a server.js copy with its original is a mirror guard: name it *.parity.test.ts and add it to the Drift guards step (or exempt it with a reason)",
    ).toEqual([]);
  });

  it("every test the AGENTS mirror table names runs on pull requests (or is exempt with a reason)", () => {
    const listed = new Set(driftList());
    const unlisted = mirrorTableTests().filter(
      (file) => !listed.has(file) && !(file in EXEMPT) && !(file in SERVER_TEMPLATE_EXEMPT),
    );
    expect(unlisted, "add these to the Drift guards step (or exempt them with a reason)").toEqual([]);
  });

  it("every listed test has its AGENTS mirror-table row (or LISTED_NOT_A_ROW says why not)", () => {
    const inTable = new Set(mirrorTableTests());
    const rowless = driftList().filter((file) => !inTable.has(file) && !(file in LISTED_NOT_A_ROW));
    expect(rowless, "add a row to the Mirror contracts table in AGENTS.md naming these tests").toEqual([]);
    for (const file of Object.keys(LISTED_NOT_A_ROW)) {
      expect(driftList(), `${file} is in LISTED_NOT_A_ROW but not listed`).toContain(file);
      expect(inTable.has(file), `${file} is in LISTED_NOT_A_ROW but a row names it`).toBe(false);
    }
  });

  it("the Drift guards step runs on pull requests", () => {
    const step = ci.slice(ci.indexOf("name: Drift guards"));
    const header = step.slice(0, step.indexOf("run:"));
    expect(header, "no `if:` may skip the drift guards").not.toMatch(/\bif:/);
    const job = ci.slice(0, ci.indexOf("name: Drift guards"));
    const jobStart = job.lastIndexOf("\n  checks:");
    expect(jobStart, "the Drift guards step is in the PR `checks` job").toBeGreaterThan(-1);
  });

  it("exempts only server.js readers that exist, still read it and are not listed", () => {
    const listed = new Set(driftList());
    const readers = new Set(serverTemplateReaders());
    for (const file of Object.keys(SERVER_TEMPLATE_EXEMPT)) {
      expect(readers.has(file), `${file} is exempt but no longer reads the server template`).toBe(true);
      expect(listed.has(file), `${file} is exempt but listed`).toBe(false);
    }
  });
});
