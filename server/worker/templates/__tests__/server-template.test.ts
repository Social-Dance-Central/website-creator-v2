// @vitest-environment node
/**
 * @file server/worker/templates/__tests__/server-template.test.ts
 *
 * The assembly contract of the exported server.js (assembleServerTemplate in scaffold.ts,
 * documented in ../server/core.mjs): which lines of the typed template modules ship.
 * What the assembled program IS is pinned by server-js-snapshot.test.ts.
 */
import { readdirSync } from "node:fs";
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  SERVER_TEMPLATE_PARTS,
  assembleServerTemplate,
  type AppBackendServerConfig,
  type ProfilePageConfig,
} from "../scaffold.js";
import type { ReminderPlan } from "../../../shared/reminder-plan.js";
import type { AppBackendConfig, ProfilePage, ReminderPlan as TemplateReminderPlan } from "../server/types.js";

/** A reader serving every module of SERVER_TEMPLATE_PARTS, with `overrides` for some. */
function reader(overrides: Record<string, string>): (file: string) => string {
  const empty = (file: string) =>
    SERVER_TEMPLATE_PARTS.filter(([f]) => f === file).map(([, part]) => `// ---SERVER_PART:${part}---\n`).join("");
  return (file) => overrides[file] ?? empty(file);
}

describe("assembleServerTemplate", () => {
  it("ships the parts in SERVER_TEMPLATE_PARTS order, never a module header", () => {
    const js = assembleServerTemplate(reader({
      "core.mjs": [
        "// @ts-check",
        "// header: never shipped",
        'import { distPath } from "./wristband-profile.mjs";',
        "// ---SERVER_PART:setup---",
        "SETUP;",
        "// ---SERVER_PART:health---",
        "HEALTH;",
        "// ---SERVER_PART:static---",
        "STATIC;",
        "",
      ].join("\n"),
      "forms.mjs": "// @ts-check\n// ---SERVER_PART:forms---\nFORMS;\n",
    }));
    expect(js).toBe("SETUP;\nFORMS;\nHEALTH;\nSTATIC;");
  });

  it("drops `export ` at a line start and type-only lines, and keeps every other comment", () => {
    const js = assembleServerTemplate(reader({
      "forms.mjs": [
        "// ---SERVER_PART:forms---",
        "/** Escapes HTML. */",
        "/** @param {unknown} value @returns {string} */",
        "export function escapeHtml(value) {",
        "  /** @type {string[]} */",
        "  const out = []; // export stays mid-line",
        "  // @ts-expect-error a known invariant",
        "  out.push(value);",
        "  /** @type {number} */ const kept = 1;",
        "  /**",
        "   * @param kept: a multi-line JSDoc block ships",
        "   */",
        "  // @ts-check is not a type-only line",
        "}",
        "",
      ].join("\n"),
    }));
    expect(js).toBe([
      "/** Escapes HTML. */",
      "function escapeHtml(value) {",
      "  const out = []; // export stays mid-line",
      "  out.push(value);",
      "  /** @type {number} */ const kept = 1;",
      "  /**",
      "   * @param kept: a multi-line JSDoc block ships",
      "   */",
      "  // @ts-check is not a type-only line",
      "}",
    ].join("\n"));
  });

  it("refuses a part that SERVER_TEMPLATE_PARTS does not list, or a listed part that is missing", () => {
    expect(() => assembleServerTemplate(reader({ "forms.mjs": "// ---SERVER_PART:forms---\n// ---SERVER_PART:extra---\n" })))
      .toThrow("server template parts not in SERVER_TEMPLATE_PARTS: forms.mjs#extra");
    expect(() => assembleServerTemplate(reader({ "forms.mjs": "// no part\n" }))).toThrow("server template part missing: forms.mjs#forms");
  });

  it("assembles every template module in the directory (no orphan module)", () => {
    const modules = readdirSync(new URL("../server/", import.meta.url)).filter((f) => f.endsWith(".mjs")).sort();
    expect([...new Set(SERVER_TEMPLATE_PARTS.map(([file]) => file))].sort()).toEqual(modules);
  });
});

describe("baked values", () => {
  it("the generator's types fit what the template modules are typed to receive", () => {
    expectTypeOf<AppBackendServerConfig>().toExtend<AppBackendConfig>();
    expectTypeOf<ProfilePageConfig>().toExtend<ProfilePage>();
    expectTypeOf<ReminderPlan>().toExtend<TemplateReminderPlan>();
  });
});
