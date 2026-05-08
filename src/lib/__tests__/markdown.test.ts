import { parseSimpleMarkdown } from "@/lib/markdown";

describe("parseSimpleMarkdown", () => {
  it("returns empty string for empty input", () => {
    expect(parseSimpleMarkdown("")).toBe("");
  });

  it("renders bold text", () => {
    expect(parseSimpleMarkdown("**bold**")).toBe("<strong>bold</strong>");
  });

  it("renders italic text", () => {
    expect(parseSimpleMarkdown("*italic*")).toBe("<em>italic</em>");
  });

  it("renders safe links", () => {
    const result = parseSimpleMarkdown("[click](https://example.com)");
    expect(result).toContain('<a href="https://example.com"');
    expect(result).toContain("click");
  });

  it("strips javascript: links and returns just the text", () => {
    expect(parseSimpleMarkdown("[click](javascript:alert(1))")).toBe("click");
  });

  it("strips data: links and returns just the text", () => {
    expect(parseSimpleMarkdown("[x](data:text/html,<h1>evil</h1>)")).toBe("x");
  });

  it("escapes HTML entities", () => {
    const result = parseSimpleMarkdown("a & b < c > d");
    expect(result).toContain("&amp;");
    expect(result).toContain("&lt;");
    expect(result).toContain("&gt;");
  });
});
