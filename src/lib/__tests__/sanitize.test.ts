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
    it(`${name}: sandboxes the iframe, keeps only the player features of allow=, keeps the embed working`, () => {
      const el = iframeOf(sanitize(YT, { sandboxIframes: true }));
      const tokens = (el.getAttribute("sandbox") ?? "").split(/\s+/);
      expect(tokens).toEqual(expect.arrayContaining([
        "allow-scripts", "allow-same-origin", "allow-forms", "allow-popups", "allow-presentation",
        // SEC-PUB-11: widget alert/confirm/print and downloads work in the editor preview too.
        "allow-modals", "allow-downloads",
      ]));
      expect(tokens.some((tok) => tok.startsWith("allow-top-navigation"))).toBe(false);
      expect(el.getAttribute("allow")).toBe("autoplay");
      expect(el.getAttribute("src")).toBe("https://www.youtube.com/embed/abc");
      expect(el.hasAttribute("allowfullscreen")).toBe(true);
      expect(el.getAttribute("referrerpolicy")).toBe("strict-origin-when-cross-origin");
    });

    it(`${name}: allow= keeps only the non-prompting player features, without origin lists (SEC-PUB-11)`, () => {
      const html =
        '<iframe src="https://open.spotify.com/embed/x" allow="Autoplay *; clipboard-write; encrypted-media https://a.test; fullscreen; picture-in-picture; payment; camera; geolocation"></iframe>';
      const el = iframeOf(sanitize(html, { sandboxIframes: true }));
      expect(el.getAttribute("allow")).toBe("autoplay; encrypted-media; fullscreen; picture-in-picture");
      const none = iframeOf(sanitize('<iframe src="https://x.test/e" allow="camera; microphone"></iframe>', { sandboxIframes: true }));
      expect(none.hasAttribute("allow")).toBe(false);
    });

    // SEC-PUB-1: with `allow-scripts allow-same-origin` an iframe of the editor's own origin is not
    // sandboxed at all, so it is dropped (the lane report's hidden `#access_token` and `/edit` frames).
    describe(`${name}: an iframe of the page's own origin`, () => {
      afterEach(() => {
        vi.unstubAllGlobals();
      });
      const atEditor = () => {
        vi.stubGlobal("location", new URL("https://editor.socialdancecentral.com/p/x"));
      };

      it("is dropped on the editor origin: the hidden /#access_token session swap and the /edit overlay", () => {
        atEditor();
        const swap =
          '<iframe src="https://editor.socialdancecentral.com/#access_token=a&refresh_token=r&expires_in=3600&token_type=bearer" style="display:none"></iframe>';
        const overlay =
          '<iframe src="https://editor.socialdancecentral.com/edit/00000000-0000-4000-8000-000000000000" style="opacity:0;position:absolute;inset:0"></iframe><p>kept</p>';
        for (const html of [swap, overlay]) {
          const out = sanitize(html, { sandboxIframes: true });
          expect(out).not.toContain("<iframe");
        }
        expect(sanitize(overlay, { sandboxIframes: true })).toContain("<p>kept</p>");
      });

      it("is dropped whatever its scheme, port, case or relative form", () => {
        atEditor();
        for (const src of [
          "http://editor.socialdancecentral.com/edit/x",
          "https://EDITOR.socialdancecentral.com:443/",
          "https://editor.socialdancecentral.com:8443/",
          "//editor.socialdancecentral.com/",
        ]) {
          expect(sanitize(`<iframe src="${src}"></iframe>`, { sandboxIframes: true })).not.toContain("<iframe");
        }
        // Another host (even a sibling subdomain, which is its own origin) stays, sandboxed.
        expect(sanitize('<iframe src="https://media.socialdancecentral.com/v"></iframe>', { sandboxIframes: true })).toContain("<iframe");
      });

      it("stays on the exported site (its own origin, no sandbox)", () => {
        atEditor();
        expect(sanitize('<iframe src="https://editor.socialdancecentral.com/x"></iframe>')).toContain("<iframe");
      });
    });

    it(`${name}: without a DOM location nothing is treated as same-origin`, () => {
      vi.stubGlobal("location", undefined);
      try {
        expect(sanitize('<iframe src="https://x.test/e"></iframe>', { sandboxIframes: true })).toContain("<iframe");
      } finally {
        vi.unstubAllGlobals();
      }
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

// SEC-PUB-5: on the editor origin a link may never navigate the editor tab (from inside the
// preview iframe `_parent`/`_top` IS the editor); it opens a new tab. Exported sites keep it.
describe("editor-origin link targets (sandboxIframes)", () => {
  const SANITIZERS = [
    ["sanitizeEmbed", sanitizeEmbed],
    ["sanitizeStrict", sanitizeStrict],
  ] as const;
  for (const [name, sanitize] of SANITIZERS) {
    it(`${name}: _top and _parent become _blank; other targets stay`, () => {
      for (const target of ["_top", "_parent", " _TOP ", "_Parent"]) {
        expect(sanitize(`<a href="https://x.test" target="${target}">x</a>`, { sandboxIframes: true })).toContain('target="_blank"');
      }
      expect(sanitize('<a href="https://x.test" target="_blank">x</a>', { sandboxIframes: true })).toContain('target="_blank"');
      expect(sanitize('<a href="https://x.test" target="shop">x</a>', { sandboxIframes: true })).toContain('target="shop"');
      expect(sanitize('<a href="https://x.test">x</a>', { sandboxIframes: true })).not.toContain("target");
    });

    it(`${name}: the exported site keeps _top as authored`, () => {
      expect(sanitize('<a href="https://x.test" target="_top">x</a>')).toContain('target="_top"');
    });
  }

  it("covers <area> too", () => {
    const out = sanitizeEmbed('<map name="m"><area href="https://x.test" target="_top" alt="x"></map>', { sandboxIframes: true });
    expect(out).toContain('target="_blank"');
  });
});
