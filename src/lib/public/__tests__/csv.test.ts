import { describe, expect, it } from "vitest";
import { csvCell } from "../csv";

describe("csvCell", () => {
  it("leaves plain text alone and writes null/undefined as an empty cell", () => {
    expect(csvCell("Eledancers")).toBe("Eledancers");
    expect(csvCell("")).toBe("");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell('Main, "VIP"')).toBe('"Main, ""VIP"""');
    expect(csvCell("one\ntwo")).toBe('"one\ntwo"');
    expect(csvCell("one\r\ntwo")).toBe('"one\r\ntwo"');
  });

  it.each([
    ["=1+1", "'=1+1"],
    ["+1+1", "'+1+1"],
    ["-1+1", "'-1+1"],
    ["@SUM(A1)", "'@SUM(A1)"],
    ["\t=1+1", "'\t=1+1"],
    ["\r=1+1", "\"'\r=1+1\""],
  ])("neutralises a cell starting with a formula character: %j", (input, expected) => {
    expect(csvCell(input)).toBe(expected);
  });

  it("neutralises a formula that also needs quoting", () => {
    expect(csvCell('=HYPERLINK("https://evil.example","click")')).toBe(
      `"'=HYPERLINK(""https://evil.example"",""click"")"`,
    );
  });

  it("does not touch a formula character that is not the first one", () => {
    expect(csvCell("a=b")).toBe("a=b");
    expect(csvCell("me@example.com")).toBe("me@example.com");
  });
});
