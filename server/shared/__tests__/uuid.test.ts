// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { UUID_RE, isUuid } from "../uuid.js";

describe("isUuid", () => {
  it("accepts a canonical UUID in either case", () => {
    expect(isUuid("123e4567-e89b-12d3-a456-426614174000")).toBe(true);
    expect(isUuid("123E4567-E89B-12D3-A456-426614174000")).toBe(true);
  });

  it.each([
    "",
    "not-a-uuid",
    "123e4567e89b12d3a456426614174000", // 32-hex form: Postgres accepts it, this check does not
    "{123e4567-e89b-12d3-a456-426614174000}",
    "123e4567-e89b-12d3-a456-42661417400", // one hex digit short
    "123e4567-e89b-12d3-a456-4266141740000",
    " 123e4567-e89b-12d3-a456-426614174000",
    "123e4567-e89b-12d3-a456-426614174000\n",
  ])("rejects %j", (value) => {
    expect(isUuid(value)).toBe(false);
  });

  it("rejects non-strings", () => {
    expect(isUuid(undefined)).toBe(false);
    expect(isUuid(42)).toBe(false);
    expect(isUuid(null)).toBe(false);
  });
});

describe("the exported server.js's inline copy (templates/server/reminders.mjs) mirrors the shared one", () => {
  it("has the same pattern and flags", () => {
    const source = readFileSync(join(__dirname, "../../worker/templates/server/reminders.mjs"), "utf8");
    const match = /const REMINDER_USER_ID_RE = \/(.+)\/([a-z]*);/.exec(source);
    expect(match, "REMINDER_USER_ID_RE not found in reminders.mjs").not.toBeNull();
    expect(match?.[1]).toBe(UUID_RE.source);
    expect(match?.[2]).toBe(UUID_RE.flags);
  });
});
