import { hasPlainText, richTextHtml, toPlainText } from "@/lib/public/rich-text";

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
  it("keeps a space between paragraphs, list items and line breaks", () => {
    expect(toPlainText("<p>Bachata</p><p>Salsa</p>")).toBe("Bachata Salsa");
    expect(toPlainText("<ul><li>One</li><li>Two</li></ul>")).toBe("One Two");
    expect(toPlainText("Line<br>two<br/>three<br class=\"x\">four")).toBe("Line two three four");
    expect(toPlainText("<strong>Ro</strong>le")).toBe("Role");
  });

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

  it("decodes &amp; last: an escaped entity stays literal text", () => {
    expect(toPlainText("&amp;lt;b&amp;gt;")).toBe("&lt;b&gt;");
    expect(toPlainText("Tom &amp;amp; Jerry")).toBe("Tom &amp; Jerry");
  });
});

describe("hasPlainText", () => {
  it("is false for nullish, blank and markup-only values", () => {
    for (const v of [undefined, null, "", "   ", "<p></p>", "<p> </p>", "<p>&nbsp;</p>", "<br>", "<h2></h2>"]) {
      expect(hasPlainText(v)).toBe(false);
    }
  });

  it("is true when any text survives stripping", () => {
    for (const v of ["Hello", "<p>Hi</p>", "**bold**", "a", "[link](https://x.test)"]) {
      expect(hasPlainText(v)).toBe(true);
    }
  });
});
