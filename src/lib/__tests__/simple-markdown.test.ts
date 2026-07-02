import { parseInlineLabel } from "@/lib/public/simple-markdown";

describe("parseInlineLabel", () => {
  it("returns empty string for empty input", () => {
    expect(parseInlineLabel("")).toBe("");
  });

  it("converts **bold** to <strong>", () => {
    expect(parseInlineLabel("Get **Started**")).toBe("Get <strong>Started</strong>");
  });

  it("converts *italic* to <em>", () => {
    expect(parseInlineLabel("Buy *now*")).toBe("Buy <em>now</em>");
  });

  it("handles bold and italic together", () => {
    expect(parseInlineLabel("**Get** *Started*")).toBe("<strong>Get</strong> <em>Started</em>");
  });

  it("leaves link markdown as literal text (no anchor)", () => {
    const result = parseInlineLabel("click [here](https://example.com)");
    expect(result).not.toContain("<a");
    expect(result).toContain("[here](https://example.com)");
  });

  it("escapes/strips raw HTML to prevent XSS", () => {
    expect(parseInlineLabel("<script>alert(1)</script>")).not.toContain("<script");
  });
});
