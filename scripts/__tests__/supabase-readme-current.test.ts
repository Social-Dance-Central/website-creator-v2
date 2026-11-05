// @vitest-environment node
/**
 * @file supabase-readme-current.test.ts
 * @description Keeps `supabase/README.md` (the "which migration owns each function / policy / enum"
 * index agents are told to use) from silently going stale. A migration can add or redefine a
 * function without anyone touching the index; this guard checks two cheap signals: the
 * "Current as of" line names the newest file under `supabase/migrations/` (so whoever adds a
 * migration has to open the README in the same change), and every function a migration defines is
 * mentioned in the index. Pure file reader, no database.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const migrations = readdirSync(join(root, "supabase", "migrations"))
  .filter((f) => f.endsWith(".sql"))
  .sort();
const readme = readFileSync(join(root, "supabase", "README.md"), "utf8");

describe("supabase/README.md index", () => {
  it("names the newest migration and the current migration count", () => {
    const newest = migrations[migrations.length - 1];
    const match = /Current as of migration `([^`]+)` \((\d+) migrations\)/.exec(readme);
    expect(match, 'README needs a "Current as of migration `<file>` (<n> migrations)." line').not.toBeNull();
    expect(match?.[1]).toBe(newest);
    expect(Number(match?.[2])).toBe(migrations.length);
  });

  it("indexes every function a migration defines", () => {
    const defined = new Set<string>();
    for (const file of migrations) {
      const text = readFileSync(join(root, "supabase", "migrations", file), "utf8");
      for (const m of text.matchAll(/CREATE (?:OR REPLACE )?FUNCTION\s+(?:public\.)?([a-z_0-9]+)/g)) {
        defined.add(m[1] as string);
      }
    }
    const missing = [...defined].filter((name) => !readme.includes(`\`${name}\``));
    expect(missing).toEqual([]);
  });

  it("names the newest defining migration as each function's owner", () => {
    const newestDefiner = new Map<string, string>();
    for (const file of migrations) {
      const text = readFileSync(join(root, "supabase", "migrations", file), "utf8");
      for (const m of text.matchAll(/CREATE (?:OR REPLACE )?FUNCTION\s+(?:public\.)?([a-z_0-9]+)/g)) {
        newestDefiner.set(m[1] as string, file);
      }
    }
    const wrong: string[] = [];
    // Rows whose owner cell starts with a backticked file name; "DROPPED by ..." rows are skipped.
    for (const row of readme.matchAll(/^\| `([a-z_0-9]+)` \| `(\d{14}_[^`]+\.sql)` \|/gm)) {
      const [, name, owner] = row as unknown as [string, string, string];
      const expected = newestDefiner.get(name);
      if (expected && expected !== owner) wrong.push(`${name}: README says ${owner}, newest definer is ${expected}`);
    }
    expect(wrong).toEqual([]);
  });
});
