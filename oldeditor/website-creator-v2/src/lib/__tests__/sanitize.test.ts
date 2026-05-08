import { sanitizeStrict, sanitizePermissive } from "@/lib/sanitize";

describe("sanitizeStrict", () => {
  it("strips script tags", () => {
    expect(sanitizeStrict("<script>alert(1)</script>")).toBe("");
  });

  it("preserves allowed tags", () => {
    expect(sanitizeStrict("<p>Hello</p>")).toBe("<p>Hello</p>");
  });

  it("strips javascript: href", () => {
    const result = sanitizeStrict('<a href="javascript:alert(1)">click</a>');
    expect(result).not.toContain("javascript:");
  });

  it("preserves safe href", () => {
    const result = sanitizeStrict('<a href="https://example.com">link</a>');
    expect(result).toContain("https://example.com");
  });
});

describe("sanitizePermissive", () => {
  it("allows more tags than strict", () => {
    const result = sanitizePermissive("<table><tr><td>cell</td></tr></table>");
    expect(result).toContain("<table>");
  });

  it("still strips script tags", () => {
    expect(sanitizePermissive("<script>evil()</script>")).toBe("");
  });
});
