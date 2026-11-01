// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { escapeHtml } from "../html-escape.js";

describe("escapeHtml", () => {
  it("escapes ampersands", () => {
    expect(escapeHtml("a & b")).toBe("a &amp; b");
  });

  it("escapes less than", () => {
    expect(escapeHtml("a < b")).toBe("a &lt; b");
  });

  it("escapes greater than", () => {
    expect(escapeHtml("a > b")).toBe("a &gt; b");
  });

  it("escapes double quotes", () => {
    expect(escapeHtml('a "b" c')).toBe("a &quot;b&quot; c");
  });

  it("escapes single quotes", () => {
    expect(escapeHtml("a 'b' c")).toBe("a &#039;b&#039; c");
  });

  it("escapes a script payload", () => {
    expect(escapeHtml('<script>alert("xss")</script>')).toBe("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;");
  });

  it("does not double-escape its own entities in one pass (ampersand first)", () => {
    expect(escapeHtml("&lt;")).toBe("&amp;lt;");
  });

  it("returns plain text unchanged", () => {
    expect(escapeHtml("Hello World")).toBe("Hello World");
  });
});

describe("express-server.mjs inline escapeHtml mirrors the shared one", () => {
  const template = readFileSync(new URL("../../worker/templates/express-server.mjs", import.meta.url), "utf8");
  const startAt = template.indexOf("function escapeHtml(value) {");
  const source = template.slice(startAt, template.indexOf("\n}\n", startAt) + 3);
  // eslint-disable-next-line @typescript-eslint/no-implied-eval -- evaluates our own template source, not input
  const inline = new Function(`${source}\nreturn escapeHtml;`)() as (value: unknown) => string;

  it("is the only escaper in the template", () => {
    expect(template.match(/function escape\w*Html\(/g)).toEqual(["function escapeHtml("]);
  });

  it("escapes every sample exactly like the shared module", () => {
    for (const sample of ["", "plain", "a & b", "<b>\"x\"</b>", "it's", "&lt;&amp;", `<img src=x onerror='a("b")'>`]) {
      expect(inline(sample)).toBe(escapeHtml(sample));
    }
  });

  it("coerces null/undefined to an empty string (the template's own contract)", () => {
    expect(inline(null)).toBe("");
    expect(inline(undefined)).toBe("");
  });
});
