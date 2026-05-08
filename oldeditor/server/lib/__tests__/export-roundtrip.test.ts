// @vitest-environment node
/**
 * @file export-roundtrip.test.ts
 * @description Integration test for the webapp generator export pipeline.
 *
 * Calls the real generateWebapp with realistic page data, mocking only
 * filesystem I/O (file-collector, media-embedder) while exercising the
 * actual scaffold templates, HTML generation, CSS variable injection,
 * and SEO metadata rendering.
 */
import { describe, it, expect, vi, beforeAll } from "vitest";
import type { GenerateWebappInput, GenerateWebappOutput, InMemoryFile } from "../../types";

// ── Mock filesystem collectors (no real disk access) ──────────────────────
vi.mock("../file-collector.js", () => ({
  collectPublicComponentFiles: vi.fn((): InMemoryFile[] => [
    { path: "src/components/public/Stub.tsx", content: "export {}", encoding: "utf8" },
  ]),
  collectUIComponentFiles: vi.fn((): InMemoryFile[] => [
    { path: "src/components/ui/button.tsx", content: "export {}", encoding: "utf8" },
  ]),
  collectLibFiles: vi.fn((): InMemoryFile[] => [
    { path: "src/lib/public/utils.ts", content: "export {}", encoding: "utf8" },
  ]),
  collectHookFiles: vi.fn((): InMemoryFile[] => [
    { path: "src/hooks/public/use-mobile.tsx", content: "export {}", encoding: "utf8" },
  ]),
  collectTypeFiles: vi.fn((): InMemoryFile[] => [
    { path: "src/types/page.ts", content: "export {}", encoding: "utf8" },
  ]),
  collectStaticAssets: vi.fn((): InMemoryFile[] => []),
  applyImportTransforms: vi.fn((c: string) => c),
}));

// Mock media embedder — pass page data through without network calls
vi.mock("../media-embedder.js", () => ({
  embedMedia: vi.fn(
    async (
      pageData: Record<string, unknown>,
      blogData: Array<Record<string, unknown>>,
      _exportDir: string
    ) => ({
      rewrittenPageData: { ...pageData },
      rewrittenBlogData: [...blogData],
      mediaFiles: [],
      errors: [],
    })
  ),
}));

vi.mock("../r2.js", () => ({
  isR2Available: vi.fn(() => false),
}));

// Mock export-cache so generateWebapp can call createExportDir
vi.mock("../export-cache.js", () => ({
  createExportDir: vi.fn(() => "/tmp/sdc-exports/test-export-id"),
}));

// Mock node:fs for the CSS read path used by collectIndexCss inside webapp-generator
vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    readFileSync: vi.fn((filePath: unknown, ...args: unknown[]) => {
      const p = String(filePath);
      // Stub index.css with a minimal CSS file
      if (p.endsWith("src/index.css")) {
        return "/* stub index.css */";
      }
      // For package.json reads (scaffold.ts reads this for dependency sync)
      // fall through to the real implementation
      return actual.readFileSync(p, ...(args as [any]));
    }),
    existsSync: vi.fn((filePath: unknown) => {
      const p = String(filePath);
      // The generator checks for src/index.css and src/vite-env.d.ts
      if (p.endsWith("src/index.css")) return true;
      return actual.existsSync(p);
    }),
  };
});

// ── Realistic mock page data using actual Page type field names ───────────

function createMockPageData(): Record<string, unknown> {
  return {
    id: "page-uuid-001",
    owner_id: "user-uuid-001",
    title: "Salsa Nights Dance Studio",
    tagline: "Dance with passion in the heart of Barcelona",
    location_text: "Barcelona, Spain",
    start_date: "2026-06-01",
    end_date: "2026-06-03",
    status: "published",

    // Branding
    logo: "https://example.com/logo.png",
    favicon: "/branding/sdc-favicon.png",
    hero_image: "https://example.com/hero-bg.jpg",
    hero_layout: "centered",
    hero_height: "large",

    // Colors (HSL format matching the SDC design system)
    color_primary: "350 80% 55%",
    color_secondary: "210 40% 50%",
    color_accent: "180 40% 70%",
    color_background: "120 30% 97%",
    color_text: "220 50% 20%",
    color_card_background: "0 0% 100%",
    color_secondary_text: "220 20% 50%",
    color_button_text: "0 0% 100%",
    color_link: "350 80% 55%",
    color_footer_background: "220 50% 15%",
    color_border: "220 20% 85%",
    color_hero_overlay: "0 0% 0%",

    // Typography
    font_heading: "Playfair Display",
    font_body: "Montserrat",

    // SEO metadata
    seo_title: "Salsa Nights Dance Studio | Barcelona Latin Dance",
    seo_description:
      "Join Salsa Nights for the best Latin dance classes in Barcelona. Salsa, bachata, and kizomba for all levels.",
    og_title: "Salsa Nights Dance Studio",
    og_description: "Learn to dance with passion in Barcelona",
    og_image: "https://example.com/og-image.jpg",
    canonical_url: "https://salsanights.com",
    default_language: "en",

    // Business info
    business_name: "Salsa Nights SL",
    business_email: "hello@salsanights.com",

    // Sections in a specific order — using types that match Section interface
    sections: [
      {
        id: 1001,
        type: "about",
        label: "About Our Studio",
        show: true,
        sort_order: 0,
        layout: "full-width",
        navigation_mode: "menu",
        content: {
          text: "<p>Salsa Nights was founded by professional dancers who share their love of Latin dance.</p>",
        },
      },
      {
        id: 1002,
        type: "highlights",
        label: "Our Dance Styles",
        show: true,
        sort_order: 1,
        layout: "card",
        navigation_mode: "menu",
        content: {
          highlights: [
            { text: "Salsa: Cuban and LA style" },
            { text: "Bachata: Sensual and modern" },
            { text: "Kizomba: Smooth partner dance" },
          ],
        },
      },
      {
        id: 1003,
        type: "gallery",
        label: "Photo Gallery",
        show: true,
        sort_order: 2,
        layout: "full-width",
        navigation_mode: "menu",
        content: {
          images: [
            { url: "https://example.com/photo1.jpg", altText: "Salsa class" },
            { url: "https://example.com/photo2.jpg", altText: "Bachata night" },
          ],
        },
      },
      {
        id: 1004,
        type: "location",
        label: "Find Us",
        show: true,
        sort_order: 3,
        layout: "card",
        navigation_mode: "menu",
        content: {
          venueName: "Salsa Nights Studio",
          address: "Carrer de Mallorca 123",
          city: "Barcelona",
          country: "ES",
        },
      },
      {
        id: 1005,
        type: "info",
        label: "FAQ",
        show: true,
        sort_order: 4,
        layout: "full-width",
        navigation_mode: "menu",
        content: {
          items: [
            { title: "What should I wear?", content: "Comfortable clothes and dance shoes." },
            { title: "Do I need a partner?", content: "No, we rotate partners in class." },
          ],
        },
      },
    ],

    // Social links
    social_links: [
      { platform: "instagram", url: "https://instagram.com/salsanights" },
      { platform: "facebook", url: "https://facebook.com/salsanights" },
    ],
  };
}

function createMockInput(
  overrides: Partial<GenerateWebappInput> = {}
): GenerateWebappInput {
  return {
    pageData: createMockPageData(),
    blogData: [],
    mediaBaseUrl: "https://cdn.example.com",
    supabaseUrl: "https://sb.example.com",
    supabaseAnonKey: "anon-key",
    siteConfig: {
      canonicalUrl: "https://salsanights.com",
      favicon: "/branding/sdc-favicon.png",
      ogImage: "https://example.com/og-image.jpg",
    },
    ...overrides,
  };
}

// ── Helpers ───────────────────────────────────────────────────────────────

/** Find a file in the output array by path */
function findFile(files: InMemoryFile[], path: string): InMemoryFile | undefined {
  return files.find((f) => f.path === path);
}

/** Get content of a file by path, throwing if not found */
function getContent(files: InMemoryFile[], path: string): string {
  const file = findFile(files, path);
  if (!file) {
    const available = files.map((f) => f.path).join(", ");
    throw new Error(`File "${path}" not found. Available: ${available}`);
  }
  return file.content;
}

// ── Test Suite ────────────────────────────────────────────────────────────

describe("Export roundtrip integration", () => {
  let result: GenerateWebappOutput;
  let files: InMemoryFile[];

  beforeAll(async () => {
    const { generateWebapp } = await import("../webapp-generator");
    const input = createMockInput();
    result = await generateWebapp(input, "test-export-id");
    files = result.files;
  });

  it("generates successfully", () => {
    expect(result.success).toBe(true);
    expect(files.length).toBeGreaterThan(0);
  });

  // ─────────────────────────────────────────────────────────────────────
  // 1. Section ordering preservation
  // ─────────────────────────────────────────────────────────────────────
  describe("section ordering preservation", () => {
    it("serializes sections in the same order as the input array", () => {
      const pageDataTs = getContent(files, "src/data/pageData.ts");

      // Section labels should appear in the order they were defined
      const labels = [
        "About Our Studio",
        "Our Dance Styles",
        "Photo Gallery",
        "Find Us",
        "FAQ",
      ];

      let lastIndex = -1;
      for (const label of labels) {
        const idx = pageDataTs.indexOf(label);
        expect(idx).toBeGreaterThan(
          lastIndex,
          `Section "${label}" (index ${idx}) should come after previous section (index ${lastIndex})`
        );
        lastIndex = idx;
      }
    });

    it("preserves section IDs in order", () => {
      const pageDataTs = getContent(files, "src/data/pageData.ts");

      // IDs should appear in order: 1001, 1002, 1003, 1004, 1005
      const ids = [1001, 1002, 1003, 1004, 1005];
      let lastIndex = -1;
      for (const id of ids) {
        const idx = pageDataTs.indexOf(String(id));
        expect(idx).toBeGreaterThan(lastIndex);
        lastIndex = idx;
      }
    });

    it("preserves section sort_order values", () => {
      const pageDataTs = getContent(files, "src/data/pageData.ts");
      const jsonMatch = pageDataTs.match(
        /export const pageData: Page = (.+) as Page;/s
      );
      expect(jsonMatch).toBeTruthy();
      const parsed = JSON.parse(jsonMatch![1]);
      const sortOrders = parsed.sections.map(
        (s: Record<string, unknown>) => s.sort_order
      );
      expect(sortOrders).toEqual([0, 1, 2, 3, 4]);
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // 2. Content integrity
  // ─────────────────────────────────────────────────────────────────────
  describe("content integrity", () => {
    it("index.html contains the page title", () => {
      const html = getContent(files, "index.html");
      expect(html).toContain("Salsa Nights Dance Studio");
    });

    it("index.html contains the SEO description", () => {
      const html = getContent(files, "index.html");
      expect(html).toContain(
        "Join Salsa Nights for the best Latin dance classes in Barcelona"
      );
    });

    it("pageData.ts contains the page title", () => {
      const pageDataTs = getContent(files, "src/data/pageData.ts");
      expect(pageDataTs).toContain("Salsa Nights Dance Studio");
    });

    it("pageData.ts contains the tagline", () => {
      const pageDataTs = getContent(files, "src/data/pageData.ts");
      expect(pageDataTs).toContain(
        "Dance with passion in the heart of Barcelona"
      );
    });

    it("pageData.ts contains section content text", () => {
      const pageDataTs = getContent(files, "src/data/pageData.ts");
      expect(pageDataTs).toContain(
        "Salsa Nights was founded by professional dancers"
      );
    });

    it("pageData.ts contains highlight items", () => {
      const pageDataTs = getContent(files, "src/data/pageData.ts");
      expect(pageDataTs).toContain("Cuban and LA style");
      expect(pageDataTs).toContain("Sensual and modern");
      expect(pageDataTs).toContain("Smooth partner dance");
    });

    it("pageData.ts contains location details", () => {
      const pageDataTs = getContent(files, "src/data/pageData.ts");
      expect(pageDataTs).toContain("Carrer de Mallorca 123");
      expect(pageDataTs).toContain("Barcelona");
    });

    it("pageData.ts contains FAQ items", () => {
      const pageDataTs = getContent(files, "src/data/pageData.ts");
      expect(pageDataTs).toContain("What should I wear?");
      expect(pageDataTs).toContain("Do I need a partner?");
    });

    it("pageData.ts contains social links", () => {
      const pageDataTs = getContent(files, "src/data/pageData.ts");
      expect(pageDataTs).toContain("instagram.com/salsanights");
      expect(pageDataTs).toContain("facebook.com/salsanights");
    });

    it("pageData.ts contains business information", () => {
      const pageDataTs = getContent(files, "src/data/pageData.ts");
      expect(pageDataTs).toContain("Salsa Nights SL");
      expect(pageDataTs).toContain("hello@salsanights.com");
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // 3. CSS variable injection
  // ─────────────────────────────────────────────────────────────────────
  describe("CSS variable injection", () => {
    it("injects background color as theme-color meta tag", () => {
      const html = getContent(files, "index.html");
      // The generator puts the background color in theme-color:
      // <meta name="theme-color" content="hsl(120 30% 97%)" />
      expect(html).toContain("120 30% 97%");
    });

    it("color settings are preserved in pageData.ts for runtime use", () => {
      const pageDataTs = getContent(files, "src/data/pageData.ts");
      expect(pageDataTs).toContain("350 80% 55%"); // color_primary
      expect(pageDataTs).toContain("210 40% 50%"); // color_secondary
      expect(pageDataTs).toContain("120 30% 97%"); // color_background
      expect(pageDataTs).toContain("220 50% 20%"); // color_text
    });

    it("all color fields are preserved in the serialized page data", () => {
      const pageDataTs = getContent(files, "src/data/pageData.ts");
      const jsonMatch = pageDataTs.match(
        /export const pageData: Page = (.+) as Page;/s
      );
      expect(jsonMatch).toBeTruthy();
      const parsed = JSON.parse(jsonMatch![1]);

      expect(parsed.color_primary).toBe("350 80% 55%");
      expect(parsed.color_secondary).toBe("210 40% 50%");
      expect(parsed.color_accent).toBe("180 40% 70%");
      expect(parsed.color_background).toBe("120 30% 97%");
      expect(parsed.color_text).toBe("220 50% 20%");
      expect(parsed.color_card_background).toBe("0 0% 100%");
      expect(parsed.color_button_text).toBe("0 0% 100%");
      expect(parsed.color_link).toBe("350 80% 55%");
      expect(parsed.color_footer_background).toBe("220 50% 15%");
      expect(parsed.color_border).toBe("220 20% 85%");
    });

    it("tailwind config references CSS custom properties for theming", () => {
      const tailwindConfig = getContent(files, "tailwind.config.ts");
      expect(tailwindConfig).toContain("hsl(var(--primary))");
      expect(tailwindConfig).toContain("hsl(var(--secondary))");
      expect(tailwindConfig).toContain("hsl(var(--background))");
      expect(tailwindConfig).toContain("hsl(var(--foreground))");
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // 4. Font configuration
  // ─────────────────────────────────────────────────────────────────────
  describe("font configuration", () => {
    it("heading font family is preserved in pageData.ts", () => {
      const pageDataTs = getContent(files, "src/data/pageData.ts");
      expect(pageDataTs).toContain("Playfair Display");
    });

    it("body font family is preserved in pageData.ts", () => {
      const pageDataTs = getContent(files, "src/data/pageData.ts");
      expect(pageDataTs).toContain("Montserrat");
    });

    it("tailwind config includes font family definitions", () => {
      const tailwindConfig = getContent(files, "tailwind.config.ts");
      expect(tailwindConfig).toContain("Open Sans");
      expect(tailwindConfig).toContain("var(--font-heading");
    });

    it("font fields are correctly serialized in page data", () => {
      const pageDataTs = getContent(files, "src/data/pageData.ts");
      const jsonMatch = pageDataTs.match(
        /export const pageData: Page = (.+) as Page;/s
      );
      expect(jsonMatch).toBeTruthy();
      const parsed = JSON.parse(jsonMatch![1]);
      expect(parsed.font_heading).toBe("Playfair Display");
      expect(parsed.font_body).toBe("Montserrat");
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // 5. SEO metadata
  // ─────────────────────────────────────────────────────────────────────
  describe("SEO metadata", () => {
    it("index.html has a <title> tag with the page title", () => {
      const html = getContent(files, "index.html");
      expect(html).toMatch(
        /<title>Salsa Nights Dance Studio<\/title>/
      );
    });

    it("index.html has a meta description", () => {
      const html = getContent(files, "index.html");
      expect(html).toMatch(
        /meta\s+name="description"\s+content="[^"]*Latin dance classes[^"]*"/
      );
    });

    it("index.html has Open Graph title", () => {
      const html = getContent(files, "index.html");
      expect(html).toMatch(
        /meta\s+property="og:title"\s+content="Salsa Nights Dance Studio"/
      );
    });

    it("index.html has Open Graph description", () => {
      const html = getContent(files, "index.html");
      expect(html).toMatch(
        /meta\s+property="og:description"\s+content="[^"]*passion[^"]*"/
      );
    });

    it("index.html has Open Graph image", () => {
      const html = getContent(files, "index.html");
      expect(html).toMatch(
        /meta\s+property="og:image"\s+content="[^"]*og-image\.jpg[^"]*"/
      );
    });

    it("index.html has Open Graph type", () => {
      const html = getContent(files, "index.html");
      expect(html).toMatch(
        /meta\s+property="og:type"\s+content="website"/
      );
    });

    it("index.html has Twitter Card tags", () => {
      const html = getContent(files, "index.html");
      expect(html).toMatch(
        /meta\s+name="twitter:card"\s+content="summary_large_image"/
      );
      expect(html).toMatch(
        /meta\s+name="twitter:title"\s+content="Salsa Nights Dance Studio"/
      );
    });

    it("index.html has JSON-LD structured data", () => {
      const html = getContent(files, "index.html");
      expect(html).toContain('type="application/ld+json"');
      expect(html).toContain('"@type":"WebSite"');
      expect(html).toContain('"@type":"Organization"');
      expect(html).toContain("Salsa Nights SL");
    });

    it("index.html has DanceEvent schema (start_date is set)", () => {
      const html = getContent(files, "index.html");
      expect(html).toContain('"@type":"DanceEvent"');
      expect(html).toContain("2026-06-01");
    });

    it("index.html has DanceSchool schema from location section", () => {
      const html = getContent(files, "index.html");
      expect(html).toContain('"@type":"DanceSchool"');
      expect(html).toContain("Salsa Nights Studio");
    });

    it("index.html has correct lang attribute", () => {
      const html = getContent(files, "index.html");
      expect(html).toMatch(/<html\s+lang="en">/);
    });

    it("index.html has a noscript fallback with page title", () => {
      const html = getContent(files, "index.html");
      expect(html).toContain("<noscript>");
      expect(html).toContain("Salsa Nights Dance Studio");
    });

    it("generates a sitemap.xml with the canonical URL", () => {
      const sitemap = getContent(files, "public/sitemap.xml");
      expect(sitemap).toContain("https://salsanights.com");
      expect(sitemap).toContain("<priority>1.0</priority>");
    });

    it("generates robots.txt with sitemap reference", () => {
      const robots = getContent(files, "public/robots.txt");
      expect(robots).toContain("User-agent: *");
      expect(robots).toContain("Allow: /");
      expect(robots).toContain("https://salsanights.com/sitemap.xml");
    });
  });

  // ─────────────────────────────────────────────────────────────────────
  // Additional structural checks
  // ─────────────────────────────────────────────────────────────────────
  describe("output structure", () => {
    it("includes all essential scaffold files", () => {
      const essentialPaths = [
        "package.json",
        "vite.config.ts",
        "tsconfig.json",
        "tailwind.config.ts",
        "index.html",
        "src/main.tsx",
        "src/App.tsx",
        "src/data/pageData.ts",
        "src/data/blogData.ts",
        "src/pages/Index.tsx",
        "src/pages/SectionPage.tsx",
        "src/pages/NotFound.tsx",
      ];

      for (const path of essentialPaths) {
        expect(
          findFile(files, path),
          `Expected file "${path}" to be present in output`
        ).toBeDefined();
      }
    });

    it("does not include blog pages when blogData is empty", () => {
      expect(findFile(files, "src/pages/Blog.tsx")).toBeUndefined();
      expect(findFile(files, "src/pages/BlogPost.tsx")).toBeUndefined();
    });

    it("App.tsx includes SectionPage route", () => {
      const appTsx = getContent(files, "src/App.tsx");
      expect(appTsx).toContain("SectionPage");
      expect(appTsx).toContain("/:slug");
    });
  });
});
