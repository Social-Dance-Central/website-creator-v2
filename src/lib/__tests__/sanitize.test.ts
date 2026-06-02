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

  it("preserves a Google Maps iframe", () => {
    const result = sanitizePermissive(
      '<iframe src="https://maps.google.com/maps?q=san+jose&output=embed" width="520" height="400"></iframe>',
    );
    expect(result).toContain("<iframe");
    expect(result).toContain("maps.google.com");
  });

  it("preserves a YouTube embed iframe", () => {
    const result = sanitizePermissive(
      '<iframe src="https://www.youtube.com/embed/abc123"></iframe>',
    );
    expect(result).toContain("<iframe");
    expect(result).toContain("youtube.com");
  });

  it("strips iframes from non-allowlisted hosts", () => {
    const result = sanitizePermissive(
      '<iframe src="https://evil.example.com/embed"></iframe>',
    );
    expect(result).not.toContain("<iframe");
    expect(result).not.toContain("evil.example.com");
  });

  it("strips iframes with relative or empty src", () => {
    expect(sanitizePermissive('<iframe src="/local/path"></iframe>')).not.toContain("<iframe");
    expect(sanitizePermissive("<iframe></iframe>")).not.toContain("<iframe");
  });

  it("still blocks object and embed tags", () => {
    expect(sanitizePermissive('<object data="x.swf"></object>')).not.toContain("<object");
    expect(sanitizePermissive('<embed src="x.swf">')).not.toContain("<embed");
  });
});
