// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sanitizeForExport, extractChildPages } from '../webapp-generator';
import type { GenerateWebappInput, OutputFile } from '../../types';

// ── Mocks ─────────────────────────────────────────────────────────────────

vi.mock('../file-collector.js', () => ({
  collectPublicComponentFiles: vi.fn((): OutputFile[] => [
    { path: 'src/components/public/PublicLanding.tsx', content: 'export {}', encoding: 'utf8' },
  ]),
  collectUIComponentFiles: vi.fn((): OutputFile[] => [
    { path: 'src/components/ui/button.tsx', content: 'export {}', encoding: 'utf8' },
  ]),
  collectLibFiles: vi.fn((): OutputFile[] => [
    { path: 'src/lib/public/utils.ts', content: 'export {}', encoding: 'utf8' },
  ]),
  collectHookFiles: vi.fn((): OutputFile[] => [
    { path: 'src/hooks/public/use-mobile.tsx', content: 'export {}', encoding: 'utf8' },
  ]),
  collectTypeFiles: vi.fn((): OutputFile[] => [
    { path: 'src/types/page.ts', content: 'export {}', encoding: 'utf8' },
  ]),
  collectStaticAssets: vi.fn((): OutputFile[] => [
    { path: 'public/branding/sdc-symbol.png', content: 'binary', encoding: 'base64' },
  ]),
  applyImportTransforms: vi.fn((c: string) => c),
}));

vi.mock('../media-embedder.js', () => ({
  embedMedia: vi.fn(async (pageData: Record<string, unknown>, blogData: Array<Record<string, unknown>>, _exportDir: string) => ({
    rewrittenPageData: { ...pageData },
    rewrittenBlogData: [...blogData],
    mediaFiles: [
      { path: 'public/media/hero_abc123.jpg', diskPath: '/tmp/sdc-exports/test/media/hero_abc123.jpg', encoding: 'binary' as const, size: 1000 },
    ],
    errors: [],
  })),
}));

vi.mock('../r2.js', () => ({
  isR2Available: vi.fn(() => false),
}));

vi.mock('../export-cache.js', () => ({
  createExportDir: vi.fn(() => '/tmp/sdc-exports/test'),
}));

vi.mock('../../templates/scaffold.js', () => ({
  PACKAGE_JSON: '{"name":"exported-website"}',
  RAILPACK_JSON: '{"provider":"node","steps":{"build":{"commands":["npm run build","npm prune --omit=dev"]}}}',
  VITE_CONFIG: 'export default defineConfig({})',
  TSCONFIG: '{"compilerOptions":{}}',
  TSCONFIG_NODE: '{"compilerOptions":{}}',
  POSTCSS_CONFIG: 'export default {}',
  TAILWIND_CONFIG: 'export default {}',
  SERVER_JS: 'const app = express()',
  MAIN_TSX: 'ReactDOM.createRoot()',
  INDEX_PAGE: 'export default function Index(){}',
  SECTION_PAGE: 'export default function SectionPage(){}',
  NOT_FOUND_PAGE: 'export default function NotFound(){}',
  BLOG_PAGE: 'export default function Blog(){}',
  BLOG_POST_PAGE: 'export default function BlogPost(){}',
  SITE_CONFIG: 'export const getSiteBaseUrl = () => ""',
  generateIndexHtml: vi.fn(() => '<!DOCTYPE html><html><body></body></html>'),
  generateAppTsx: vi.fn(() => 'export default function App(){}'),
  generateSitemapXml: vi.fn(() => '<?xml version="1.0"?><urlset></urlset>'),
  generateRobotsTxt: vi.fn(() => 'User-agent: *\nAllow: /'),
}));

// ── Helpers ───────────────────────────────────────────────────────────────

function makeInput(overrides: Partial<GenerateWebappInput> = {}): GenerateWebappInput {
  return {
    pageData: {
      title: 'Test Site',
      tagline: 'A test website',
      sections: [],
    },
    blogData: [],
    mediaBaseUrl: 'https://example.com',
    supabaseUrl: 'https://sb.example.com',
    supabaseAnonKey: 'anon-key',
    siteConfig: {},
    ...overrides,
  };
}

// ── Tests ─────────────────────────────────────────────────────────────────

describe('webapp-generator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('sanitizeForExport', () => {
    it('converts null to undefined', () => {
      expect(sanitizeForExport(null)).toBeUndefined();
    });

    it('preserves strings', () => {
      expect(sanitizeForExport('hello')).toBe('hello');
    });

    it('preserves numbers', () => {
      expect(sanitizeForExport(42)).toBe(42);
    });

    it('preserves booleans', () => {
      expect(sanitizeForExport(true)).toBe(true);
    });

    it('removes null values from objects', () => {
      const result = sanitizeForExport({ a: 'keep', b: null, c: 123 });
      expect(result).toEqual({ a: 'keep', c: 123 });
    });

    it('sanitizes nested objects', () => {
      const result = sanitizeForExport({ nested: { value: null, ok: 'yes' } });
      expect(result).toEqual({ nested: { ok: 'yes' } });
    });

    it('sanitizes arrays', () => {
      const result = sanitizeForExport([null, 'a', null, 'b']);
      expect(result).toEqual([undefined, 'a', undefined, 'b']);
    });

    it('handles deeply nested structures', () => {
      const result = sanitizeForExport({
        level1: {
          level2: {
            level3: null,
            keep: 'value',
          },
        },
      });
      expect(result).toEqual({ level1: { level2: { keep: 'value' } } });
    });

    it('handles empty object', () => {
      expect(sanitizeForExport({})).toEqual({});
    });

    it('handles empty array', () => {
      expect(sanitizeForExport([])).toEqual([]);
    });
  });

  describe('extractChildPages', () => {
    it('returns empty array when no sections', () => {
      const result = extractChildPages({});
      expect(result).toEqual([]);
    });

    it('extracts sections with navigation_mode "page"', () => {
      const pageData = {
        sections: [
          { id: 1, navigation_mode: 'page', page_slug: 'about-us', label: 'About Us', content: {}, show: true },
          { id: 2, navigation_mode: 'inline', page_slug: '', label: 'Inline', content: {} },
        ],
      };
      const result = extractChildPages(pageData);
      expect(result).toHaveLength(1);
      expect(result[0].slug).toBe('about-us');
      expect(result[0].title).toBe('About Us');
    });

    it('extracts hidden sections with hidden_location "page"', () => {
      const pageData = {
        sections: [
          { id: 1, navigation_mode: 'hidden', hidden_location: 'page', page_slug: 'secret', label: 'Secret', content: {} },
        ],
      };
      const result = extractChildPages(pageData);
      expect(result).toHaveLength(1);
      expect(result[0].slug).toBe('secret');
    });

    it('excludes sections where show is false', () => {
      const pageData = {
        sections: [
          { id: 1, navigation_mode: 'page', page_slug: 'hidden', label: 'Hidden', content: {}, show: false },
        ],
      };
      const result = extractChildPages(pageData);
      expect(result).toHaveLength(0);
    });

    it('excludes sections without page_slug', () => {
      const pageData = {
        sections: [
          { id: 1, navigation_mode: 'page', page_slug: '', label: 'No Slug', content: {} },
        ],
      };
      const result = extractChildPages(pageData);
      expect(result).toHaveLength(0);
    });

    it('uses content.title as fallback title', () => {
      const pageData = {
        sections: [
          { id: 1, navigation_mode: 'page', page_slug: 'test', content: { title: 'Content Title' } },
        ],
      };
      const result = extractChildPages(pageData);
      expect(result[0].title).toBe('Content Title');
    });

    it('defaults to "Page" when no label or content.title', () => {
      const pageData = {
        sections: [
          { id: 1, navigation_mode: 'page', page_slug: 'test', content: {} },
        ],
      };
      const result = extractChildPages(pageData);
      expect(result[0].title).toBe('Page');
    });

    it('includes section data in result', () => {
      const section = { id: 5, navigation_mode: 'page', page_slug: 'info', label: 'Info', content: { text: 'body' } };
      const pageData = { sections: [section] };
      const result = extractChildPages(pageData);
      expect(result[0].section).toBe(section);
      expect(result[0].id).toBe(5);
    });
  });

  describe('generateWebapp', () => {
    // Dynamic import so mocks are applied first
    async function callGenerateWebapp(input: GenerateWebappInput) {
      const mod = await import('../webapp-generator');
      return mod.generateWebapp(input, 'test-export-id');
    }

    it('returns a files array on success', async () => {
      const result = await callGenerateWebapp(makeInput());
      expect(result.success).toBe(true);
      expect(Array.isArray(result.files)).toBe(true);
      expect(result.files.length).toBeGreaterThan(0);
    });

    it('includes index.html in output', async () => {
      const result = await callGenerateWebapp(makeInput());
      const indexHtml = result.files.find(f => f.path === 'index.html');
      expect(indexHtml).toBeDefined();
      expect(indexHtml!.content).toContain('<!DOCTYPE html>');
    });

    it('includes package.json in output', async () => {
      const result = await callGenerateWebapp(makeInput());
      const pkgJson = result.files.find(f => f.path === 'package.json');
      expect(pkgJson).toBeDefined();
      expect(pkgJson!.content).toContain('exported-website');
    });

    it('excludes AWS SDK packages from exported package.json', async () => {
      const result = await callGenerateWebapp(makeInput());
      const pkgJson = result.files.find(f => f.path === 'package.json');
      expect(pkgJson).toBeDefined();
      expect(pkgJson!.content).not.toContain('@aws-sdk/client-s3');
      expect(pkgJson!.content).not.toContain('@aws-sdk/s3-request-presigner');
    });

    it('includes railpack.json in output with a post-build prune step', async () => {
      const result = await callGenerateWebapp(makeInput());
      const railpack = result.files.find(f => f.path === 'railpack.json');
      expect(railpack).toBeDefined();
      const parsed = JSON.parse(railpack!.content as string);
      expect(parsed.provider).toBe('node');
      expect(parsed.steps.build.commands).toContain('npm prune --omit=dev');
    });

    it('handles page with sections', async () => {
      const input = makeInput({
        pageData: {
          title: 'Dance School',
          sections: [
            { id: 1, type: 'hero', label: 'Hero', content: { title: 'Welcome' }, show: true },
            { id: 2, type: 'info', label: 'Info', content: { text: 'About' }, show: true },
          ],
        },
      });
      const result = await callGenerateWebapp(input);
      expect(result.success).toBe(true);
      // pageData.ts should include sections in serialized data
      const pageDataFile = result.files.find(f => f.path === 'src/data/pageData.ts');
      expect(pageDataFile).toBeDefined();
      expect(pageDataFile!.content).toContain('Dance School');
    });

    it('handles page with no sections', async () => {
      const input = makeInput({
        pageData: { title: 'Empty Page' },
      });
      const result = await callGenerateWebapp(input);
      expect(result.success).toBe(true);
      const pageDataFile = result.files.find(f => f.path === 'src/data/pageData.ts');
      expect(pageDataFile).toBeDefined();
      expect(pageDataFile!.content).toContain('Empty Page');
    });

    it('includes type files from collector', async () => {
      const result = await callGenerateWebapp(makeInput());
      const typeFile = result.files.find(f => f.path === 'src/types/page.ts');
      expect(typeFile).toBeDefined();
    });

    it('includes static assets from collector', async () => {
      const result = await callGenerateWebapp(makeInput());
      const asset = result.files.find(f => f.path === 'public/branding/sdc-symbol.png');
      expect(asset).toBeDefined();
    });

    it('includes component files from collector', async () => {
      const result = await callGenerateWebapp(makeInput());
      const component = result.files.find(f => f.path === 'src/components/public/PublicLanding.tsx');
      expect(component).toBeDefined();
      const uiComponent = result.files.find(f => f.path === 'src/components/ui/button.tsx');
      expect(uiComponent).toBeDefined();
    });

    it('includes lib files from collector', async () => {
      const result = await callGenerateWebapp(makeInput());
      const libFile = result.files.find(f => f.path === 'src/lib/public/utils.ts');
      expect(libFile).toBeDefined();
    });

    it('processes media URLs and returns media files', async () => {
      const result = await callGenerateWebapp(makeInput());
      expect(Array.isArray(result.mediaFiles)).toBe(true);
      expect(result.mediaFiles.length).toBe(1);
      expect(result.mediaFiles[0].path).toContain('media/');
    });

    it('includes vite config in output', async () => {
      const result = await callGenerateWebapp(makeInput());
      const viteConfig = result.files.find(f => f.path === 'vite.config.ts');
      expect(viteConfig).toBeDefined();
      expect(viteConfig!.content).toContain('defineConfig');
    });

    it('handles errors gracefully', async () => {
      const { embedMedia } = await import('../media-embedder.js');
      vi.mocked(embedMedia).mockRejectedValueOnce(new Error('Media processing failed'));

      const result = await callGenerateWebapp(makeInput());
      expect(result.success).toBe(false);
      expect(result.errors).toBeDefined();
      expect(result.errors![0]).toContain('Media processing failed');
      expect(result.files).toEqual([]);
    });

    it('includes blog pages when blogData is provided', async () => {
      const input = makeInput({
        blogData: [
          { title: 'Post 1', slug: 'post-1', published: true, content: 'Hello' },
        ],
      });
      const result = await callGenerateWebapp(input);
      expect(result.success).toBe(true);
      const blogPage = result.files.find(f => f.path === 'src/pages/Blog.tsx');
      expect(blogPage).toBeDefined();
      const blogPostPage = result.files.find(f => f.path === 'src/pages/BlogPost.tsx');
      expect(blogPostPage).toBeDefined();
    });

    it('excludes blog pages when no blogData is provided', async () => {
      const input = makeInput({ blogData: [] });
      const result = await callGenerateWebapp(input);
      expect(result.success).toBe(true);
      const blogPage = result.files.find(f => f.path === 'src/pages/Blog.tsx');
      expect(blogPage).toBeUndefined();
    });

    it('filters out blocked hooks/index files', async () => {
      const { collectHookFiles } = await import('../file-collector.js');
      vi.mocked(collectHookFiles).mockReturnValueOnce([
        { path: 'src/hooks/public/use-mobile.tsx', content: 'export {}', encoding: 'utf8' },
        { path: 'src/hooks/index.ts', content: 'export {}', encoding: 'utf8' },
      ]);

      const result = await callGenerateWebapp(makeInput());
      expect(result.success).toBe(true);
      const blockedFile = result.files.find(f => f.path === 'src/hooks/index.ts');
      expect(blockedFile).toBeUndefined();
      const keptFile = result.files.find(f => f.path === 'src/hooks/public/use-mobile.tsx');
      expect(keptFile).toBeDefined();
    });

    it('generates blogData.ts file', async () => {
      const result = await callGenerateWebapp(makeInput());
      const blogDataFile = result.files.find(f => f.path === 'src/data/blogData.ts');
      expect(blogDataFile).toBeDefined();
      expect(blogDataFile!.content).toContain('blogPosts');
    });

    it('includes sitemap.xml and robots.txt', async () => {
      const result = await callGenerateWebapp(makeInput());
      const sitemap = result.files.find(f => f.path === 'public/sitemap.xml');
      expect(sitemap).toBeDefined();
      const robots = result.files.find(f => f.path === 'public/robots.txt');
      expect(robots).toBeDefined();
    });

    // Coverage: generateSitemapXml returns null/empty
    it('omits sitemap.xml when generator returns null', async () => {
      const { generateSitemapXml } = await import('../../templates/scaffold.js');
      vi.mocked(generateSitemapXml).mockReturnValueOnce(null as unknown as string);

      const result = await callGenerateWebapp(makeInput());
      expect(result.success).toBe(true);
      const sitemap = result.files.find(f => f.path === 'public/sitemap.xml');
      expect(sitemap).toBeUndefined();
    });

    // Coverage: media embedder returns errors (warnings)
    it('collects media errors into output errors', async () => {
      const { embedMedia } = await import('../media-embedder.js');
      vi.mocked(embedMedia).mockResolvedValueOnce({
        rewrittenPageData: { title: 'Test' },
        rewrittenBlogData: [],
        mediaFiles: [],
        errors: ['Failed to download image.jpg', 'Timeout on logo.png'],
      });

      const result = await callGenerateWebapp(makeInput());
      expect(result.success).toBe(true);
      expect(result.errors).toBeDefined();
      expect(result.errors).toContain('Failed to download image.jpg');
      expect(result.errors).toContain('Timeout on logo.png');
    });

    // Coverage: child pages extraction within generateWebapp
    it('extracts child pages and includes them in pageData', async () => {
      const input = makeInput({
        pageData: {
          title: 'Dance Site',
          sections: [
            { id: 1, type: 'about', navigation_mode: 'page', page_slug: 'about', label: 'About', content: {}, show: true },
            { id: 2, type: 'hero', navigation_mode: 'inline', label: 'Hero', content: {} },
          ],
        },
      });

      const result = await callGenerateWebapp(input);
      expect(result.success).toBe(true);
      const pageDataFile = result.files.find(f => f.path === 'src/data/pageData.ts');
      expect(pageDataFile).toBeDefined();
      expect(pageDataFile!.content).toContain('child_pages');
      expect(pageDataFile!.content).toContain('about');
    });

    // Coverage: non-Error thrown
    it('handles non-Error thrown in catch block', async () => {
      const { embedMedia } = await import('../media-embedder.js');
      vi.mocked(embedMedia).mockRejectedValueOnce('string-error');

      const result = await callGenerateWebapp(makeInput());
      expect(result.success).toBe(false);
      expect(result.errors).toBeDefined();
      expect(result.errors![0]).toBe('string-error');
    });

    // Coverage: SectionPage is included
    it('includes SectionPage in output', async () => {
      const result = await callGenerateWebapp(makeInput());
      const sectionPage = result.files.find(f => f.path === 'src/pages/SectionPage.tsx');
      expect(sectionPage).toBeDefined();
    });

    // Coverage: custom commitMessage and siteConfig
    it('passes siteConfig to generateIndexHtml', async () => {
      const { generateIndexHtml } = await import('../../templates/scaffold.js');
      const input = makeInput({
        siteConfig: {
          canonicalUrl: 'https://example.com',
          favicon: '/favicon.ico',
          ogImage: '/og.png',
        },
      });

      await callGenerateWebapp(input);
      expect(generateIndexHtml).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Test Site' }),
        expect.objectContaining({ canonicalUrl: 'https://example.com' }),
      );
    });
  });
});
