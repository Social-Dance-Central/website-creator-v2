// @vitest-environment node
/**
 * The exported server.js answers "is this required field empty?" with its own copy of
 * `isMissingValue` (server/worker/templates/server/forms.mjs cannot import the editor's
 * server/web/routes/forms.ts). Evaluate the assembled copy and compare it with the editor's
 * over the same samples, so the two servers accept and refuse the same submissions.
 * Pure: the env module is stubbed so nothing connects anywhere.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../../config/env.js", () => ({ env: {} }));

import { isMissingValue } from "../forms.js";
import { EXPRESS_SERVER_TEMPLATE } from "../../../worker/templates/scaffold.js";

describe("isMissingValue: editor server ⇔ exported server.js", () => {
  it("the exported server.js's isMissingValue answers exactly like the editor's", () => {
    const template = EXPRESS_SERVER_TEMPLATE;
    const startAt = template.indexOf("function isMissingValue(value) {");
    expect(startAt).toBeGreaterThan(-1);
    const source = template.slice(startAt, template.indexOf("\n}\n", startAt) + 3);
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluates our own template source, not input
    const inline = new Function(`${source}\nreturn isMissingValue;`)() as (value: unknown) => boolean;
    for (const sample of [undefined, null, "", false, [], 0, true, "x", ["a"], 12, " "]) {
      expect(inline(sample)).toBe(isMissingValue(sample));
    }
    expect(inline([])).toBe(true);
  });
});
