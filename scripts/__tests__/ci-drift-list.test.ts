// @vitest-environment node
/**
 * @file ci-drift-list.test.ts
 * @description The PR "Drift guards" step in `.github/workflows/ci.yml` lists, by hand, the cheap
 * tests that compare one copy of a fact with its mirror. Nothing forced a new parity test onto that
 * list, so a guard could exist and never run on a pull request. This fails when a `*parity*.test.*`
 * file is neither in the list nor in the explicit exemptions below (with the reason), and when the
 * list names a file that does not exist. Pure file reader, no network.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const ci = readFileSync(join(root, ".github", "workflows", "ci.yml"), "utf8");

/** Parity tests deliberately NOT in the PR step: they render components (slower, jsdom), so they run in the full suite on push. */
const EXEMPT: Record<string, string> = {
  "src/components/public/__tests__/cta-parity.test.tsx": "renders sections (jsdom); runs in the full suite",
  "src/components/public/__tests__/cta-hero-parity.test.tsx": "renders the hero (jsdom); runs in the full suite",
};

/** The files of the `Drift guards` step's `npx vitest run` command. */
function driftList(): string[] {
  const start = ci.indexOf("name: Drift guards");
  expect(start, "ci.yml has a 'Drift guards' step").toBeGreaterThan(-1);
  const rest = ci.slice(start);
  const from = rest.indexOf("npx vitest run\n");
  expect(from, "the Drift guards step runs `npx vitest run <files>`").toBeGreaterThan(-1);
  const files: string[] = [];
  for (const line of rest.slice(from + "npx vitest run\n".length).split("\n")) {
    const file = line.trim();
    if (!/\.test\.tsx?$/.test(file)) break;
    files.push(file);
  }
  return files;
}

function parityTests(): string[] {
  const found: string[] = [];
  for (const dir of ["src", "server", "scripts"]) {
    for (const entry of readdirSync(join(root, dir), { recursive: true })) {
      const path = `${dir}/${String(entry)}`.split("\\").join("/");
      if (/parity[^/]*\.test\.tsx?$/.test(path) && !path.includes("node_modules")) found.push(path);
    }
  }
  return found.sort();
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
});
