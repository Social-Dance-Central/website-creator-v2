import { sanitizeStrict, sanitizePermissive, sanitizeEmbed } from "@/lib/sanitize";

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

  it("preserves iframes from any host", () => {
    const result = sanitizePermissive(
      '<iframe src="https://www.billetweb.fr/shop.php?event=x"></iframe>',
    );
    expect(result).toContain("<iframe");
    expect(result).toContain("billetweb.fr");
  });

  it("strips iframes with relative or empty src", () => {
    expect(sanitizePermissive('<iframe src="/local/path"></iframe>')).not.toContain("<iframe");
    expect(sanitizePermissive("<iframe></iframe>")).not.toContain("<iframe");
  });

  it("still blocks object and embed tags", () => {
    expect(sanitizePermissive('<object data="x.swf"></object>')).not.toContain("<object");
    expect(sanitizePermissive('<embed src="x.swf">')).not.toContain("<embed");
  });

  it("strips <style> blocks (rich-text fields must not leak global CSS)", () => {
    expect(sanitizePermissive("<style>.a{color:red}</style><p>hi</p>")).not.toContain("<style");
  });
});

describe("sanitizeEmbed", () => {
  it("preserves a <style> block and its rules", () => {
    const result = sanitizeEmbed("<style>.a{color:red}</style><div class=\"a\">x</div>");
    expect(result).toContain("<style");
    expect(result).toContain(".a{color:red}");
  });

  it("preserves a leading <style> block (FORCE_BODY guard)", () => {
    // Without FORCE_BODY, a <style> as the first node is parsed into <head> and dropped.
    expect(sanitizeEmbed("<style>.a{color:red}</style>")).toContain("<style");
  });

  it("preserves @import inside <style>", () => {
    const result = sanitizeEmbed(
      "<style>@import url(https://fonts.googleapis.com/css2?family=Inter);.a{color:red}</style>",
    );
    expect(result).toContain("@import");
    expect(result).toContain("fonts.googleapis.com");
  });

  it("still strips script tags and inline event handlers", () => {
    expect(sanitizeEmbed("<style>x{}</style><script>alert(1)</script>")).not.toContain("script");
    expect(sanitizeEmbed('<img src="x" onerror="alert(1)">')).not.toContain("onerror");
  });

  it("allows iframes from any host (only empty/relative src is dropped)", () => {
    expect(sanitizeEmbed('<iframe src="https://www.youtube.com/embed/abc"></iframe>')).toContain("<iframe");
    expect(sanitizeEmbed('<iframe src="https://www.billetweb.fr/shop.php?event=x"></iframe>')).toContain("<iframe");
    expect(sanitizeEmbed("<iframe></iframe>")).not.toContain("<iframe");
  });

  it("keeps link target so embed links can open in a new tab", () => {
    const result = sanitizeEmbed('<a href="https://shop.example.com/p?size=m" target="_blank">M</a>');
    expect(result).toContain('target="_blank"');
    expect(result).toContain('href="https://shop.example.com/p?size=m"');
    expect(result).not.toContain("rel=");
  });

  it("does not loosen target for the other modes", () => {
    expect(sanitizePermissive('<a href="https://x.test" target="_blank">x</a>')).not.toContain("target");
    expect(sanitizeStrict('<a href="https://x.test" target="_blank">x</a>')).toContain('target="_blank"');
  });
});
