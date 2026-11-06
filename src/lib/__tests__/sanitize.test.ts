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

// SEC-PUB-2: on the editor origin (author scripts inert) author iframes are sandboxed
// without top-level navigation and lose their `allow=` permissions; the exported site
// (no option) keeps them exactly as authored.
describe("author iframe sandbox (sandboxIframes)", () => {
  const YT =
    '<iframe src="https://www.youtube.com/embed/abc" allow="camera; microphone; geolocation; autoplay" allowfullscreen referrerpolicy="strict-origin-when-cross-origin" title="Video"></iframe>';
  const iframeOf = (html: string) => {
    const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
    const el = doc.querySelector("iframe");
    if (!el) throw new Error("iframe stripped");
    return el;
  };
  const SANITIZERS = [
    ["sanitizeEmbed", sanitizeEmbed],
    ["sanitizePermissive", sanitizePermissive],
  ] as const;

  for (const [name, sanitize] of SANITIZERS) {
    it(`${name}: sandboxes the iframe, drops allow=, keeps the embed working`, () => {
      const el = iframeOf(sanitize(YT, { sandboxIframes: true }));
      const tokens = (el.getAttribute("sandbox") ?? "").split(/\s+/);
      expect(tokens).toEqual(expect.arrayContaining([
        "allow-scripts", "allow-same-origin", "allow-forms", "allow-popups", "allow-presentation",
      ]));
      expect(tokens.some((tok) => tok.startsWith("allow-top-navigation"))).toBe(false);
      expect(el.hasAttribute("allow")).toBe(false);
      expect(el.getAttribute("src")).toBe("https://www.youtube.com/embed/abc");
      expect(el.hasAttribute("allowfullscreen")).toBe(true);
      expect(el.getAttribute("referrerpolicy")).toBe("strict-origin-when-cross-origin");
    });

    it(`${name}: an author-supplied sandbox cannot add top navigation`, () => {
      const html = '<iframe src="https://maps.example/x" sandbox="allow-scripts allow-top-navigation"></iframe>';
      const el = iframeOf(sanitize(html, { sandboxIframes: true }));
      expect(el.getAttribute("sandbox")).not.toContain("allow-top-navigation");
    });

    it(`${name}: without the option (exported site) the iframe is unchanged, and the flag never leaks`, () => {
      sanitize(YT, { sandboxIframes: true });
      const el = iframeOf(sanitize(YT));
      expect(el.hasAttribute("sandbox")).toBe(false);
      expect(el.getAttribute("allow")).toBe("camera; microphone; geolocation; autoplay");
    });
  }
});
