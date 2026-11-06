/**
 * @file page-route-sql-parity.test.ts
 * @description Guard that the page-route rules the editor enforces
 * (`src/lib/slug.ts`) are the SAME rules the database trigger
 * `validate_page_navigation` raises for. The trigger runs at commit of every
 * `save_full_page_service` call over all sections of the page, so any drift means the
 * editor accepts a page the database then rejects wholesale (the Bachata Sphere
 * incident: two draft pages with no URL blocked every save of the site).
 *
 * Reads the migrations as text (no database required), picks the NEWEST file that
 * (re)defines the function, and asserts the slug regex, the reserved list and the
 * depth cap appear verbatim in its body. Rules and rationale:
 * docs/page-routing-rules.md.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { MAX_PAGE_DEPTH, NEW_ONLY_RESERVED_SLUGS, PAGE_SLUG_PATTERN, RESERVED_SLUGS } from "@/lib/slug";

const MIGRATION_SOURCES = import.meta.glob("../../../supabase/migrations/*.sql", {
  query: "?raw",
  import: "default",
  eager: true,
});

function newestTriggerDefinition(): { file: string; sql: string } {
  const files = Object.keys(MIGRATION_SOURCES)
    // Must be an actual definition, not a mere reference (e.g. a later
    // `REVOKE ALL ON FUNCTION public.validate_page_navigation()` in an
    // authz-hardening migration), or the newest *definition* is mis-detected.
    .filter((f) => /CREATE (?:OR REPLACE )?FUNCTION public\.validate_page_navigation\(\)/.test(MIGRATION_SOURCES[f]!))
    .sort();
  const file = files.at(-1);
  if (!file) throw new Error("No migration defines validate_page_navigation()");
  return { file, sql: MIGRATION_SOURCES[file]!.replace(/^\s*--[^\n]*/gm, "") };
}

describe("page-route rules: editor ⇔ database trigger parity", () => {
  const { file, sql } = newestTriggerDefinition();

  it("finds the trigger definition in the migrations", () => {
    expect(file).toMatch(/supabase\/migrations\/\d{14}_.+\.sql$/);
  });

  it("uses the same slug format regex, verbatim", () => {
    expect(sql).toContain(`'${PAGE_SLUG_PATTERN.source}'`);
  });

  it("reserves exactly the same slugs, in the same order", () => {
    const list = RESERVED_SLUGS.map((s) => `'${s}'`).join(",");
    expect(sql).toContain(`IN (${list})`);
  });

  it("rejects the new-only reserved slugs only when a section newly claims them", () => {
    const list = NEW_ONLY_RESERVED_SLUGS.map((s) => `'${s}'`).join(",");
    // A row-level check on the firing row, with the old row consulted on UPDATE ...
    expect(sql).toContain(`COALESCE(NEW.design->>'page_slug','') IN (${list})`);
    expect(sql).toContain(`COALESCE(OLD.design->>'page_slug','') IN (${list})`);
    expect(sql).toMatch(/IF TG_OP = 'UPDATE' THEN/);
    // ... and never part of the whole-page reserved list (that would reject every save of an existing page).
    const reservedList = RESERVED_SLUGS.map((s) => `'${s}'`).join(",");
    for (const slug of NEW_ONLY_RESERVED_SLUGS) expect(reservedList).not.toContain(`'${slug}'`);
    expect(sql).not.toContain(`IN (${reservedList},${list})`);
  });

  it("caps nesting at the same depth", () => {
    // The trigger counts parent hops and raises once they exceed MAX_PAGE_DEPTH - 1.
    expect(sql).toContain(`depth > ${String(MAX_PAGE_DEPTH - 1)}`);
  });

  it("treats an empty slug as a draft page, not an error", () => {
    // The slug rule must only fire for a NON-empty slug (draft pages have none).
    expect(sql).toMatch(/slug\s*<>\s*''/);
    // …and the uniqueness check must leave empty/missing slugs out entirely.
    expect(sql).toContain("NULLIF(trim(design->>'page_slug'),'') IS NOT NULL");
  });
});

describe("page-route rules: editor ⇔ reminder plan parity (DEAD-HYG-2)", () => {
  // server/shared/reminder-plan.ts cannot import src/, so it keeps its own copy of the
  // slug rule: a reminder deep-links to a page only when the slug passes it.
  it("the reminder plan's PAGE_SLUG_RE is PAGE_SLUG_PATTERN verbatim", () => {
    const source = readFileSync(join(process.cwd(), "server/shared/reminder-plan.ts"), "utf8");
    const copy = /const PAGE_SLUG_RE = \/(.+)\/;/.exec(source)?.[1];
    expect(copy, "reminder-plan.ts declares PAGE_SLUG_RE").toBeTruthy();
    expect(copy).toBe(PAGE_SLUG_PATTERN.source);
  });
});
