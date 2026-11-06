// @vitest-environment node
/**
 * @file clone-page-strip-sql-parity.test.ts
 * @description `clone_page()` copies `page_settings.settings` but strips the festival app backend's
 * keys: a clone is a new page and must be connected to its own backend (SEC-PUB-14; and
 * `app_published_url` is the only origin the organizer token is sent to). The strip list is a
 * hand-written array in SQL, so this reads the migrations as text (no database needed), takes the
 * LATEST definition of `clone_page(uuid)` and requires its list to equal the admin-only keys that
 * are neither the app switch, the install-banner setting nor a plugin switch (those describe the
 * app, not the backend it talks to). A backend key added to ADMIN_ONLY_PAGE_FIELDS without a new
 * clone_page migration fails here.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_PLUGIN_FIELDS } from "../../shared/app-plugins.js";
import { ADMIN_ONLY_PAGE_FIELDS } from "../admin-only-fields.js";

const MIGRATIONS_DIR = resolve(import.meta.dirname, "../../../supabase/migrations");
const CLONE_RE = /CREATE OR REPLACE FUNCTION public\.clone_page\(p_source_page_id uuid\)[\s\S]*?\$\$;/g;
const STRIP_RE = /settings - ARRAY\[([^\]]*)\]/;

/** The strip list of the latest migration that (re)defines clone_page(uuid). */
function latestStripList(): { file: string; keys: string[] } {
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith(".sql")).sort();
  let latest: { file: string; keys: string[] } | null = null;
  for (const file of files) {
    // Drop `--` comments so commented-out SQL never counts.
    const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8").replace(/--[^\n]*/g, "");
    for (const definition of sql.match(CLONE_RE) ?? []) {
      const strip = STRIP_RE.exec(definition);
      latest = { file, keys: strip ? [...strip[1]!.matchAll(/'([^']*)'/g)].map((m) => m[1]!) : [] };
    }
  }
  if (!latest) throw new Error("no migration defines public.clone_page(uuid)");
  return latest;
}

describe("clone_page strip list ↔ admin-only backend keys", () => {
  it("strips exactly the admin-only app backend keys", () => {
    const { file, keys } = latestStripList();
    const appSwitches = new Set<string>(["app_mode", "app_install_banner", ...APP_PLUGIN_FIELDS]);
    const backendKeys = [...ADMIN_ONLY_PAGE_FIELDS].filter((key) => !appSwitches.has(key));
    expect(new Set(keys).size, `${file} lists a key twice`).toBe(keys.length);
    expect(backendKeys.length, "the backend key set is not empty").toBeGreaterThan(0);
    expect([...keys].sort(), file).toEqual(backendKeys.sort());
  });
});
