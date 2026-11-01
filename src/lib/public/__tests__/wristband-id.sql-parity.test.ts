import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { WRISTBAND_ALPHABET, WRISTBAND_ID_PATTERN } from "../wristband-id.ts";

/**
 * The wristband id alphabet is encoded in four places: the TS pattern, the SQL
 * CHECK constraints in the bundled app migrations (and the generated setup.sql),
 * and the exported server.js template. They must change together; this reads the
 * real files so a one-sided edit fails here instead of rejecting or accepting
 * ids differently in the browser, the database and the exported server.
 */
const root = path.resolve(import.meta.dirname, "../../../..");
const read = (rel: string) => readFileSync(path.join(root, rel), "utf8");

/** Every `~ '^[0-9A-...]{8}$'` (SQL) occurrence that looks like a wristband id pattern. */
function sqlPatterns(sql: string): string[] {
  return [...sql.matchAll(/~\s*'(\^\[0-9A-[^']*\{8\}\$)'/g)].map((m) => m[1] ?? "");
}
/** Every `/^[0-9A-...]{8}$/` (JS) regex literal that looks like a wristband id pattern. */
function jsPatterns(src: string): string[] {
  return [...src.matchAll(/\/(\^\[0-9A-[^/]*\{8\}\$)\//g)].map((m) => m[1] ?? "");
}

describe("wristband id pattern parity (TS, SQL, server template)", () => {
  const expected = WRISTBAND_ID_PATTERN.source;

  it("the TS pattern accepts the whole alphabet and rejects I, L, O, U", () => {
    for (const ch of WRISTBAND_ALPHABET) expect(WRISTBAND_ID_PATTERN.test(ch.repeat(8))).toBe(true);
    for (const ch of "ILOU") expect(WRISTBAND_ID_PATTERN.test(ch.repeat(8))).toBe(false);
  });

  it("every app migration that constrains a wristband id uses the TS pattern", () => {
    const dir = path.join(root, "supabase-app/migrations");
    const found = readdirSync(dir)
      .filter((f) => f.endsWith(".sql"))
      .flatMap((f) => sqlPatterns(read(`supabase-app/migrations/${f}`)).map((p) => ({ file: f, pattern: p })));
    // 0002 (attendees.wristband_id) and 0004 (wristband_codes.id) at minimum.
    const files = new Set(found.map((f) => f.file));
    expect(files.has("0002_attendees.sql")).toBe(true);
    expect(files.has("0004_wristband_codes.sql")).toBe(true);
    for (const f of found) expect({ file: f.file, pattern: f.pattern }).toEqual({ file: f.file, pattern: expected });
  });

  it("the generated setup.sql carries the same pattern as the migrations", () => {
    const patterns = sqlPatterns(read("supabase-app/setup.sql"));
    expect(patterns.length).toBeGreaterThanOrEqual(2);
    for (const p of patterns) expect(p).toBe(expected);
  });

  it("the exported server template validates ids with the same pattern and alphabet", () => {
    const src = read("server/worker/templates/server/wristband-profile.mjs");
    const patterns = jsPatterns(src);
    expect(patterns.length).toBeGreaterThanOrEqual(1);
    for (const p of patterns) expect(p).toBe(expected);
    expect(src).toContain(`const WRISTBAND_ALPHABET = "${WRISTBAND_ALPHABET}";`);
  });
});
