// @vitest-environment node
import { isIP } from "node:net";
import { runInNewContext } from "node:vm";
import { execFile } from "node:child_process";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { JSDOM } from "jsdom";
import { describe, it, expect, vi } from "vitest";

const runFile = promisify(execFile);

// Mock env that webapp-generator / scaffold might transitively need
vi.mock("../../config/env.js", () => ({
  env: {
    R2_ENDPOINT: "",
    R2_ACCESS_KEY: "",
    R2_SECRET_KEY: "",
  } as Record<string, string | undefined>,
}));

import {
  profilePageConfig,
  generatePackageJson,
  generateSitemapXml,
  generateRobotsTxt,
  generateIndexHtml,
  generateAppTsx,
  VITE_CONFIG,
  TSCONFIG,
  TSCONFIG_NODE,
  EXPORT_RAILWAY_IAC,
  PACKAGE_JSON,
  MAIN_TSX,
  STALE_CHUNK_RECOVERY,
  ENTRY_SERVER_TSX,
  PRERENDER_MJS,
  SITE_CONFIG,
  INDEX_PAGE,
  SECTION_PAGE,
  BLOG_PAGE,
  BLOG_POST_PAGE,
  NOT_FOUND_PAGE,
  generateServerJs,
  canonicalHostFromUrl,
  staffHostFromUrl,
  generateLlmsTxt,
  scheduledBlogServerEntries,
  toCssColor,
  resolveRawFavicon,
  normalizeFaviconPath,
} from "../scaffold.js";

describe("JSON-LD HTML boundary", () => {
  it.each(["seo_title", "seo_description", "business_name"])(
    "preserves %s as JSON data without injecting scripts or prerender markers",
    (field) => {
      const payload = '</script><!--ROUTE_HEAD:END--><script data-audit-payload>window.auditMarker=1</script>';
      const html = generateIndexHtml({ title: "Example", [field]: payload, sections: [] });
      const document = new JSDOM(html).window.document;
      const json = document.querySelector('[data-schema-org="true"]')?.textContent ?? "";
      const schemas = JSON.parse(json) as Record<string, unknown>[];
      expect(schemas.some((schema) => Object.values(schema).includes(payload))).toBe(true);
      expect(document.querySelector("script[data-audit-payload]")).toBeNull();
      expect(html.match(/<!--ROUTE_HEAD:END-->/g)).toHaveLength(1);

      // A successful prerender must consume the real marker, never an injected one.
      const rendered = html.replace(
        /(<!--ROUTE_HEAD:START-->)([\s\S]*?)(<!--ROUTE_HEAD:END-->)/,
        "$1<title>Prerendered</title>$3",
      );
      const renderedDocument = new JSDOM(rendered).window.document;
      expect(renderedDocument.querySelector("script[data-audit-payload]")).toBeNull();
      expect(renderedDocument.title).toBe("Prerendered");
    },
  );

  it("round-trips ordinary markup, quotes, ampersands and Unicode", () => {
    const seoTitle = '<strong>Dance & "music"</strong> — 東京';
    const document = new JSDOM(generateIndexHtml({ title: "T", seo_title: seoTitle, sections: [] })).window.document;
    const schemas = JSON.parse(document.querySelector('[data-schema-org="true"]')?.textContent ?? "") as { name: string }[];
    expect(schemas[0]?.name).toBe(seoTitle);
  });

  it("drops an injected rich-text title to plain text (no script, no marker)", () => {
    const payload = '</script><!--ROUTE_HEAD:END--><script data-audit-payload>window.auditMarker=1</script>';
    const html = generateIndexHtml({ title: payload, sections: [] });
    const document = new JSDOM(html).window.document;
    expect(document.querySelector("script[data-audit-payload]")).toBeNull();
    expect(html.match(/<!--ROUTE_HEAD:END-->/g)).toHaveLength(1);
  });
});

// Rich-text hero fields (`<p>…</p>`) used to reach crawlers as escaped tags, and a
// hand-typed website ("www.example.com") reached JSON-LD without https.
describe("plain text and absolute URLs for crawlers", () => {
  const page = {
    title: "<p>Role <strong>Rotation</strong></p>",
    tagline: "<p>Bachata y Salsa &amp; más</p><p>en Madrid</p>",
    business_name: "Role Rotation",
    business_website: "www.example.com",
    business_type: "dance_event",
    start_date: "2027-03-01",
    sections: [],
  };
  const html = generateIndexHtml(page);
  const document = new JSDOM(html).window.document;
  const schemas = JSON.parse(document.querySelector('[data-schema-org="true"]')?.textContent ?? "") as Record<string, unknown>[];

  it("shows the tagline and title as text in the noscript fallback", () => {
    const noscript = html.slice(html.indexOf("<noscript>"), html.indexOf("</noscript>"));
    expect(noscript).toContain("<strong>Role Rotation</strong>");
    expect(noscript).toContain("<p>Bachata y Salsa &amp; más en Madrid</p>");
    expect(noscript).not.toContain("&lt;p&gt;");
  });

  it("uses plain text for the head title, description and JSON-LD", () => {
    expect(document.title).toBe("Role Rotation");
    expect(document.querySelector('meta[name="description"]')?.getAttribute("content")).toBe("Bachata y Salsa & más en Madrid");
    const website = schemas.find((s) => s["@type"] === "WebSite");
    expect(website).toMatchObject({ name: "Role Rotation", description: "Bachata y Salsa & más en Madrid" });
  });

  it("emits the business website as an absolute https URL", () => {
    const urls = schemas.filter((s) => "url" in s).map((s) => s.url);
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) expect(url).toBe("https://www.example.com");
  });
});

// ── toCssColor ───────────────────────────────────────────────────────────────

describe("toCssColor", () => {
  const fallback = "hsl(25 33% 95%)";

  it.each([
    "#fff", "#ffff", "#100e25", "#100e25ff",
    "rgb(16, 14, 37)", "rgba(16, 14, 37, 0.5)",
    "hsl(25 33% 95%)", "hsl(25deg, 33%, 95%)", "hsla(25, 33%, 95%, 0.5)",
    "red", "rebeccapurple",
  ])("passes a valid value through unchanged: %s", (value) => {
    expect(toCssColor(value, fallback)).toBe(value);
  });

  it("wraps a legacy bare HSL triplet", () => {
    expect(toCssColor("25 33% 95%", fallback)).toBe("hsl(25 33% 95%)");
  });

  it("falls back for an empty value", () => {
    expect(toCssColor("", fallback)).toBe(fallback);
  });

  it.each([
    '#fff;}body{background:url(https://evil/?x)}',
    "red;}*{}",
    "hsl(1);}x{",
    "rgb(0,0,0);}body{background:url(evil)}",
    "url(evil.css)",
    "expression(alert(1))",
  ])("rejects a CSS-injection payload and returns the fallback: %s", (value) => {
    expect(toCssColor(value, fallback)).toBe(fallback);
  });
});

interface GeneratedLimiter {
  makeWindowLimiter: (options: { windowMs: number; max: number; maxKeys: number }) => (ip?: string) => boolean;
  limiterKey: (ip: string) => string;
  clientIp: (req: { headers: Record<string, string>; socket: { remoteAddress?: string } }) => string;
}

/** Evaluate the shipped limiter block (client address, /64 key, makeWindowLimiter) in isolation. */
function loadGeneratedLimiter(js: string, env: Record<string, string> = {}): GeneratedLimiter {
  const start = js.indexOf("// ---WINDOW_LIMITER_START---");
  const end = js.indexOf("// ---WINDOW_LIMITER_END---");
  if (start < 0 || end < 0) throw new Error("Generated window limiter not found");

  return runInNewContext(
    `${js.slice(start, end)}\n({ makeWindowLimiter, limiterKey, clientIp });`,
    { Date, isIP, process: { env } },
  ) as GeneratedLimiter;
}

// ── generatePackageJson ───────────────────────────────────────────────────────

describe("generatePackageJson", () => {
  it("returns a valid JSON string", () => {
    expect(() => JSON.parse(generatePackageJson())).not.toThrow();
  });

  it("has the correct top-level shape", () => {
    const pkg = JSON.parse(generatePackageJson()) as {
      name: string;
      private: boolean;
      type: string;
      scripts: Record<string, string>;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };

    expect(pkg.name).toBe("exported-website");
    expect(pkg.private).toBe(true);
    expect(pkg.type).toBe("module");
    // Three-stage static-prerender build: client bundle → SSR bundle → prerender.
    expect(pkg.scripts.build).toBe(
      "vite build && vite build --ssr src/entry-server.tsx --outDir dist-ssr && node prerender.mjs",
    );
    expect(pkg.scripts.start).toBe("node server.js");
  });

  it("pins jsdom (prerender dependency) to an exact version", () => {
    const pkg = JSON.parse(generatePackageJson()) as {
      devDependencies: Record<string, string>;
    };
    // Exact (no caret): package.json and the lockfile stay unambiguous.
    expect(pkg.devDependencies["jsdom"]).toBe("26.1.0");
  });

  it("pins EVERY dependency and devDependency to an exact version (no ^/~ ranges)", () => {
    // Exported repos build with `npm ci` against their committed lockfile (EXPORT_DOCKERFILE,
    // docs/publish-export-pipeline.md), so a range could only drift from package.json. Every
    // generated version string must be exact. This guards both the verbatim copies from the root
    // package.json and the hardcoded overrides (express, @types/express, jsdom).
    const pkg = JSON.parse(generatePackageJson()) as {
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    // Only repository-owned dependency versions reach this test; no untrusted input.
    // eslint-disable-next-line security/detect-unsafe-regex
    const exact = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
    const offenders: string[] = [];
    for (const map of [pkg.dependencies, pkg.devDependencies]) {
      for (const [name, version] of Object.entries(map)) {
        if (!exact.test(version)) offenders.push(`${name}@${version}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("always includes express in dependencies", () => {
    const pkg = JSON.parse(generatePackageJson()) as {
      dependencies: Record<string, string>;
    };
    expect(pkg.dependencies["express"]).toBeDefined();
  });

  it("excludes editor-only packages from dependencies", () => {
    const pkg = JSON.parse(generatePackageJson()) as {
      dependencies: Record<string, string>;
    };
    // These must not appear — server/worker/export-package/package.json is the
    // explicit, reviewed export manifest (generatePackageJson() above reads it
    // verbatim); editor-only deps are simply never listed in it.
    expect(pkg.dependencies["@supabase/supabase-js"]).toBeUndefined();
    expect(pkg.dependencies["@tiptap/react"]).toBeUndefined();
    expect(pkg.dependencies["pg-boss"]).toBeUndefined();
    expect(pkg.dependencies["jose"]).toBeUndefined();
  });

  it("excludes heavy worker-only native deps (sharp, ffmpeg/ffprobe) from exports", () => {
    const pkg = JSON.parse(generatePackageJson()) as {
      dependencies: Record<string, string>;
    };
    // Worker-only native binaries — never used by the exported static site. They must
    // stay out of the customer manifest so Railway does not download ~80 MB of ffmpeg
    // binaries (and libvips) at build time. Regression guard for the denylist.
    expect(pkg.dependencies["sharp"]).toBeUndefined();
    expect(pkg.dependencies["ffmpeg-static"]).toBeUndefined();
    expect(pkg.dependencies["ffprobe-static"]).toBeUndefined();
    // Sanity: genuine runtime deps still ship, so we're not asserting an empty set.
    expect(pkg.dependencies["react"]).toBeDefined();
    expect(pkg.dependencies["react-router"]).toBeDefined();
  });

  it("matches the PACKAGE_JSON constant", () => {
    expect(generatePackageJson()).toBe(PACKAGE_JSON);
  });
});

// ── Static template constants ─────────────────────────────────────────────────

describe("VITE_CONFIG", () => {
  it("is a non-empty string containing defineConfig", () => {
    expect(typeof VITE_CONFIG).toBe("string");
    expect(VITE_CONFIG).toContain("defineConfig");
  });

  it("includes the tailwindcss plugin", () => {
    expect(VITE_CONFIG).toContain("tailwindcss");
  });
});

describe("TSCONFIG", () => {
  it("is valid JSON", () => {
    expect(() => JSON.parse(TSCONFIG)).not.toThrow();
  });

  it("has strict mode enabled", () => {
    const ts = JSON.parse(TSCONFIG) as { compilerOptions: { strict: boolean } };
    expect(ts.compilerOptions.strict).toBe(true);
  });
});

describe("TSCONFIG_NODE", () => {
  it("is valid JSON", () => {
    expect(() => JSON.parse(TSCONFIG_NODE)).not.toThrow();
  });
});

describe("EXPORT_RAILWAY_IAC", () => {
  it("is a railway/iac Infrastructure-as-Code definition, not legacy Config-as-Code", () => {
    expect(EXPORT_RAILWAY_IAC).toContain('from "railway/iac"');
    expect(EXPORT_RAILWAY_IAC).toContain("defineRailway");
    expect(EXPORT_RAILWAY_IAC).toContain('service("web"');
    expect(EXPORT_RAILWAY_IAC).toContain('healthcheck: "/"');
  });

  it("leaves the source (repo) and domains dashboard-managed", () => {
    // No per-customer templating: the GitHub source stays dashboard-managed so the
    // static definition needs no owner/repo, and nothing here builds via Railpack.
    expect(EXPORT_RAILWAY_IAC).not.toContain("github(");
    expect(EXPORT_RAILWAY_IAC).not.toContain("source:");
    expect(EXPORT_RAILWAY_IAC).not.toContain("railpack");
  });
});

describe("MAIN_TSX", () => {
  it("renders into #root", () => {
    expect(MAIN_TSX).toContain("getElementById");
    expect(MAIN_TSX).toContain("root");
  });

  it("hydrates the prerendered markup (not createRoot) and owns the client Router", () => {
    expect(MAIN_TSX).toContain("hydrateRoot");
    expect(MAIN_TSX).not.toContain("createRoot");
    expect(MAIN_TSX).toContain("BrowserRouter");
  });

  it("recovers from a stale-chunk preload error via a guarded reload", () => {
    expect(MAIN_TSX).toContain('addEventListener("vite:preloadError"');
    expect(MAIN_TSX).toContain("recoverFromStaleChunk");
    expect(MAIN_TSX).toContain("location.reload");
    // Guarded so a persistently-unfetchable chunk can't loop.
    expect(MAIN_TSX).toContain("PRELOAD_RELOAD_KEY");
    // Cancelling the event makes Vite resolve the failed import() with undefined, which
    // crashes React.lazy instead of reaching the error boundary.
    expect(MAIN_TSX).not.toContain("event.preventDefault()");
  });

  // Main.tsx and App.tsx carry ONE snippet (one guard key, one cooldown), not two hand copies.
  it("shares one stale-chunk recovery snippet with App.tsx's error boundary", () => {
    expect(MAIN_TSX).toContain(STALE_CHUNK_RECOVERY);
    expect(generateAppTsx({}, false)).toContain(STALE_CHUNK_RECOVERY);
    expect(STALE_CHUNK_RECOVERY).toContain('const PRELOAD_RELOAD_KEY = "sdc_chunk_reload_at";');
    for (const file of [MAIN_TSX, generateAppTsx({}, false)]) {
      expect(file.match(/function recoverFromStaleChunk\(/g)).toHaveLength(1);
    }
  });
});

describe("ENTRY_SERVER_TSX (prerender server entry)", () => {
  it("renders App under a StaticRouter via react-dom/static prerender (awaits lazy/Suspense)", () => {
    expect(ENTRY_SERVER_TSX).toContain("react-dom/static");
    expect(ENTRY_SERVER_TSX).toContain("prerender");
    expect(ENTRY_SERVER_TSX).toContain("StaticRouter");
    // Must be async — prerender() resolves lazy/Suspense boundaries before returning.
    expect(ENTRY_SERVER_TSX).toContain("export async function render");
  });

  it("enumerates home + child pages + published blog routes", () => {
    expect(ENTRY_SERVER_TSX).toContain("export function getRoutes");
    expect(ENTRY_SERVER_TSX).toContain("child_pages");
    expect(ENTRY_SERVER_TSX).toContain("/blog");
    expect(ENTRY_SERVER_TSX).toContain("published");
  });

  it("imports the shared per-route head builders and returns { html, head, lang }", () => {
    expect(ENTRY_SERVER_TSX).toContain('from "@/lib/public/route-head"');
    expect(ENTRY_SERVER_TSX).toContain('from "@/lib/public/head-serialize"');
    expect(ENTRY_SERVER_TSX).toContain("buildRouteHead(url, pageData");
    expect(ENTRY_SERVER_TSX).toContain("serializeHead(model)");
    expect(ENTRY_SERVER_TSX).toContain("return { html, head, lang: model.lang };");
  });
});

describe("PRERENDER_MJS (build-time prerender script)", () => {
  it("installs jsdom globals before importing the SSR bundle", () => {
    const jsdomIdx = PRERENDER_MJS.indexOf("globalThis.window");
    const importIdx = PRERENDER_MJS.indexOf('import("./dist-ssr/entry-server.js")');
    expect(jsdomIdx).toBeGreaterThan(-1);
    expect(importIdx).toBeGreaterThan(-1);
    // Globals MUST be set before the dynamic import (DOMPurify captures window at load).
    expect(jsdomIdx).toBeLessThan(importIdx);
  });

  it("injects rendered markup into the #root div", () => {
    expect(PRERENDER_MJS).toContain('id="root"');
    expect(PRERENDER_MJS).toContain("getRoutes");
    expect(PRERENDER_MJS).toContain("index.html");
  });

  it("splices the per-route <head> into the ROUTE_HEAD marker region", () => {
    expect(PRERENDER_MJS).toContain("ROUTE_HEAD:START");
    expect(PRERENDER_MJS).toContain("ROUTE_HEAD:END");
    // Destructures the new render() return and splices head via a function replacer.
    expect(PRERENDER_MJS).toContain("const { html: appHtml, head, lang } = await render(route);");
    expect(PRERENDER_MJS).toContain("HEAD_RE");
  });

  it("rewrites <html lang> per route from the render() lang", () => {
    expect(PRERENDER_MJS).toContain("HTML_LANG_RE");
    expect(PRERENDER_MJS).toContain('<html lang="');
  });

  it("prerenders a dist/404.html hard-404 body from the * NotFound route", () => {
    // server.js serves this file with a 404 status for unknown paths (no soft-404).
    expect(PRERENDER_MJS).toContain('"404.html"');
    // Rendered from a multi-segment sentinel so it falls through to <Route path="*">.
    expect(PRERENDER_MJS).toContain('render("/__404__/__")');
  });
});

describe("SITE_CONFIG", () => {
  it("exports getSiteBaseUrl function", () => {
    expect(SITE_CONFIG).toContain("getSiteBaseUrl");
  });

  it("exports getAbsoluteUrl function", () => {
    expect(SITE_CONFIG).toContain("getAbsoluteUrl");
  });
});

describe("generateIndexHtml — dynamic URL resolution script", () => {
  it("never emits import.meta (parse-fatal in a classic <script>)", () => {
    const html = generateIndexHtml({ title: "T", canonical_url: "https://example.com" }, {});
    expect(html).not.toContain("import.meta");
  });

  it("inlines the generate-time base from pageData.canonical_url when siteConfig is absent", () => {
    // The real export path (generate-export.ts) calls this without a siteConfig.
    const html = generateIndexHtml({ title: "T", canonical_url: "https://example.com/" }, {});
    // Trailing slash stripped, injected into the classic script as a JSON string literal.
    expect(html).toContain('var base = "https://example.com";');
  });

  it("prefers siteConfig.canonicalUrl over pageData.canonical_url", () => {
    const html = generateIndexHtml(
      { title: "T", canonical_url: "https://from-page.com" },
      { canonicalUrl: "https://from-config.com" },
    );
    expect(html).toContain('var base = "https://from-config.com";');
  });

  it("emits an empty base (window.location.origin fallback) when no canonical is available", () => {
    const html = generateIndexHtml({ title: "T" }, {});
    expect(html).toContain('var base = "";');
    expect(html).toContain("window.location.origin");
  });

  it("keeps the per-route pathname logic and data-dynamic-url stamping", () => {
    const html = generateIndexHtml({ title: "T", canonical_url: "https://example.com" }, {});
    expect(html).toContain("window.location.pathname");
    expect(html).toContain('[data-dynamic-url="true"]');
  });

  it("normalizes a malformed canonical base for the dynamic-url script", () => {
    const html = generateIndexHtml({ title: "T", canonical_url: "https:/example.com" }, {});
    expect(html).toContain('var base = "https://example.com";');
  });

  // W-C1: a canonical_url crafted with a literal `</script>` (a legal URL path segment)
  // used to break out of the inline <script> at the HTML-tokenizer level once
  // normalizeSiteBaseUrl returned the raw input and the sink only `'`-escaped it —
  // corrupting every exported index.html while the export was reported as a success.
  it("neutralizes a </script> breakout attempt in canonical_url, with no raw </script> in the payload", () => {
    const malicious = "https://x.com/</script><script>alert(1)</script>";
    const html = generateIndexHtml({ title: "T", canonical_url: malicious }, {});

    // The dynamic-url script block must stay intact — parseable as a single classic
    // <script>, not truncated/split by an injected close tag.
    const scriptOpen = html.indexOf("<script>\n      (function() {");
    const scriptClose = html.indexOf("</script>", scriptOpen);
    expect(scriptOpen).toBeGreaterThan(-1);
    const scriptBody = html.slice(scriptOpen, scriptClose);
    expect(scriptBody).not.toContain("</script");
    expect(scriptBody).not.toContain("<script>alert(1)");

    // JSDOM must parse the document without the attacker's script becoming its own
    // sibling <script> node injected into <head> (which would prove the breakout
    // succeeded) — "alert(1)" merely appearing as inert text *inside* the legitimate
    // base-URL script's quoted JSON string is expected and harmless.
    const document = new JSDOM(html).window.document;
    const scripts = Array.from(document.querySelectorAll("script"));
    expect(scripts.some((s) => s.textContent?.trim() === "alert(1)")).toBe(false);

    // The base URL still round-trips as a real, well-formed origin+path (percent-encoded
    // angle brackets, no raw "<"/">") rather than being dropped entirely.
    expect(html).toMatch(/var base = "https:\/\/x\.com\/%3C\/script%3E[^"]*";/);
    expect(html).not.toMatch(/var base = "[^"]*[<>][^"]*";/);
  });

  it("neutralizes a trailing backslash in canonical_url without breaking the script sink", () => {
    const html = generateIndexHtml({ title: "T", canonical_url: "https://example.com/path\\" }, {});
    const scriptOpen = html.indexOf("<script>\n      (function() {");
    const scriptClose = html.indexOf("</script>", scriptOpen);
    expect(scriptOpen).toBeGreaterThan(-1);
    const scriptBody = html.slice(scriptOpen, scriptClose);
    expect(scriptBody).not.toContain("</script");
    expect(html).toMatch(/var base = "https:\/\/example\.com\/[^"]*";/);
  });
});

describe("generateIndexHtml — ROUTE_HEAD marker region", () => {
  it("wraps the per-route SEO tags (title/description/canonical/OG/JSON-LD) in markers", () => {
    const html = generateIndexHtml({ title: "T", seo_description: "D" });
    const start = html.indexOf("<!--ROUTE_HEAD:START-->");
    const end = html.indexOf("<!--ROUTE_HEAD:END-->");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const region = html.slice(start, end);
    expect(region).toContain("<title>T</title>");
    expect(region).toContain('content="D"');
    expect(region).toContain('rel="canonical"');
    expect(region).toContain("og:title");
    expect(region).toContain("application/ld+json");
  });

  it("keeps charset/viewport, favicon, theme-color, preconnects OUTSIDE the markers", () => {
    const html = generateIndexHtml({ title: "T", favicon: "/fav.png" });
    const beforeStart = html.slice(0, html.indexOf("<!--ROUTE_HEAD:START-->"));
    expect(beforeStart).toContain('<meta charset="UTF-8" />');
    expect(beforeStart).toContain('name="viewport"');
    expect(beforeStart).toContain('rel="icon"');
    expect(beforeStart).toContain('name="theme-color"');
    expect(beforeStart).toContain('rel="preconnect"');
  });

  it("keeps the dynamic-url script and analytics snippets OUTSIDE (after) the markers", () => {
    const html = generateIndexHtml({
      title: "T",
      posthog_enabled: true,
      cookie_consent_enabled: true,
      posthog_api_key: "phc_abc123",
    });
    const afterEnd = html.slice(html.indexOf("<!--ROUTE_HEAD:END-->"));
    expect(afterEnd).toContain("Dynamic URL Resolution Script");
    expect(afterEnd).toContain("posthog.init('phc_abc123'");
  });
});

describe("Static page templates", () => {
  it("INDEX_PAGE imports PublicLanding", () => {
    expect(INDEX_PAGE).toContain("PublicLanding");
  });

  it("SECTION_PAGE imports SectionPagePreview", () => {
    expect(SECTION_PAGE).toContain("SectionPagePreview");
  });

  it("blog templates list live posts newest first, localise dates and thread navbar personalisation", () => {
    expect(BLOG_PAGE).toContain("publishedBlogPostsNewestFirst(blogPosts)");
    expect(BLOG_PAGE).not.toContain('toLocaleDateString("en-US"');
    expect(BLOG_POST_PAGE).not.toContain('toLocaleDateString("en-US"');
    for (const tpl of [BLOG_PAGE, BLOG_POST_PAGE]) {
      expect(tpl).toContain("formatBlogDate(dateString, (pageData as any).default_language");
      expect(tpl).toContain("{...buildNavbarProps(pageData as any)}");
    }
    // The post page hands the page to BlogPostContent so the optional CTA button renders.
    expect(BLOG_POST_PAGE).toContain("page={pageData as any}");
  });

  it("BLOG_PAGE imports BlogIndexContent", () => {
    expect(BLOG_PAGE).toContain("BlogIndexContent");
  });

  it("BLOG_POST_PAGE builds its floating button with the shared builder, like every other page", () => {
    expect(BLOG_POST_PAGE).toContain('import { buildFloatingCtaProps } from "@/lib/public/cta-props";');
    expect(BLOG_POST_PAGE).toContain("const floatingCtaProps = buildFloatingCtaProps(pageData as any, colors, styles);");
    // The label gate is the builder's label (an unlabelled social icon is named after its
    // network), and no prop is hand-built: a local copy is how the shells drifted apart.
    expect(BLOG_POST_PAGE).toContain("(pageData as any).floating_cta_all_pages && floatingCtaProps.label && (");
    expect(BLOG_POST_PAGE).toContain("<FloatingCTA {...floatingCtaProps} onCTAClick={handleFloatingCTA} />");
    expect(BLOG_POST_PAGE).not.toContain("(pageData as any).floating_cta_label");
  });

  it("BLOG_POST_PAGE imports BlogPostContent", () => {
    expect(BLOG_POST_PAGE).toContain("BlogPostContent");
  });

  it("NOT_FOUND_PAGE renders 404", () => {
    expect(NOT_FOUND_PAGE).toContain("404");
  });
});

// Anti-reimplementation guard (drift detector #3): the exported page wrappers must
// stay THIN and delegate to the shared renderers (PublicLanding / SectionPagePreview),
// NOT fork section-rendering logic into template strings — otherwise the exported site
// would drift from the editor's live render as sections evolve.
describe("Exported page wrappers delegate to shared renderers (no reimplementation)", () => {
  it("INDEX_PAGE renders <PublicLanding> and does not inline section rendering", () => {
    expect(INDEX_PAGE).toContain("<PublicLanding");
    // Must not fork the renderer or import section components directly.
    expect(INDEX_PAGE).not.toContain("SectionRenderer");
    expect(INDEX_PAGE).not.toMatch(/switch\s*\(/);
    expect(INDEX_PAGE).not.toContain("react.lazy");
    expect(INDEX_PAGE.toLowerCase()).not.toContain("lazy(");
  });

  it("SECTION_PAGE renders <SectionPagePreview> and does not inline section rendering", () => {
    expect(SECTION_PAGE).toContain("<SectionPagePreview");
    expect(SECTION_PAGE).not.toContain("SectionRenderer");
    expect(SECTION_PAGE).not.toMatch(/switch\s*\(/);
    expect(SECTION_PAGE.toLowerCase()).not.toContain("lazy(");
  });
});

// The exported wrappers must gate unknown slugs on the real <NotFound/> page (matching
// server.js's 404 response) rather than a soft-404 placeholder or a redirect to home.
describe("Exported wrappers render the real 404 page for unknown paths (no soft-404)", () => {
  it("SECTION_PAGE gates unknown slugs against child_pages and renders <NotFound/>", () => {
    expect(SECTION_PAGE).toContain('import NotFound from "./NotFound"');
    expect(SECTION_PAGE).toContain("child_pages");
    expect(SECTION_PAGE).toContain("<NotFound");
    // No longer bounces unknown slugs back to the homepage.
    expect(SECTION_PAGE).not.toContain("Navigate");
  });

  it("BLOG_POST_PAGE renders <NotFound/> for an unknown post slug", () => {
    expect(BLOG_POST_PAGE).toContain('import NotFound from "./NotFound"');
    expect(BLOG_POST_PAGE).toContain("if (!post)");
    expect(BLOG_POST_PAGE).toContain("<NotFound");
    // The old inline soft-404 placeholder is gone.
    expect(BLOG_POST_PAGE).not.toContain("Post not found");
  });
});

// ── generateSitemapXml ────────────────────────────────────────────────────────

describe("generateSitemapXml", () => {
  it.each([false, true])("emits the authored Blog landing once, respecting noindex=%s", (noindex) => {
    const xml = generateSitemapXml({ canonical_url: "https://example.com",
      child_pages: [{ slug: "blog", noindex }],
    }, [{ slug: "article", published: true }]);
    expect(xml?.match(/<loc>https:\/\/example.com\/blog<\/loc>/g) ?? []).toHaveLength(noindex ? 0 : 1);
    expect(xml).toContain("<loc>https://example.com/blog/article</loc>");
  });

  it("returns a string starting with the XML declaration", () => {
    const xml = generateSitemapXml({}, []);
    expect(xml).not.toBeNull();
    expect(xml!.trim()).toMatch(/^<\?xml/);
  });

  it("includes the root URL as the first <loc>", () => {
    const xml = generateSitemapXml({ canonical_url: "https://example.com" }, []);
    expect(xml).toContain("<loc>https://example.com</loc>");
  });

  it("adds child page URLs with priority 0.8", () => {
    const pageData = {
      canonical_url: "https://example.com",
      child_pages: [{ slug: "about" }, { slug: "contact" }],
    };
    const xml = generateSitemapXml(pageData, []);
    expect(xml).toContain("https://example.com/about");
    expect(xml).toContain("https://example.com/contact");
    expect(xml).toContain("<priority>0.8</priority>");
  });

  it("excludes child pages flagged noindex", () => {
    const pageData = {
      canonical_url: "https://example.com",
      child_pages: [{ slug: "about" }, { slug: "ads-landing", noindex: true }],
    };
    const xml = generateSitemapXml(pageData, []);
    expect(xml).toContain("https://example.com/about");
    expect(xml).not.toContain("ads-landing");
  });

  it("adds <lastmod> (updated_at) to blog posts and keeps the given (newest-first) order", () => {
    const xml = generateSitemapXml({ canonical_url: "https://example.com" }, [
      { slug: "newer", published: true, updated_at: "2026-10-13T08:00:00+02:00" },
      { slug: "older", published: true, updated_at: "bogus" },
    ])!;
    expect(xml).toContain(
      "<loc>https://example.com/blog/newer</loc>\n    <lastmod>2026-10-13T06:00:00.000Z</lastmod>",
    );
    expect(xml.indexOf("/blog/newer")).toBeLessThan(xml.indexOf("/blog/older"));
    // Unparseable timestamp → no lastmod (never an invalid one).
    expect(xml).toContain("<loc>https://example.com/blog/older</loc>\n    <priority>");
  });

  it("adds blog index and individual post URLs", () => {
    const pageData = { canonical_url: "https://example.com" };
    const blogData = [{ slug: "post-one", published: true }, { slug: "post-two", published: true }];
    const xml = generateSitemapXml(pageData, blogData);
    expect(xml).toContain("https://example.com/blog");
    expect(xml).toContain("https://example.com/blog/post-one");
    expect(xml).toContain("https://example.com/blog/post-two");
    expect(xml).toContain("<priority>0.6</priority>");
  });

  it("excludes blog posts where published is false", () => {
    const pageData = { canonical_url: "https://example.com" };
    const blogData = [{ slug: "draft", published: false }, { slug: "live", published: true }];
    const xml = generateSitemapXml(pageData, blogData);
    expect(xml).not.toContain("draft");
    expect(xml).toContain("live");
  });

  it("escapes HTML entities in the canonical URL", () => {
    // normalizeSiteBaseUrl now serializes to origin+pathname only (query/hash dropped —
    // a sitemap/canonical base has no business carrying a query string), so exercise
    // entity-escaping via a literal "&" in the path instead of a "?a=1&b=2" query.
    const pageData = { canonical_url: "https://example.com/a&b" };
    const xml = generateSitemapXml(pageData, []);
    expect(xml).toContain("&amp;");
  });

  it("omits blog entries when there are no published posts", () => {
    const pageData = { canonical_url: "https://example.com" };
    const xml = generateSitemapXml(pageData, []);
    expect(xml).not.toContain("/blog");
  });

  it("emits only absolute, well-formed <loc>s (never relative or https:/single-slash)", () => {
    const pageData = {
      canonical_url: "https://example.com",
      child_pages: [{ slug: "about" }],
    };
    const xml = generateSitemapXml(pageData, [{ slug: "post", published: true }]) ?? "";
    const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1] ?? "");
    expect(locs.length).toBeGreaterThan(0);
    for (const loc of locs) {
      expect(loc).toMatch(/^https:\/\/[^/]/); // absolute, real double-slash
      expect(loc.startsWith("https:/example")).toBe(false);
    }
  });

  it("repairs a malformed https:/host base into a well-formed absolute base", () => {
    const xml = generateSitemapXml({ canonical_url: "https:/example.com" }, []) ?? "";
    expect(xml).toContain("<loc>https://example.com</loc>");
    expect(xml).not.toContain("https:/example.com/"); // no single-slash artifact
  });

  it("guards an empty/missing base — emits NO relative <loc>s (empty urlset)", () => {
    const xml = generateSitemapXml({}, [{ slug: "post", published: true }]) ?? "";
    expect(xml).toContain("<urlset");
    expect(xml).not.toContain("<loc>");
    expect(xml).not.toContain("<loc>/</loc>");
  });

  it("honors siteConfig.canonicalUrl when pageData.canonical_url is unset", () => {
    const xml = generateSitemapXml({}, [], { canonicalUrl: "https://from-config.com" }) ?? "";
    expect(xml).toContain("<loc>https://from-config.com</loc>");
  });

  it("prefers siteConfig.canonicalUrl over pageData.canonical_url", () => {
    const xml =
      generateSitemapXml(
        { canonical_url: "https://from-page.com" },
        [],
        { canonicalUrl: "https://from-config.com" },
      ) ?? "";
    expect(xml).toContain("<loc>https://from-config.com</loc>");
    expect(xml).not.toContain("from-page.com");
  });

  it("emits an empty urlset when the site-wide index toggle is off (robots_index === false)", () => {
    const xml = generateSitemapXml(
      {
        canonical_url: "https://example.com",
        robots_index: false,
        child_pages: [{ slug: "about" }],
      },
      [{ slug: "post", published: true }],
    );
    expect(xml).toContain("<urlset");
    expect(xml).not.toContain("<loc>");
  });
});

// ── generateRobotsTxt ─────────────────────────────────────────────────────────

describe("generateRobotsTxt", () => {
  it("includes Sitemap directive when canonical_url starts with http", () => {
    const robots = generateRobotsTxt({ canonical_url: "https://example.com" });
    expect(robots).toContain("Sitemap: https://example.com/sitemap.xml");
  });

  it("omits Sitemap directive when canonical_url is missing", () => {
    const robots = generateRobotsTxt({});
    expect(robots).not.toContain("Sitemap");
    expect(robots).toContain("Allow: /");
  });

  it("omits Sitemap directive when canonical_url is a relative path", () => {
    const robots = generateRobotsTxt({ canonical_url: "/my-site" });
    expect(robots).not.toContain("Sitemap");
  });

  it("always includes Allow: / for all user agents", () => {
    expect(generateRobotsTxt({})).toContain("User-agent: *\nAllow: /");
    expect(generateRobotsTxt({ canonical_url: "https://example.com" })).toContain("Allow: /");
  });

  it("honors siteConfig.canonicalUrl and normalizes a malformed base", () => {
    expect(
      generateRobotsTxt({}, { canonicalUrl: "https:/example.com" }),
    ).toContain("Sitemap: https://example.com/sitemap.xml");
  });

  it("disallows all crawling and omits Sitemap when the site-wide index toggle is off", () => {
    const robots = generateRobotsTxt({
      canonical_url: "https://example.com",
      robots_index: false,
    });
    expect(robots).toBe("User-agent: *\nDisallow: /\n");
    expect(robots).not.toContain("Allow");
    expect(robots).not.toContain("Sitemap");
  });
});

// ── generateIndexHtml ─────────────────────────────────────────────────────────

describe("generateIndexHtml", () => {
  it("returns a string starting with <!DOCTYPE html>", () => {
    const html = generateIndexHtml({});
    expect(html.trimStart()).toMatch(/^<!DOCTYPE html>/i);
  });

  it("injects the page title into <title>", () => {
    const html = generateIndexHtml({ title: "My Dance Studio" });
    expect(html).toContain("<title>My Dance Studio</title>");
  });

  it("escapes HTML special characters in the title tag", () => {
    const html = generateIndexHtml({ title: "Salsa & 'Bachata' <3" });
    expect(html).toContain("<title>Salsa &amp; &#039;Bachata&#039; &lt;3</title>");
  });

  it("reduces a tag-bearing title to plain text in the title tag", () => {
    const html = generateIndexHtml({ title: "<script>alert('xss')</script>" });
    expect(html).toContain("<title>alert(&#039;xss&#039;)</title>");
  });

  it("uses the default title 'Website' when title is absent", () => {
    const html = generateIndexHtml({});
    expect(html).toContain("<title>Website</title>");
  });

  it("sets the meta description", () => {
    const html = generateIndexHtml({ seo_description: "Best dance classes in town" });
    expect(html).toContain('content="Best dance classes in town"');
  });

  it("sets the og:title from og_title if provided", () => {
    const html = generateIndexHtml({ title: "Fallback", og_title: "OG Title Override" });
    expect(html).toContain('content="OG Title Override"');
  });

  it("includes og:image and twitter:image tags when ogImage is provided via siteConfig", () => {
    const html = generateIndexHtml({}, { ogImage: "https://example.com/og.jpg" });
    expect(html).toContain("og:image");
    expect(html).toContain("twitter:image");
    expect(html).toContain("https://example.com/og.jpg");
  });

  it("omits og:image and twitter:image when no image is present", () => {
    const html = generateIndexHtml({ seo_image: "" });
    expect(html).not.toContain("og:image");
  });

  it("normalizes favicon path with leading slash when not absolute", () => {
    // An allowlisted asset tree (/media) exercised without a leading slash — the
    // normalizer adds the slash; non-allowlisted rooted paths fall back to the default
    // (covered by the traversal/allowlist test below).
    const html = generateIndexHtml({ favicon: "media/favicon.ico" });
    expect(html).toContain('href="/media/favicon.ico"');
  });

  it("passes through absolute favicon URLs unchanged", () => {
    const html = generateIndexHtml({ favicon: "https://cdn.example.com/fav.png" });
    expect(html).toContain('href="https://cdn.example.com/fav.png"');
  });

  it("points <link rel=icon> at the resolved favicon source, never at the root /favicon.ico", () => {
    // /favicon.ico IS emitted (per-site, by buildFaviconIcoFile) but the <link> must
    // reference the real favicon source directly, not the root probe path.
    const html = generateIndexHtml({});
    expect(html).not.toContain('href="/favicon.ico"');
  });

  it("falls back to the site logo as favicon when no favicon is set", () => {
    const html = generateIndexHtml({ logo: "https://cdn.example.com/logo.png" });
    expect(html).toContain('rel="icon"');
    expect(html).toContain('href="https://cdn.example.com/logo.png"');
  });

  it("resolveRawFavicon honours siteConfig.favicon → page.favicon → page.logo → empty", () => {
    expect(resolveRawFavicon({ favicon: "p.png", logo: "l.png" }, { favicon: "cfg.png" })).toBe("cfg.png");
    expect(resolveRawFavicon({ favicon: "p.png", logo: "l.png" })).toBe("p.png");
    expect(resolveRawFavicon({ logo: "l.png" })).toBe("l.png");
    expect(resolveRawFavicon({})).toBe("");
  });

  it("falls back to the bundled SDC favicon when neither favicon nor logo is set", () => {
    const html = generateIndexHtml({});
    expect(html).toContain('href="/branding/sdc-favicon.png"');
  });

  it("prefers an explicit favicon over the logo", () => {
    const html = generateIndexHtml({
      favicon: "https://cdn.example.com/fav.png",
      logo: "https://cdn.example.com/logo.png",
    });
    expect(html).toContain('href="https://cdn.example.com/fav.png"');
    expect(html).not.toContain('href="https://cdn.example.com/logo.png"');
  });

  it("emits an icon type matching the favicon extension", () => {
    expect(generateIndexHtml({ favicon: "/media/icon.svg" })).toContain(
      '<link rel="icon" type="image/svg+xml" href="/media/icon.svg" />',
    );
    expect(generateIndexHtml({ favicon: "/media/icon.ico" })).toContain(
      '<link rel="icon" type="image/x-icon" href="/media/icon.ico" />',
    );
    // Default (png) for the bundled fallback.
    expect(generateIndexHtml({})).toContain(
      '<link rel="icon" type="image/png" href="/branding/sdc-favicon.png" />',
    );
  });

  it("derives the icon type for data-URI and query-stringed favicon paths", () => {
    expect(generateIndexHtml({ favicon: "data:image/x-icon;base64,AAAA" })).toContain(
      'type="image/x-icon"',
    );
    // A cache-busted URL must not confuse the extension check.
    expect(generateIndexHtml({ favicon: "/media/fav.svg?v=2" })).toContain(
      'type="image/svg+xml"',
    );
  });

  it("normalizeFaviconPath rejects traversal + non-allowlisted rooted paths, passing safe forms through", () => {
    const DEFAULT = "/branding/sdc-favicon.png";
    // Empty → SDC default.
    expect(normalizeFaviconPath("")).toBe(DEFAULT);
    // `favicon`/`logo` are owner-controlled and reach a readFileSync sink: any `..`
    // segment (path traversal → arbitrary worker file read → secret exfiltration) or a
    // rooted path outside the export-shipped asset trees falls back to the safe default.
    expect(normalizeFaviconPath("../../../../etc/passwd")).toBe(DEFAULT);
    expect(normalizeFaviconPath("/../../proc/self/environ")).toBe(DEFAULT);
    expect(normalizeFaviconPath("/media/../../etc/passwd")).toBe(DEFAULT);
    expect(normalizeFaviconPath("/etc/passwd")).toBe(DEFAULT);
    expect(normalizeFaviconPath("/brand/icon.png")).toBe(DEFAULT);
    // Allowlisted asset trees and remote/data forms pass through unchanged.
    expect(normalizeFaviconPath("/media/x.png")).toBe("/media/x.png");
    expect(normalizeFaviconPath("/branding/sdc-favicon.png")).toBe(DEFAULT);
    expect(normalizeFaviconPath("https://cdn.example.com/fav.png")).toBe(
      "https://cdn.example.com/fav.png",
    );
    expect(normalizeFaviconPath("data:image/png;base64,AAAA")).toBe("data:image/png;base64,AAAA");
    // Relative (no leading slash) allowlisted path gets the leading slash added.
    expect(normalizeFaviconPath("media/x.png")).toBe("/media/x.png");
  });

  it("embeds the lang attribute from default_language", () => {
    const html = generateIndexHtml({ default_language: "fr" });
    expect(html).toContain('<html lang="fr">');
  });

  it("defaults lang to 'en'", () => {
    const html = generateIndexHtml({});
    expect(html).toContain('<html lang="en">');
  });

  it("includes the noscript crawler fallback with the page title", () => {
    const html = generateIndexHtml({ title: "Tango Festival" });
    expect(html).toContain("<noscript>");
    expect(html).toContain("Tango Festival");
  });

  it("noscript fallback carries NO <h1> (the real page owns the single H1)", () => {
    const html = generateIndexHtml({ title: "Tango Festival", tagline: "Dance all night" });
    const noscript = /<noscript>([\s\S]*?)<\/noscript>/.exec(html)?.[1] ?? "";
    expect(noscript).toContain("Tango Festival");
    expect(noscript).toContain("Dance all night");
    expect(noscript).not.toMatch(/<h[1-6]\b/i);
    // The title is still shown, as a non-heading element.
    expect(noscript).toContain("<p><strong>Tango Festival</strong></p>");
    // And nothing outside <noscript> in the shell is an h1 either.
    expect(html.replace(/<noscript>[\s\S]*?<\/noscript>/g, "")).not.toMatch(/<h1\b/i);
  });

  describe("business JSON-LD geo + opening hours", () => {
    const orgOf = (extra: Record<string, unknown>) => {
      const html = generateIndexHtml({ title: "Clinica", business_name: "Clinica Ando", business_type: "medical", ...extra });
      const document = new JSDOM(html).window.document;
      const schemas = JSON.parse(document.querySelector('[data-schema-org="true"]')?.textContent ?? "[]") as Record<string, unknown>[];
      return schemas.find((s) => s["@type"] === "MedicalBusiness");
    };

    it("emits geo only when both coordinates are valid, mirroring schema-org.ts", () => {
      expect(orgOf({ business_latitude: "38.8403", business_longitude: -0.1252 })?.geo).toEqual({
        "@type": "GeoCoordinates",
        latitude: 38.8403,
        longitude: -0.1252,
      });
      expect(orgOf({ business_latitude: "38.8403" })).not.toHaveProperty("geo");
      expect(orgOf({ business_latitude: "95", business_longitude: "1" })).not.toHaveProperty("geo");
      expect(orgOf({ business_latitude: "x", business_longitude: "1" })).not.toHaveProperty("geo");
    });

    it("emits openingHoursSpecification for valid rows only", () => {
      const org = orgOf({
        business_opening_hours: [
          { days: ["Tuesday", "Monday"], opens: "09:00", closes: "13:00" },
          { days: ["Monday"], opens: "9:00", closes: "13:00" },
          { days: [], opens: "09:00", closes: "13:00" },
        ],
      });
      expect(org?.openingHoursSpecification).toEqual([
        {
          "@type": "OpeningHoursSpecification",
          dayOfWeek: ["Monday", "Tuesday"],
          opens: "09:00",
          closes: "13:00",
        },
      ]);
      expect(orgOf({ business_opening_hours: [] })).not.toHaveProperty("openingHoursSpecification");
    });

    it("does not emit geo/hours for an event business type", () => {
      const html = generateIndexHtml({
        business_name: "Fest",
        business_type: "dance_event",
        start_date: "2026-09-01",
        business_latitude: "1",
        business_longitude: "1",
        business_opening_hours: [{ days: ["Monday"], opens: "09:00", closes: "10:00" }],
      });
      expect(html).not.toContain("GeoCoordinates");
      expect(html).not.toContain("OpeningHoursSpecification");
    });
  });

  it("generates JSON-LD WebSite schema", () => {
    const html = generateIndexHtml({ title: "Salsa Studio" });
    expect(html).toContain('"@type":"WebSite"');
    expect(html).toContain("application/ld+json");
  });

  it("generates JSON-LD Organization schema when business_name is set", () => {
    const html = generateIndexHtml({ business_name: "Acme Dance Co." });
    expect(html).toContain('"@type":"Organization"');
    expect(html).toContain("Acme Dance Co.");
  });

  it("generates JSON-LD DanceEvent schema for an event business type with a start_date", () => {
    const html = generateIndexHtml({ title: "Bachata Congress", business_type: "dance_event", start_date: "2026-09-01" });
    expect(html).toContain('"@type":"DanceEvent"');
  });

  it("does not emit a DanceEvent for a non-event business type that carries a start_date", () => {
    // Mirrors src/lib/public/schema-org.ts: the event block gates on an event
    // business type, not merely the presence of a start date.
    const html = generateIndexHtml({ title: "Studio", business_type: "dance_school", start_date: "2026-09-01" });
    expect(html).not.toContain('"@type":"DanceEvent"');
  });

  it("does not derive a DanceSchool from a location section (mirrors the canonical builder)", () => {
    const html = generateIndexHtml({
      sections: [
        { type: "location", show: true, content: { venueName: "The Studio", address: "123 Main St" } },
      ],
    });
    expect(html).not.toContain('"@type":"DanceSchool"');
  });

  describe("TicketTailor CDN head hints", () => {
    it("omits the TicketTailor preconnect on pages with no ticket_tailor section", () => {
      const html = generateIndexHtml({ title: "T" });
      expect(html).not.toContain("cdn.tickettailor.com");
    });

    it("emits preconnect + dns-prefetch when a ticket_tailor section is present", () => {
      const html = generateIndexHtml({
        title: "T",
        sections: [{ type: "ticket_tailor", show: true, content: {} }],
      });
      expect(html).toContain('rel="preconnect" href="https://cdn.tickettailor.com"');
      expect(html).toContain('rel="dns-prefetch" href="https://cdn.tickettailor.com"');
    });

    it("also warms the www.tickettailor.com iframe origin (checkout app)", () => {
      const html = generateIndexHtml({
        title: "T",
        sections: [{ type: "ticket_tailor", show: true, content: {} }],
      });
      expect(html).toContain('rel="preconnect" href="https://www.tickettailor.com"');
      expect(html).toContain('rel="dns-prefetch" href="https://www.tickettailor.com"');
    });

    it("never emits a rel=preload for widget.js (it is lazy-loaded on scroll)", () => {
      const html = generateIndexHtml({
        title: "T",
        sections: [{ type: "ticket_tailor", show: true, content: {} }],
      });
      expect(html).not.toContain('rel="preload"');
      expect(html).not.toContain("widget.js");
    });

    it("omits the hint when the only ticket_tailor section is hidden (show:false)", () => {
      const html = generateIndexHtml({
        title: "T",
        sections: [{ type: "ticket_tailor", show: false, content: {} }],
      });
      expect(html).not.toContain("cdn.tickettailor.com");
    });
  });

  it("includes navigation links in the noscript fallback", () => {
    const pageData = {
      title: "Home",
      child_pages: [{ slug: "about", label: "About" }],
    };
    const html = generateIndexHtml(pageData);
    expect(html).toContain('href="/about"');
    expect(html).toContain("About");
  });

  describe("PostHog analytics injection", () => {
    const enabled = {
      posthog_enabled: true,
      cookie_consent_enabled: true,
      posthog_api_key: "phc_abc123",
    };

    it("injects the PostHog snippet when enabled with a key", () => {
      const html = generateIndexHtml(enabled);
      expect(html).toContain("posthog.init('phc_abc123'");
      expect(html).toContain("persistence:analytics===true?'localStorage+cookie':'memory'");
    });

    it("initializes with the modern defaults snapshot", () => {
      const html = generateIndexHtml(enabled);
      expect(html).toContain("defaults:'2026-05-30'");
    });

    it("defaults the api_host to EU cloud when unset", () => {
      const html = generateIndexHtml(enabled);
      expect(html).toContain("api_host:'https://eu.i.posthog.com'");
    });

    it("uses a provided https api_host", () => {
      const html = generateIndexHtml({ ...enabled, posthog_api_host: "https://us.i.posthog.com" });
      expect(html).toContain("api_host:'https://us.i.posthog.com'");
    });

    it("omits the snippet when posthog is disabled", () => {
      const html = generateIndexHtml({ ...enabled, posthog_enabled: false });
      expect(html).not.toContain("posthog.init");
    });

    it("omits the snippet when the cookie banner is disabled (defensive backstop)", () => {
      const html = generateIndexHtml({ ...enabled, cookie_consent_enabled: false });
      expect(html).not.toContain("posthog.init");
    });

    it("omits the snippet when no key is set", () => {
      const html = generateIndexHtml({ ...enabled, posthog_api_key: "" });
      expect(html).not.toContain("posthog.init");
    });

    it("sanitizes the key so it cannot break out of the JS string", () => {
      const html = generateIndexHtml({ ...enabled, posthog_api_key: "phc_x'});alert(1)//" });
      // Quotes/parens/semicolons stripped → only the safe token chars remain.
      expect(html).toContain("posthog.init('phc_xalert1'");
      expect(html).not.toContain("alert(1)");
    });

    it("falls back to the EU host for a non-https api_host", () => {
      const html = generateIndexHtml({ ...enabled, posthog_api_host: "javascript:alert(1)" });
      expect(html).toContain("api_host:'https://eu.i.posthog.com'");
    });

    it("disables session recording", () => {
      const html = generateIndexHtml(enabled);
      expect(html).toContain("disable_session_recording:true");
    });

    it("captures unless opted out in the default (cookieless) mode", () => {
      const html = generateIndexHtml(enabled);
      expect(html).toContain("opt_out_capturing_by_default:analytics===false");
    });

    it("holds capture until consent in consent-first mode", () => {
      const html = generateIndexHtml({ ...enabled, posthog_consent_mode: "consent-first" });
      expect(html).toContain("opt_out_capturing_by_default:analytics!==true");
    });

    it("sanitizes the host so it cannot break out of the JS string", () => {
      const html = generateIndexHtml({
        ...enabled,
        posthog_api_host: "https://evil.example.com'});alert(1)//",
      });
      expect(html).not.toContain("alert(1)");
      // A URL with an illegal single-quote char is rejected → EU fallback.
      expect(html).toContain("api_host:'https://eu.i.posthog.com'");
    });
  });

  describe("Meta Pixel injection", () => {
    const enabled = {
      meta_pixel_enabled: true,
      cookie_consent_enabled: true,
      meta_pixel_id: "123456789",
    };

    it("injects the pixel id marker when enabled with an id", () => {
      const html = generateIndexHtml(enabled);
      expect(html).toContain("window.__metaPixelId='123456789'");
    });

    it("does not load fbevents.js or fire events in the head (consent-first)", () => {
      const html = generateIndexHtml(enabled);
      expect(html).not.toContain("fbevents.js");
      expect(html).not.toContain("fbq('init'");
      expect(html).not.toContain("fbq('track'");
    });

    it("emits no <noscript> tracking image (cannot be consent-gated)", () => {
      const html = generateIndexHtml(enabled);
      expect(html).not.toContain("facebook.com/tr");
    });

    it("omits the marker when the pixel is disabled", () => {
      const html = generateIndexHtml({ ...enabled, meta_pixel_enabled: false });
      expect(html).not.toContain("__metaPixelId");
    });

    it("omits the marker when the cookie banner is disabled (defensive backstop)", () => {
      const html = generateIndexHtml({ ...enabled, cookie_consent_enabled: false });
      expect(html).not.toContain("__metaPixelId");
    });

    it("omits the marker when no id is set", () => {
      const html = generateIndexHtml({ ...enabled, meta_pixel_id: "" });
      expect(html).not.toContain("__metaPixelId");
    });

    it("sanitizes the id to digits only so it cannot break out of the JS string", () => {
      const html = generateIndexHtml({ ...enabled, meta_pixel_id: "123'});alert()//456" });
      // Everything but the digits is stripped.
      expect(html).toContain("window.__metaPixelId='123456'");
      expect(html).not.toContain("alert");
    });
  });

  describe("Google tags (GA4 + Ads) injection", () => {
    const enabled = {
      google_tags_enabled: true,
      cookie_consent_enabled: true,
      ga4_measurement_id: "G-ABC123",
      google_ads_id: "AW-987654",
      google_ads_conversion_label: "abcDEF",
    };

    it("injects the GA4, Ads, and conversion-label markers when enabled", () => {
      const html = generateIndexHtml(enabled);
      expect(html).toContain("window.__ga4Id='G-ABC123'");
      expect(html).toContain("window.__googleAdsId='AW-987654'");
      expect(html).toContain("window.__googleAdsConversionLabel='abcDEF'");
    });

    it("does not load gtag.js or fire config in the head (consent-first)", () => {
      const html = generateIndexHtml(enabled);
      expect(html).not.toContain("googletagmanager.com/gtag/js");
      expect(html).not.toContain("gtag('config'");
    });

    it("injects with GA4 only (no Ads id)", () => {
      const html = generateIndexHtml({ ...enabled, google_ads_id: "", google_ads_conversion_label: "" });
      expect(html).toContain("window.__ga4Id='G-ABC123'");
      expect(html).not.toContain("__googleAdsId");
      expect(html).not.toContain("__googleAdsConversionLabel");
    });

    it("omits the conversion label when no Ads id is set", () => {
      const html = generateIndexHtml({ ...enabled, google_ads_id: "" });
      expect(html).not.toContain("__googleAdsConversionLabel");
    });

    it("injects only valid per-site GA4 lead event names, and only with a GA4 id", () => {
      const named = { ...enabled, ga4_lead_event: "generar_lead", ga4_lead_whatsapp_event: "bad name';alert(1)//", ga4_lead_phone_event: "" };
      const html = generateIndexHtml(named);
      expect(html).toContain('window.__ga4LeadEvents={"lead":"generar_lead"};');
      expect(html).not.toContain("alert");
      expect(generateIndexHtml(enabled)).not.toContain("__ga4LeadEvents");
      expect(generateIndexHtml({ ...named, ga4_measurement_id: "" })).not.toContain("__ga4LeadEvents");
    });

    it("injects the phone conversion label (sanitized) only alongside an Ads id", () => {
      const withPhone = { ...enabled, google_ads_phone_conversion_label: "pbMx<CK>Spz_g-1" };
      expect(generateIndexHtml(withPhone)).toContain("window.__googleAdsPhoneConversionLabel='pbMxCKSpz_g-1'");
      expect(generateIndexHtml(enabled)).not.toContain("__googleAdsPhoneConversionLabel");
      expect(generateIndexHtml({ ...withPhone, google_ads_id: "" })).not.toContain(
        "__googleAdsPhoneConversionLabel",
      );
    });

    it("omits all markers when Google tags are disabled", () => {
      const html = generateIndexHtml({ ...enabled, google_tags_enabled: false });
      expect(html).not.toContain("__ga4Id");
      expect(html).not.toContain("__googleAdsId");
    });

    it("omits all markers when the cookie banner is disabled (defensive backstop)", () => {
      const html = generateIndexHtml({ ...enabled, cookie_consent_enabled: false });
      expect(html).not.toContain("__ga4Id");
    });

    it("omits all markers when neither a GA4 nor an Ads id is set", () => {
      const html = generateIndexHtml({ ...enabled, ga4_measurement_id: "", google_ads_id: "" });
      expect(html).not.toContain("__ga4Id");
      expect(html).not.toContain("__googleAdsId");
    });

    it("sanitizes ids so they cannot break out of the JS string", () => {
      const html = generateIndexHtml({
        ...enabled,
        ga4_measurement_id: "G-AB'};alert()//C",
        google_ads_id: "AW-12'};alert()//3",
        google_ads_conversion_label: "lab'};alert()//el",
      });
      expect(html).toContain("window.__ga4Id='G-ABalertC'");
      expect(html).toContain("window.__googleAdsId='AW-12alert3'");
      expect(html).toContain("window.__googleAdsConversionLabel='labalertel'");
      expect(html).not.toContain("alert()");
    });
  });
});

// ── generateAppTsx ────────────────────────────────────────────────────────────

describe("generateAppTsx", () => {
  it("includes Blog and BlogPost routes when hasBlog is true", () => {
    const tsx = generateAppTsx({}, true);
    expect(tsx).toContain("Blog");
    expect(tsx).toContain("/blog");
    expect(tsx).toContain("/blog/:slug");
  });

  it("excludes Blog routes when hasBlog is false", () => {
    const tsx = generateAppTsx({}, false);
    expect(tsx).not.toContain('import Blog from');
    expect(tsx).not.toContain('path="/blog"');
    expect(tsx).not.toContain('path="/blog/:slug"');
  });

  it("always includes Index and SectionPage routes", () => {
    const tsx = generateAppTsx({}, false);
    expect(tsx).toContain("<Index");
    expect(tsx).toContain("<SectionPage");
  });

  it("adds the /podium route and its lazy chunk only when hasPodium is true", () => {
    const off = generateAppTsx({}, false, false, false);
    expect(off).not.toContain('path="/podium"');
    expect(off).not.toContain("@/pages/Podium");
    const on = generateAppTsx({}, false, false, true);
    expect(on).toContain('<Route path="/podium"');
    expect(on).toContain('const Podium = lazyWithReload(() => import("@/pages/Podium"));');
    // The /podium route must precede the /:slug catch so it is never read as a page slug.
    expect(on.indexOf('path="/podium"')).toBeLessThan(on.indexOf('path="/:slug"'));
  });

  it("always includes the NotFound catch-all route", () => {
    const tsx = generateAppTsx({}, false);
    expect(tsx).toContain("<NotFound");
  });

  it("includes ErrorBoundary wrapping the app", () => {
    const tsx = generateAppTsx({}, false);
    expect(tsx).toContain("ErrorBoundary");
  });

  it("never renders the raw error message or stack (no SEO/internals leak)", () => {
    const tsx = generateAppTsx({}, false);
    expect(tsx).not.toContain("error?.stack");
    expect(tsx).not.toContain("error.stack");
    expect(tsx).not.toContain("state.error?.message");
  });

  it("words the error fallback in the site's language (ui-strings, <html lang>), not hard-coded English", () => {
    const tsx = generateAppTsx({}, false);
    expect(tsx).toContain('import { t as uiString } from "@/lib/public/ui-strings";');
    expect(tsx).toContain("document.documentElement.lang");
    for (const key of ["chromeErrorTitle", "chromeErrorBody", "chromeErrorRefresh"]) {
      expect(tsx).toContain(`uiString("${key}", lang)`);
    }
    expect(tsx).not.toContain("Something went wrong");
    expect(tsx).not.toMatch(/>\s*Refresh\s*</);
  });

  it("detects chunk-load errors and recovers via a guarded reload instead of an error screen", () => {
    const tsx = generateAppTsx({}, false);
    expect(tsx).toContain("isChunkLoadError");
    expect(tsx).toContain("dynamically imported module");
    expect(tsx).toContain("recoverFromStaleChunk");
    // Chunk error → render nothing (reload in flight), not the error card.
    expect(tsx).toContain("if (this.state.isChunkError) return null;");
  });

  it("mounts ScrollManager so client-side page changes reset scroll", () => {
    const tsx = generateAppTsx({}, false);
    expect(tsx).toContain("<ScrollManager />");
    expect(tsx).toContain('from "@/components/public/ScrollManager"');
  });

  it("defaults the page transition to 800ms (relaxing) when unset", () => {
    const tsx = generateAppTsx({}, false);
    expect(tsx).toContain("<PageTransition durationMs={800}>");
  });

  it("uses 800ms for the relaxing page transition", () => {
    const tsx = generateAppTsx({ page_transition: "relaxing" }, false);
    expect(tsx).toContain("<PageTransition durationMs={800}>");
  });

  it("uses 400ms for the sharp page transition", () => {
    const tsx = generateAppTsx({ page_transition: "sharp" }, false);
    expect(tsx).toContain("<PageTransition durationMs={400}>");
  });

  it("disables the page transition (0ms) when set to none", () => {
    const tsx = generateAppTsx({ page_transition: "none" }, false);
    expect(tsx).toContain("<PageTransition durationMs={0}>");
  });

  // R3-H1: author Script/Shortcode code is inert unless an ancestor opts in. The
  // exported site is the one place that does, so every exported route must sit
  // inside the RUN provider or published Script blocks would silently stop running.
  it.each([
    ["plain", false, false],
    ["blog", true, false],
    ["app with /manage", true, true],
  ])("wraps every route of the %s export in the RUN author-scripts provider", (_label, hasBlog, hasManage) => {
    const tsx = generateAppTsx({}, hasBlog, hasManage);
    expect(tsx).toContain(
      'import { AuthorScriptsProvider, RUN_AUTHOR_SCRIPTS } from "@/components/public/AuthorScriptsContext";',
    );
    const open = tsx.indexOf("<AuthorScriptsProvider value={RUN_AUTHOR_SCRIPTS}>");
    const close = tsx.indexOf("</AuthorScriptsProvider>");
    expect(open).toBeGreaterThan(-1);
    expect(open).toBeLessThan(tsx.indexOf("<Routes>"));
    expect(close).toBeGreaterThan(tsx.indexOf("</Routes>"));
  });
});

// ── canonicalHostFromUrl ──────────────────────────────────────────────────────

describe("canonicalHostFromUrl", () => {
  it("extracts the host from an absolute canonical URL", () => {
    expect(canonicalHostFromUrl("https://www.example.com/")).toBe("www.example.com");
    expect(canonicalHostFromUrl("https://example.com/path?x=1")).toBe("example.com");
    expect(canonicalHostFromUrl("http://sub.example.com:8080/")).toBe("sub.example.com:8080");
  });

  it("returns '' for missing, relative, or unparseable values", () => {
    expect(canonicalHostFromUrl(undefined)).toBe("");
    expect(canonicalHostFromUrl(null)).toBe("");
    expect(canonicalHostFromUrl("")).toBe("");
    expect(canonicalHostFromUrl("/relative/path")).toBe("");
    expect(canonicalHostFromUrl("not a url")).toBe("");
    expect(canonicalHostFromUrl(42)).toBe("");
  });
});

// ── staffHostFromUrl ──────────────────────────────────────────────────────────

describe("staffHostFromUrl", () => {
  it("takes the host of an https origin", () => {
    expect(staffHostFromUrl("https://staff.festival.com")).toBe("staff.festival.com");
    expect(staffHostFromUrl(" https://Fest-Staff.up.railway.app/ ")).toBe("fest-staff.up.railway.app");
  });

  it("returns '' for anything that is not an https origin", () => {
    for (const value of [undefined, null, 42, "", "http://staff.festival.com", "https://staff.festival.com/manage", "staff.festival.com", "https://u:p@staff.festival.com"]) {
      expect(staffHostFromUrl(value), String(value)).toBe("");
    }
  });
});

// ── generateServerJs (exported site's Express server) ─────────────────────────

describe("generateServerJs", () => {
  it("bakes the live-scores URL (empty = disabled; the proxy behaviour is in express-server.runtime.test.ts)", () => {
    const js = generateServerJs("", [], [], {}, "https://media.example.com/pages/p1/live/scores.json");
    expect(js).toContain('const LIVE_SCORES_URL = "https://media.example.com/pages/p1/live/scores.json";');
    expect(generateServerJs()).toContain('const LIVE_SCORES_URL = "";');
  });

  it("bakes the wristband profile page's look (the route behaviour is in express-server.runtime.test.ts)", () => {
    const js = generateServerJs("", [], [], {}, "", {}, { siteName: "Fest", logo: "", lang: "es", accent: "#1b62f3", fontHeading: "Orbitron", teams: [], artists: [] });
    expect(js).toContain('const PROFILE_PAGE = {"siteName":"Fest","logo":"","lang":"es","accent":"#1b62f3","fontHeading":"Orbitron","teams":[],"artists":[]};');
    expect(generateServerJs()).toContain("const PROFILE_PAGE = {};");
  });

  it("derives the profile page's look from the page (app name, language, accent, heading font, teams)", () => {
    expect(profilePageConfig({ title: "Site", app_name: "Fest App", default_language: "es", color_background: "0 0% 100%", color_text: "0 0% 20%", color_primary: "#ff0000", font_heading: "Orbitron", logo: "https://media.example/logo.png" }))
      .toEqual({ siteName: "Fest App", logo: "https://media.example/logo.png", lang: "es", accent: "#ff0000", fontHeading: "Orbitron", teams: [], artists: [] });
    expect(profilePageConfig({ title: "Site" })).toEqual({ siteName: "Site", logo: "", lang: "en", accent: "hsl(222 90% 53%)", fontHeading: "Outfit", teams: [], artists: [] });
  });

  it("bakes the Schedule artists with a photo as keys (name + aliases) + photo + link card, deduped across sections", () => {
    const home = { type: "schedule", content: { artists: [{ name: "Ana García", aliases: "Ana, La Niña", photo: "https://m/ana.jpg", size: 120, linkImage: "https://m/ana-card.jpg", linkUrl: "https://ana.example" }, { name: "No Photo" }] } };
    const sub = { type: "schedule", content: { artists: [{ name: "ana garcía", aliases: "Ana, La Niña", photo: "https://m/ana2.jpg" }, { name: "Bea", photo: "https://m/bea.webp" }] } };
    expect(profilePageConfig({ title: "Site", sections: [home], child_pages: [{ sections: [sub] }] }).artists).toEqual([
      { keys: ["ana garcía", "ana", "la niña"], photo: "https://m/ana.jpg", linkImage: "https://m/ana-card.jpg", linkUrl: "https://ana.example" },
      { keys: ["bea"], photo: "https://m/bea.webp", linkImage: "", linkUrl: "" },
    ]);
  });

  it("merges the teams of every Schedule section by name: a section without emblems never hides the shield", () => {
    const scoreboard = { type: "schedule", content: { teams: [{ name: "Spin", color: "#E040FB", background: "https://m/spin-art.webp" }, { name: "Piroufae" }] } };
    const full = { type: "schedule", content: { teams: [{ name: " spin ", fullName: "Spinvokers Syndicate", emblem: "https://m/spin (1).webp", color: "#000" }, { name: "Nova", emblem: "https://m/n.webp" }] } };
    expect(profilePageConfig({ title: "Site", sections: [scoreboard], child_pages: [{ sections: [full] }] }).teams).toEqual([
      { name: "Spin", fullName: "Spinvokers Syndicate", color: "#E040FB", emblem: "https://m/spin (1).webp", background: "https://m/spin-art.webp" },
      { name: "Piroufae", fullName: "", color: "", emblem: "", background: "" },
      { name: "Nova", fullName: "", color: "", emblem: "https://m/n.webp", background: "" },
    ]);
  });

  it("takes the teams of the first Schedule section with teams, the page's own first, then a sub-page's", () => {
    const team = { id: "p", name: "Piroufae", fullName: "The Piroufae Collective", color: "#1FAF7B", emblem: "https://m/e.webp", background: "https://m/b.webp", points: 5 };
    const sub = { sections: [{ type: "schedule", content: { teams: [team, { id: "x" }] } }] };
    expect(profilePageConfig({ title: "Site", sections: [{ type: "hero", content: {} }], child_pages: [sub] }).teams)
      .toEqual([{ name: "Piroufae", fullName: "The Piroufae Collective", color: "#1FAF7B", emblem: "https://m/e.webp", background: "https://m/b.webp" }]);
  });

  it("bakes the canonical host as the default, overridable by CANONICAL_HOST env", () => {
    const js = generateServerJs("www.example.com");
    expect(js).toContain('const CANONICAL_HOST = process.env.CANONICAL_HOST || "www.example.com";');
  });

  it("ships a no-op default when no canonical host is provided", () => {
    const js = generateServerJs();
    // still emits the middleware, but the baked default is empty → disabled unless env set
    expect(js).toContain('const CANONICAL_HOST = process.env.CANONICAL_HOST || "";');
  });

  it("escapes the baked host so it cannot break out of the JS string literal", () => {
    const js = generateServerJs('evil".attack');
    // JSON.stringify keeps it a single safe string literal
    expect(js).toContain('process.env.CANONICAL_HOST || "evil\\".attack";');
  });

  it("does not let one marker's substituted value hijack a later marker (single-pass defense-in-depth)", () => {
    // canonicalHost is baked FIRST (earliest marker in the template) and, if the four
    // substitutions were done as sequential re-scanning .replace() calls, this literal
    // marker text landing inside the CANONICAL_HOST string would be picked up by the
    // later FORM_CONFIGS .replace() call instead of the real FORM_CONFIGS marker —
    // corrupting the baked host AND leaving the real marker unsubstituted. A single
    // pass over the ORIGINAL template (matches located before any substitution is
    // inserted) must not exhibit this.
    const injectedHost = '/*SCAFFOLD:FORM_CONFIGS*/ {}';
    const formConfigs = { foo: { notificationEmail: "owner@example.com" } };
    const js = generateServerJs(injectedHost, [], [], formConfigs);

    // The injected marker-lookalike text is baked verbatim (just JSON-escaped) as the
    // CANONICAL_HOST value — untouched by the FORM_CONFIGS substitution.
    expect(js).toContain(
      `process.env.CANONICAL_HOST || ${JSON.stringify(injectedHost)};`,
    );
    // The REAL FORM_CONFIGS marker still gets the real, correctly-substituted value —
    // not corrupted or left unsubstituted by the injected marker-lookalike text above.
    expect(js).toContain(`const FORM_CONFIGS = ${JSON.stringify(formConfigs)};`);
  });

  it("bakes the path excludes as the default (env override + skip behaviour: express-server.runtime.test.ts)", () => {
    const js = generateServerJs("clinicaando.es", ["/landing-suelo-pelvico-avanzada"]);
    // baked default is the JSON-stringified exclude list
    expect(js).toContain(': ["/landing-suelo-pelvico-avanzada"])');
  });

  it("bakes an empty exclude list by default (no path exceptions)", () => {
    const js = generateServerJs("www.example.com");
    // default baked list is empty → nothing is excluded from the canonical redirect
    expect(js).toContain(": [])");
  });

  it("escapes baked exclude paths so they cannot break out of the JS array literal", () => {
    const js = generateServerJs("clinicaando.es", ['/evil"]);attack']);
    // JSON.stringify keeps the array a single safe literal
    expect(js).toContain('["/evil\\"]);attack"]');
  });

  it("bakes the configured recipients into an allowlist (normalized, deduped)", () => {
    const js = generateServerJs("www.example.com", [], ["  Owner@Example.com ", "owner@example.com"]);
    // normalized to a single lowercased entry
    expect(js).toContain('const ALLOWED_RECIPIENTS = new Set(["owner@example.com"]);');
  });

  it("limits an IP after its budget and keeps limiting it for the rest of the window", () => {
    const { makeWindowLimiter } = loadGeneratedLimiter(generateServerJs("www.example.com"));
    const limited = makeWindowLimiter({ windowMs: 1_000, max: 5, maxKeys: 100 });

    for (let request = 0; request < 5; request += 1) expect(limited("203.0.113.1")).toBe(false);
    for (let request = 0; request < 1_000; request += 1) expect(limited("203.0.113.1")).toBe(true);
    expect(limited("203.0.113.2")).toBe(false);
  });

  it("sweeps expired windows: the address starts over once its window has ended", () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1_000);
    const { makeWindowLimiter } = loadGeneratedLimiter(generateServerJs("www.example.com"));
    const limited = makeWindowLimiter({ windowMs: 1_000, max: 1, maxKeys: 100 });
    expect(limited("203.0.113.1")).toBe(false);
    expect(limited("203.0.113.1")).toBe(true);

    now.mockReturnValue(2_001);
    expect(limited("203.0.113.1")).toBe(false);
    now.mockRestore();
  });

  it("evicts the OLDEST entry at the cap instead of refusing a new key", () => {
    const { makeWindowLimiter } = loadGeneratedLimiter(generateServerJs("www.example.com"));
    const limited = makeWindowLimiter({ windowMs: 60_000, max: 1, maxKeys: 3 });
    for (const ip of ["198.51.100.1", "198.51.100.2", "198.51.100.3"]) expect(limited(ip)).toBe(false);

    // a fourth visitor is served and takes the oldest slot (.1)...
    expect(limited("198.51.100.4")).toBe(false);
    // ...the entries that were not the oldest are still counted...
    expect(limited("198.51.100.3")).toBe(true);
    expect(limited("198.51.100.4")).toBe(true);
    // ...and the evicted one simply starts a fresh window.
    expect(limited("198.51.100.1")).toBe(false);
  });

  it("never refuses a new visitor however many addresses flood the table", () => {
    const { makeWindowLimiter } = loadGeneratedLimiter(generateServerJs("www.example.com"));
    const limited = makeWindowLimiter({ windowMs: 60_000, max: 1, maxKeys: 10 });
    for (let n = 0; n < 500; n += 1) expect(limited(`10.0.${Math.floor(n / 256).toString()}.${(n % 256).toString()}`)).toBe(false);
  });

  it("keys IPv6 by its /64 and IPv4 (also IPv4-mapped) by the full address", () => {
    const { limiterKey } = loadGeneratedLimiter(generateServerJs("www.example.com"));
    expect(limiterKey("203.0.113.9")).toBe("203.0.113.9");
    expect(limiterKey("::ffff:203.0.113.9")).toBe("203.0.113.9");
    expect(limiterKey("2001:db8:abcd:12::1")).toBe("2001:db8:abcd:12");
    expect(limiterKey("2001:0DB8:ABCD:0012:ffff:ffff:ffff:ffff")).toBe("2001:db8:abcd:12");
    expect(limiterKey("2001:db8::1")).toBe("2001:db8:0:0");
    expect(limiterKey("2001:db8:0:0:5::")).toBe("2001:db8:0:0");
    expect(limiterKey("::1")).toBe("0:0:0:0");
    expect(limiterKey("fe80::1%eth0")).toBe("fe80:0:0:0");
    expect(limiterKey("64:ff9b::192.0.2.33")).toBe("64:ff9b:0:0");
    // two different /64s stay apart
    expect(limiterKey("2001:db8:abcd:12::1")).not.toBe(limiterKey("2001:db8:abcd:13::1"));
  });

  it("derives the client address like the editor: X-Real-IP on Railway only, never X-Forwarded-For", () => {
    const js = generateServerJs("www.example.com");
    const req = (headers: Record<string, string>) => ({ headers, socket: { remoteAddress: "10.1.2.3" } });
    const railway = loadGeneratedLimiter(js, { RAILWAY_ENVIRONMENT_ID: "env" });
    expect(railway.clientIp(req({ "x-real-ip": " 203.0.113.9 ", "x-forwarded-for": "198.51.100.1, 10.9.9.9" }))).toBe("203.0.113.9");
    expect(railway.clientIp(req({ "x-real-ip": "2001:db8::1" }))).toBe("2001:db8::1");
    expect(railway.clientIp(req({ "x-real-ip": "junk, 1.2.3.4" }))).toBe("10.1.2.3");
    expect(railway.clientIp(req({ "x-forwarded-for": "198.51.100.1" }))).toBe("10.1.2.3");

    const elsewhere = loadGeneratedLimiter(js);
    expect(elsewhere.clientIp(req({ "x-real-ip": "203.0.113.9" }))).toBe("10.1.2.3");
  });

  it("bakes an empty recipient allowlist when no recipient is configured", () => {
    const js = generateServerJs("www.example.com");
    expect(js).toContain("const ALLOWED_RECIPIENTS = new Set([]);");
  });

  // CB-1: String.prototype.replace() interprets $$, $&, $`, $' and $n as
  // substitution patterns in a REPLACEMENT STRING (even for a plain-string
  // search). formConfigs carries USER-EDITABLE form content (field labels
  // etc.), so a label containing one of those sequences (e.g. "Price in $'s")
  // used to corrupt the generated server.js. Function replacers are inserted
  // literally, with no pattern interpretation — verify that holds for all 4
  // baked-in values, and that the corrupted-vs-fixed distinction is real.
  it("safely substitutes form config field labels containing $-patterns", async () => {
    const dangerousLabel = "Price in $'s, plus $& and $` too";
    const formConfigs = {
      section1: {
        notificationEmail: "owner@example.com",
        emailSubject: "New submission",
        formTitle: "Contact",
        pageTitle: "Home",
        fields: [{ id: "price", label: dangerousLabel, required: false }],
      },
    };
    const js = generateServerJs("www.example.com", [], ["owner@example.com"], formConfigs);

    // The label round-trips byte-for-byte through the baked FORM_CONFIGS literal.
    const captured = js.match(/const FORM_CONFIGS = (.+);\n/)?.[1];
    expect(captured).toBeDefined();
    const bakedFormConfigs = JSON.parse(captured as string) as typeof formConfigs;
    expect(bakedFormConfigs.section1.fields[0]?.label).toBe(dangerousLabel);

    // And the generated file is still syntactically valid (a corrupted
    // replacement can silently truncate/garble the JSON and break parsing).
    const dir = mkdtempSync(join(tmpdir(), "scaffold-form-dollar-"));
    const file = join(dir, "server.mjs");
    try {
      writeFileSync(file, js);
      await expect(runFile(process.execPath, ["--check", file])).resolves.toBeDefined();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// ── generateLlmsTxt ───────────────────────────────────────────────────────────

describe("scheduled blog posts (sitemap, llms.txt, server.js entries)", () => {
  const page = { title: "Fest", canonical_url: "https://fest.example/" };
  const later = { slug: "later", title: "Later [post]", published_at: "2099-01-01T09:00:00.000Z", updated_at: "2026-11-18T10:00:00.000Z" };
  const live = { slug: "live", title: "Live post", published: true, updated_at: "2026-11-18T10:00:00.000Z" };

  it("lists /blog before the first post is out, but never the scheduled post itself", () => {
    const xml = generateSitemapXml(page, [], {}, true) ?? "";
    expect(xml).toContain("<loc>https://fest.example/blog</loc>");
    expect(xml).not.toContain("/blog/later");
    expect(generateSitemapXml(page, [], {}, false)).not.toContain("/blog</loc>");
    const txt = generateLlmsTxt(page, [], {}, true);
    expect(txt).toContain("## Blog\n- [Blog](https://fest.example/blog)\n");
    expect(generateLlmsTxt(page, [], {}, false)).not.toContain("## Blog");
  });

  it("gives each scheduled post the entries a published post gets", () => {
    const [entry] = scheduledBlogServerEntries(page, [later]);
    expect(entry).toMatchObject({ slug: "later", at: Date.parse(later.published_at), post: later });
    // Same <url> and line as when it is a published post.
    expect(generateSitemapXml(page, [{ ...later, published: true }])).toContain(entry?.sitemap);
    expect(generateLlmsTxt(page, [{ ...later, published: true }])).toContain(`${entry?.llms ?? "?"}\n`);
    expect(entry?.llms).toBe("- [Later \\[post\\]](https://fest.example/blog/later)");
    expect(generateSitemapXml(page, [live])).not.toContain("later");
  });

  it("lists nothing for a site-wide noindex site, and skips posts without a slug or date", () => {
    const [entry] = scheduledBlogServerEntries({ ...page, robots_index: false }, [later]);
    expect(entry?.sitemap).toBe("");
    expect(entry?.llms).toBe("");
    expect(scheduledBlogServerEntries(page, [{ ...later, slug: "" }, { ...later, published_at: "nope" }])).toEqual([]);
  });
});

describe("generateLlmsTxt", () => {
  it("starts with an H1 (Lighthouse llms.txt requires ≥1 H1) using the SEO/site title", () => {
    const txt = generateLlmsTxt({ seo_title: "Acme Dance", title: "ignored" }, []);
    expect(txt.startsWith("# Acme Dance\n")).toBe(true);
  });

  it("falls back to title, then a default, when seo_title is absent", () => {
    expect(generateLlmsTxt({ title: "My Site" }, []).startsWith("# My Site")).toBe(true);
    expect(generateLlmsTxt({}, []).startsWith("# Website")).toBe(true);
  });

  it("lists the videos that have a description, for assistants that cannot watch them", () => {
    const video = (id: string, content: object, more: object = {}) => ({ id, type: "video", show: true, content, ...more });
    const txt = generateLlmsTxt({
      title: "T",
      hero_background_type: "video", hero_video: "https://cdn.example/hero.mp4", hero_video_description: "Couples on a [terrace]",
      sections: [
        video("a", { videoUrl: "https://youtu.be/abc", videoDescription: "A bachata show" }),
        video("b", { videoUrl: "https://youtu.be/none" }),
        video("c", { videoUrl: "https://youtu.be/off", videoDescription: "Switched off" }, { show: false }),
        video("d", { videoUrl: "https://youtu.be/hid", videoDescription: "Not in the menu" }, { navigation_mode: "hidden" }),
        video("p", { videoUrl: "https://youtu.be/sub", videoDescription: "On a page" }, { navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "festival" }),
        video("q", { videoUrl: "https://youtu.be/pri", videoDescription: "Kept out of search" }, { navigation_mode: "hidden", hidden_location: "parent", hidden_parent_id: "private" }),
        video("private2", { videoUrl: "https://youtu.be/own", videoDescription: "Its own noindex page" }, { navigation_mode: "page", page_slug: "own" }),
        video("e", { videoUrl: "https://x.example/a) [b](https://evil.example", videoDescription: "Bad address" }),
      ],
      child_pages: [
        { slug: "festival", title: "Festival", noindex: false, section: { id: "festival" } },
        { slug: "private", title: "Private", noindex: true, section: { id: "private" } },
        { slug: "own", title: "Own", noindex: true, section: { id: "private2" } },
      ],
    }, []);
    expect(txt).toContain("## Videos\n- [Couples on a \\[terrace\\]](https://cdn.example/hero.mp4)\n- [A bachata show](https://youtu.be/abc)\n- [Not in the menu](https://youtu.be/hid)\n- [On a page](https://youtu.be/sub)\n");
    for (const left of ["none", "Switched off", "Kept out of search", "noindex", "evil"]) expect(txt).not.toContain(left);
    expect(generateLlmsTxt({ title: "T" }, [])).not.toContain("## Videos");
    const hero = { title: "T", hero_background_type: "video", hero_video: "https://cdn.example/hero.mp4", hero_video_description: "Couples" };
    expect(generateLlmsTxt({ ...hero, show_hero_section: false }, [])).not.toContain("## Videos");
    expect(generateLlmsTxt({ ...hero, hero_layout: "minimal" }, [])).not.toContain("## Videos");
    const app = generateLlmsTxt({
      title: "T", app_mode: true,
      sections: [video("a", { videoUrl: "https://youtu.be/abc", videoDescription: "On the home page" }), video("f", { videoUrl: "https://youtu.be/f", videoDescription: "On its page" }, { navigation_mode: "page", page_slug: "f" })],
      child_pages: [{ slug: "f", noindex: false, section: { id: "f" } }],
    }, []);
    expect(app).toContain("## Videos\n- [On its page](https://youtu.be/f)\n");
    expect(app).not.toContain("On the home page");
  });

  it("includes a blockquote summary from seo_description/tagline", () => {
    expect(generateLlmsTxt({ title: "T", seo_description: "Best classes" }, [])).toContain("> Best classes");
    expect(generateLlmsTxt({ title: "T", tagline: "Dance more" }, [])).toContain("> Dance more");
  });

  it("lists the home page + indexable child pages with absolute canonical URLs", () => {
    const txt = generateLlmsTxt(
      {
        title: "T",
        canonical_url: "https://www.example.com/",
        child_pages: [
          { slug: "festival", title: "Festival" },
          { slug: "studio", label: "Studio" },
        ],
      },
      [],
    );
    expect(txt).toContain("## Pages");
    expect(txt).toContain("- [T](https://www.example.com)");
    expect(txt).toContain("- [Festival](https://www.example.com/festival)");
    expect(txt).toContain("- [Studio](https://www.example.com/studio)");
  });

  it("omits noindex child pages (mirrors sitemap filtering)", () => {
    const txt = generateLlmsTxt(
      {
        title: "T",
        canonical_url: "https://www.example.com",
        child_pages: [
          { slug: "public", title: "Public" },
          { slug: "secret", title: "Secret", noindex: true },
        ],
      },
      [],
    );
    expect(txt).toContain("/public");
    expect(txt).not.toContain("/secret");
  });

  it("lists published blog posts under a Blog heading, skipping unpublished/slugless", () => {
    const txt = generateLlmsTxt({ title: "T", canonical_url: "https://www.example.com" }, [
      { slug: "hello", title: "Hello World", published: true },
      { slug: "draft", title: "Draft", published: false },
      { title: "No slug" },
    ]);
    expect(txt).toContain("## Blog");
    expect(txt).toContain("- [Blog](https://www.example.com/blog)");
    expect(txt).toContain("- [Hello World](https://www.example.com/blog/hello)");
    expect(txt).not.toContain("Draft");
    expect(txt).not.toContain("No slug");
  });

  it("uses relative URLs and omits the Blog section when data is missing", () => {
    const txt = generateLlmsTxt({ title: "Only Home" }, []);
    expect(txt).toContain("- [Only Home](/)");
    expect(txt).not.toContain("## Blog");
  });

  it("collapses newlines in labels/summary so they can't break Markdown structure", () => {
    const txt = generateLlmsTxt({ title: "A\nB", seo_description: "line1\nline2" }, []);
    expect(txt).toContain("# A B");
    expect(txt).toContain("> line1 line2");
  });

  it("emits H1-only (no Pages/Blog lists) when the site-wide index toggle is off", () => {
    const txt = generateLlmsTxt(
      {
        title: "Acme Dance",
        seo_description: "Best classes",
        canonical_url: "https://www.example.com",
        robots_index: false,
        child_pages: [{ slug: "about", title: "About" }],
      },
      [{ slug: "hello", title: "Hello World", published: true }],
    );
    expect(txt).toBe("# Acme Dance\n\n> Best classes\n");
    expect(txt).not.toContain("## Pages");
    expect(txt).not.toContain("## Blog");
    expect(txt).not.toContain("about");
    expect(txt).not.toContain("hello");
  });
});

describe("generateIndexHtml — app mode (installable app)", () => {
  it("emits no app tags for regular websites", () => {
    const html = generateIndexHtml({ title: "T" });
    expect(html).not.toContain("manifest.webmanifest");
    expect(html).not.toContain("serviceWorker");
  });

  it("links the manifest, iOS standalone meta and SW registration outside ROUTE_HEAD", () => {
    const html = generateIndexHtml({
      title: "Bachata Beyond 2026",
      app_mode: true,
      app_short_name: "B&B \"26\"",
      app_theme_color: "#080B17",
      color_background: "#ffffff",
    });
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />');
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="B&amp;B &quot;26&quot;" />');
    expect(html).toContain('<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />');
    // iOS reads the touch icon before the manifest.
    expect(html.indexOf("apple-touch-icon")).toBeLessThan(html.indexOf("manifest.webmanifest"));
    expect(html).toContain('<meta name="theme-color" content="#080B17" />');
    expect(html).toContain('navigator.serviceWorker.register("/sw.js")');
    // Outside the per-route region the prerender rewrites.
    expect(html.indexOf("manifest.webmanifest")).toBeLessThan(html.indexOf("<!--ROUTE_HEAD:START-->"));
  });

  it("falls back to the background colour for theme-color and rejects unsafe values", () => {
    const html = generateIndexHtml({ title: "T", app_mode: true, app_theme_color: "red;}x{", color_background: "#123456" });
    expect(html).toContain('<meta name="theme-color" content="#123456" />');
  });

  it("captures Chrome's early install event for the Install banner plugin unless it is off", () => {
    const capture = 'window.addEventListener("beforeinstallprompt"';
    expect(generateIndexHtml({ title: "T", app_mode: true })).toContain(capture);
    expect(generateIndexHtml({ title: "T", app_mode: true, app_install_banner: false })).not.toContain(capture);
    expect(generateIndexHtml({ title: "T" })).not.toContain(capture);
  });

  it("drops the captured install event once the app is installed (a used prompt is never re-offered)", () => {
    const html = generateIndexHtml({ title: "T", app_mode: true });
    const script = /<script>\s*(if \("serviceWorker"[\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
    expect(script).toContain('window.addEventListener("appinstalled"');
    const listeners: Record<string, (e: unknown) => void> = {};
    const win: Record<string, unknown> = {
      addEventListener: (type: string, fn: (e: unknown) => void) => { listeners[type] = fn; },
    };
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- runs the generated inline head script
    new Function("window", "navigator", "fetch", script)(win, {}, () => Promise.resolve());
    const prompt = { preventDefault: () => undefined };
    listeners.beforeinstallprompt?.(prompt);
    expect(win.__sdcInstallPrompt).toBe(prompt);
    listeners.appinstalled?.({});
    expect(win.__sdcInstallPrompt).toBeUndefined();
  });

  it("bakes the build info for the update check and live scores, apps only", () => {
    const build = { buildId: "abc", builtAt: 123, liveScores: true };
    const html = generateIndexHtml({ title: "T", app_mode: true }, {}, build);
    expect(html).toContain('window.__SDC_APP__ = {"build":"abc","builtAt":123,"liveScores":true};');
    expect(html).toContain('fetch("/version.json", { cache: "no-store" })');
    expect(html.indexOf("__SDC_APP__")).toBeLessThan(html.indexOf("<!--ROUTE_HEAD:START-->"));
    expect(generateIndexHtml({ title: "T" }, {}, build)).not.toContain("__SDC_APP__");
  });

  it("serializes the baked build info like every other inline-script JSON (a '<' cannot close the tag)", () => {
    const html = generateIndexHtml({ title: "T", app_mode: true }, {}, { buildId: "a</script><b>", builtAt: 1, liveScores: false });
    expect(html).toContain('window.__SDC_APP__ = {"build":"a\\u003c/script>\\u003cb>","builtAt":1,"liveScores":false};');
    expect(html).not.toContain("a</script>");
  });

  describe("update check", () => {
    /** Runs the app <script> against fakes; returns hooks to drive it. */
    function runUpdateCheck(serverBuild: string) {
      const html = generateIndexHtml({ title: "T", app_mode: true }, {}, { buildId: "old", builtAt: 1, liveScores: false });
      const script = /<script>\s*(if \("serviceWorker"[\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";
      const docListeners: Record<string, () => void> = {};
      const winListeners: Record<string, (e?: unknown) => void> = {};
      const intervals: Array<() => void> = [];
      const reload = vi.fn();
      const update = vi.fn();
      const document = { visibilityState: "visible", addEventListener: (t: string, fn: () => void) => { docListeners[t] = fn; } };
      const storage = new Map<string, string>();
      const sandbox = {
        window: { addEventListener: (t: string, fn: (e?: unknown) => void) => { winListeners[t] = fn; } },
        document,
        navigator: { serviceWorker: { register: () => Promise.resolve(), getRegistration: () => Promise.resolve({ update }) } },
        location: { reload },
        sessionStorage: { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => { storage.set(k, v); } },
        fetch: () => Promise.resolve({ ok: true, json: () => Promise.resolve({ build: serverBuild }) }),
        setInterval: (fn: () => void) => { intervals.push(fn); },
        Date,
      };
      runInNewContext(script, sandbox);
      const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
      return { docListeners, winListeners, intervals, reload, update, flush };
    }

    it("reloads onto a newer publish when the app comes back to the foreground", async () => {
      const app = runUpdateCheck("new");
      app.docListeners.visibilitychange?.();
      await app.flush();
      expect(app.update).toHaveBeenCalled();
      expect(app.reload).toHaveBeenCalledTimes(1);
    });

    it("stays put when the build is current", async () => {
      const app = runUpdateCheck("old");
      app.docListeners.visibilitychange?.();
      await app.flush();
      expect(app.reload).not.toHaveBeenCalled();
    });

    it("does not reload under an active user while the app stays open", async () => {
      const app = runUpdateCheck("new");
      app.intervals[0]?.();
      await app.flush();
      expect(app.reload).not.toHaveBeenCalled();
    });
  });
});
