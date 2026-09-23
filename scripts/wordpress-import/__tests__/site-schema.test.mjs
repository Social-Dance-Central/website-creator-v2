/**
 * Validates the assembled Terra Livre page against the REAL editor schemas, so a
 * section that would be quarantined (strict-parse failure) at editor load is caught
 * here. Rebuilds the page from model.json in-memory (no reliance on a checked-in
 * artifact).
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildSite } from "../build-site.mjs";
import { pageSchema } from "@/schemas/page";
import { sectionSchema } from "@/schemas/section";

const HERE = dirname(fileURLToPath(import.meta.url));
const MODEL = resolve(HERE, "../../../.context/terralivre/model.json");

describe("assembled Terra Livre page", () => {
  const model = JSON.parse(readFileSync(MODEL, "utf8"));
  const { page } = buildSite(model);

  it("passes the strict pageSchema (no field would be dropped at load)", () => {
    const res = pageSchema.safeParse(page);
    if (!res.success) {
      console.error(JSON.stringify(res.error.issues.slice(0, 20), null, 2));
    }
    expect(res.success).toBe(true);
  });

  it("every section passes the strict sectionSchema (none quarantined)", () => {
    const failures = [];
    for (const s of page.sections) {
      const res = sectionSchema.safeParse(s);
      if (!res.success) failures.push({ type: s.type, label: s.label, issues: res.error.issues });
    }
    if (failures.length) {
      console.error(`${failures.length} section(s) fail strict parse:`);
      console.error(JSON.stringify(failures.slice(0, 10), null, 2));
    }
    expect(failures).toHaveLength(0);
  });

  it("has a single Main page + one route per slug (no slug collisions)", () => {
    const slugs = page.sections.map((s) => s.page_slug).filter(Boolean);
    expect(new Set(slugs).size).toBe(slugs.length);
  });
});
