/**
 * The security-relevant colour sanitiser exists ONCE (server/shared/css-color.ts): the export's `<style>`, the app
 * identity and the editor/public `toCSS` (src/lib/colors.ts, see its test) all go through it. These cases pin its
 * accept/reject shapes.
 */
import { describe, expect, it } from "vitest";
import { toCssColor } from "../css-color.js";

const SAFE: [string, string][] = [
  ["#3B82F6", "#3B82F6"],
  ["#fff", "#fff"],
  ["#11223344", "#11223344"],
  ["  #112233  ", "#112233"],
  ["rgb(1, 2, 3)", "rgb(1, 2, 3)"],
  ["rgba(1 2 3 / 50%)", "rgba(1 2 3 / 50%)"],
  ["HSL(210deg 50% 40%)", "HSL(210deg 50% 40%)"],
  ["hsla(0.5turn, 10%, 10%, .4)", "hsla(0.5turn, 10%, 10%, .4)"],
  ["rebeccapurple", "rebeccapurple"],
  ["25 33% 95%", "hsl(25 33% 95%)"],
];

const HOSTILE = [
  "#fff;}body{background:url(evil)}",
  "red;}",
  "url(https://evil.test/x.png)",
  "rgb(1,2,3);color:red",
  "rgb(url(x))",
  "hsl(1 2% 3%) )",
  "expression(alert(1))",
  "#12",
  "#12345",
  "red blue",
  "var(--x)",
  "calc(1px)",
  "rgb(1,2,a)",
  "",
  "   ",
];

describe("toCssColor", () => {
  it.each(SAFE)("keeps the safe shape %j", (input, expected) => {
    expect(toCssColor(input, "FALLBACK")).toBe(expected);
  });

  it.each(HOSTILE)("falls back for %j", (input) => {
    expect(toCssColor(input, "FALLBACK")).toBe("FALLBACK");
  });
});
