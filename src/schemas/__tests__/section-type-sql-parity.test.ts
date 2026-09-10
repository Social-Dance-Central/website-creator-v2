/**
 * @file section-type-sql-parity.test.ts
 * @description Guard that every value a zod enum can emit also exists in the
 * matching PostgreSQL enum declared under supabase/migrations.
 *
 * `save_full_page` casts the incoming JSON straight to the SQL enums
 * (`::section_type_v2`, `::section_layout_v2`, `::hero_layout_type`). A value the
 * editor can produce but the SQL enum does not know about therefore does not
 * degrade gracefully — the whole save aborts with
 * `22P02 invalid input value for enum ...`. That is exactly how the `empty`
 * section type shipped broken: it was added to `sectionTypeSchema` and the Add
 * Section dialog, but only `hero` and `metadata` ever got ADD VALUE migrations.
 *
 * This test reads the migrations as text (no database required) and replays the
 * enum DDL: `CREATE TYPE x AS ENUM (...)` seeds the set, every subsequent
 * `ALTER TYPE x ADD VALUE ...` extends it. The assertion is one-directional —
 * zod ⊆ SQL. The SQL side is deliberately allowed to hold extra values (e.g. the
 * retired `gallery` section type, which stays in the enum because rows may still
 * reference it).
 */
import { describe, expect, it } from "vitest";
import type { z } from "zod";

import { pageSchema } from "@/schemas/page";
import { sectionLayoutSchema, sectionTypeSchema } from "@/schemas/section";

/** Raw text of every migration, keyed by path. Loaded through Vite's glob
 *  import (not `node:fs`) so this test needs no `@types/node` in the app
 *  tsconfig and still fails loudly if the migrations directory moves. */
const MIGRATION_SOURCES = import.meta.glob("../../../supabase/migrations/*.sql", {
  query: "?raw",
  import: "default",
  eager: true,
});

// The patterns below run against whitespace-NORMALIZED SQL (see `normalizeSql`),
// so they can match single literal spaces instead of `\s+` runs — which keeps
// them linear-time (no ambiguous adjacent quantifiers to backtrack over).
/** `CREATE TYPE <name> AS ENUM ('a', 'b', ...)` — body captured for splitting. */
const CREATE_TYPE_RE = /CREATE TYPE ([A-Za-z_]\w*) AS ENUM ?\(([^)]*)\)/gi;
/** `ALTER TYPE <name> ADD VALUE [IF NOT EXISTS] 'x'` */
const ADD_VALUE_RE = /ALTER TYPE ([A-Za-z_]\w*) ADD VALUE (?:IF NOT EXISTS )?'([^']*)'/gi;

/**
 * Drop `--` line comments (so commented-out DDL never counts as real DDL) and
 * collapse every whitespace run to a single space (so multi-line statements
 * match the single-space patterns above).
 */
function normalizeSql(sql: string): string {
  return sql.replace(/--[^\n]*/g, "").replace(/\s+/g, " ");
}

/**
 * Replay the enum DDL of every migration, in filename (= chronological) order,
 * into `enum name -> ordered set of values`.
 */
function readSqlEnums(): Map<string, Set<string>> {
  const files = Object.keys(MIGRATION_SOURCES).sort();
  const enums = new Map<string, Set<string>>();

  for (const file of files) {
    const sql = normalizeSql(MIGRATION_SOURCES[file]!);

    for (const match of sql.matchAll(CREATE_TYPE_RE)) {
      const name = match[1]!.toLowerCase();
      const values = [...match[2]!.matchAll(/'([^']*)'/g)].map((m) => m[1]!);
      enums.set(name, new Set(values));
    }

    for (const match of sql.matchAll(ADD_VALUE_RE)) {
      const name = match[1]!.toLowerCase();
      const existing = enums.get(name);
      // ADD VALUE on a type this repo never CREATEs would be a migration bug;
      // surface it as a new set rather than silently dropping the value.
      if (existing) existing.add(match[2]!);
      else enums.set(name, new Set([match[2]!]));
    }
  }

  return enums;
}

const SQL_ENUMS = readSqlEnums();

/** Zod enum ↔ SQL enum pairs that `save_full_page` casts across. */
const PARITY_CASES: Array<{ label: string; sqlEnum: string; options: readonly string[] }> = [
  {
    label: "sectionTypeSchema",
    sqlEnum: "section_type_v2",
    options: sectionTypeSchema.options,
  },
  {
    label: "sectionLayoutSchema",
    sqlEnum: "section_layout_v2",
    options: sectionLayoutSchema.options,
  },
  {
    label: "pageSchema.shape.hero_layout",
    sqlEnum: "hero_layout_type",
    // `hero_layout` is `z.enum([...]).optional()` — unwrap the optional.
    options: (pageSchema.shape.hero_layout.unwrap() as z.ZodEnum<[string, ...string[]]>).options,
  },
];

describe("zod enums are covered by the SQL enums save_full_page casts to", () => {
  it("parses enum DDL out of the migrations", () => {
    expect(Object.keys(MIGRATION_SOURCES).length).toBeGreaterThan(10);

    // Sanity: if the parser silently stops matching, every parity test below
    // would still pass on empty sets. Assert the fixture is real.
    expect(SQL_ENUMS.get("section_type_v2")?.size).toBeGreaterThan(20);
    expect(SQL_ENUMS.get("section_layout_v2")?.size).toBeGreaterThan(3);
    expect(SQL_ENUMS.get("hero_layout_type")?.size).toBe(6);
  });

  it.each(PARITY_CASES)("$label ⊆ $sqlEnum", ({ sqlEnum, options }) => {
    const sqlValues = SQL_ENUMS.get(sqlEnum);
    expect(sqlValues, `SQL enum ${sqlEnum} not found in supabase/migrations`).toBeDefined();

    const missing = options.filter((value) => !sqlValues!.has(value));
    expect(
      missing,
      `Add a migration with ALTER TYPE ${sqlEnum} ADD VALUE IF NOT EXISTS '<value>' for: ${missing.join(", ")}`,
    ).toEqual([]);
  });

  it("covers 'empty', the section type that was missing from section_type_v2", () => {
    expect(SQL_ENUMS.get("section_type_v2")?.has("empty")).toBe(true);
  });
});
