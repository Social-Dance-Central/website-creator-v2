import { richTextHtml, toPlainText } from "@/lib/public/rich-text";

describe("richTextHtml", () => {
  it("returns empty string for empty/nullish input", () => {
    expect(richTextHtml("")).toBe("");
    expect(richTextHtml(null)).toBe("");
    expect(richTextHtml(undefined)).toBe("");
  });

  it("passes HTML through untouched", () => {
    const html = "<p>Hello <strong>world</strong></p>";
    expect(richTextHtml(html)).toBe(html);
  });

  it("upgrades legacy markdown to HTML", () => {
    expect(richTextHtml("a **b**")).toBe("a <strong>b</strong>");
  });

  it("upgrades a legacy link", () => {
    const result = richTextHtml("[click](https://example.com)");
    expect(result).toContain('<a href="https://example.com"');
    expect(result).toContain("click");
  });
});

describe("toPlainText", () => {
  it("returns empty string for empty/nullish input", () => {
    expect(toPlainText("")).toBe("");
    expect(toPlainText(null)).toBe("");
    expect(toPlainText(undefined)).toBe("");
  });

  it("strips HTML tags", () => {
    expect(toPlainText("<p>Hello <strong>world</strong></p>")).toBe("Hello world");
  });

  it("strips inline markdown markers", () => {
    expect(toPlainText("Big **bold** and *italic*")).toBe("Big bold and italic");
  });

  it("keeps link text, drops the url", () => {
    expect(toPlainText("see [our site](https://example.com)")).toBe("see our site");
  });

  it("decodes common entities and collapses whitespace", () => {
    expect(toPlainText("a &amp; b&nbsp;&nbsp;c")).toBe("a & b c");
  });
});
