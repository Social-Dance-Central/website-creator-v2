// @vitest-environment node
/**
 * @file admin-only-fields-sql-parity.test.ts
 * @description The admin-only page settings are enforced at two layers: the collab
 * Y.Doc observer (ADMIN_ONLY_PAGE_FIELDS, admin-only-fields.ts) and the
 * `protect_page_settings_admin_fields` trigger on `page_settings` (SEC-PUB-1). This
 * reads the migrations as text (no database needed), takes the LATEST definition
 * of that trigger function and requires its key list to equal
 * ADMIN_ONLY_PAGE_FIELDS — a key added on one side only fails here.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { ADMIN_ONLY_PAGE_FIELDS } from "../admin-only-fields.js";

const MIGRATIONS_DIR = resolve(import.meta.dirname, "../../../supabase/migrations");
const FUNCTION_RE = /CREATE OR REPLACE FUNCTION public\.protect_page_settings_admin_fields\(\)[\s\S]*?\$\$;/g;
const KEYS_RE = /admin_only_keys CONSTANT text\[\] := ARRAY\[([^\]]*)\]/;

/** Key list of the latest migration that (re)defines the trigger function. */
function latestTriggerKeys(): { file: string; keys: string[] } {
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
  let latest: { file: string; keys: string[] } | null = null;
  for (const file of files) {
    // Drop `--` comments so commented-out SQL never counts.
    const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8").replace(/--[^\n]*/g, "");
    for (const definition of sql.match(FUNCTION_RE) ?? []) {
      const body = KEYS_RE.exec(definition);
      if (!body) throw new Error(`${file}: protect_page_settings_admin_fields has no admin_only_keys array`);
      latest = { file, keys: [...body[1]!.matchAll(/'([^']*)'/g)].map((m) => m[1]!) };
    }
  }
  if (!latest) throw new Error("no migration defines public.protect_page_settings_admin_fields()");
  return latest;
}

describe("admin-only page fields: collab guard ↔ page_settings trigger parity", () => {
  it("the trigger guards exactly ADMIN_ONLY_PAGE_FIELDS", () => {
    const { file, keys } = latestTriggerKeys();
    expect(new Set(keys).size, `${file} lists a key twice`).toBe(keys.length);
    expect([...keys].sort(), file).toEqual([...ADMIN_ONLY_PAGE_FIELDS].sort());
  });
});
