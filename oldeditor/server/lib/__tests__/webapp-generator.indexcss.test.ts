// @vitest-environment node
/**
 * Test for webapp-generator.ts line 172: collectIndexCss returns null when index.css doesn't exist
 * Uses vi.mock('node:fs') to control existsSync behavior for the CSS path.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { GenerateWebappInput, OutputFile } from '../../types';

// Mock node:fs so we can control existsSync for index.css
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    existsSync: vi.fn((p: any) => {
      const path = String(p);
      // Make index.css NOT exist to hit line 172
      if (path.endsWith('src/index.css')) return false;
      return actual.existsSync(p);
    }),
    readFileSync: actual.readFileSync,
  };
});

vi.mock('../file-collector.js', () => ({
  collectPublicComponentFiles: vi.fn((): OutputFile[] => []),
  collectUIComponentFiles: vi.fn((): OutputFile[] => []),
  collectLibFiles: vi.fn((): OutputFile[] => []),
  collectHookFiles: vi.fn((): OutputFile[] => []),
  collectTypeFiles: vi.fn((): OutputFile[] => []),
  collectStaticAssets: vi.fn((): OutputFile[] => []),
  applyImportTransforms: vi.fn((c: string) => c),
}));

vi.mock('../media-embedder.js', () => ({
  embedMedia: vi.fn(async (pageData: Record<string, unknown>, blogData: Array<Record<string, unknown>>, _exportDir: string) => ({
    rewrittenPageData: { ...pageData },
    rewrittenBlogData: [...blogData],
    mediaFiles: [],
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
  PACKAGE_JSON: '{}',
  VITE_CONFIG: '',
  TSCONFIG: '{}',
  TSCONFIG_NODE: '{}',
  POSTCSS_CONFIG: '',
  TAILWIND_CONFIG: '',
  SERVER_JS: '',
  MAIN_TSX: '',
  INDEX_PAGE: '',
  SECTION_PAGE: '',
  NOT_FOUND_PAGE: '',
  BLOG_PAGE: '',
  BLOG_POST_PAGE: '',
  SITE_CONFIG: '',
  generateIndexHtml: vi.fn(() => '<!DOCTYPE html>'),
  generateAppTsx: vi.fn(() => 'export default App'),
  generateSitemapXml: vi.fn(() => '<urlset/>'),
  generateRobotsTxt: vi.fn(() => 'User-agent: *'),
  RAILPACK_JSON: '{}',
}));

describe('webapp-generator collectIndexCss null branch (line 172)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('does not include index.css when the file does not exist', async () => {
    const { generateWebapp } = await import('../webapp-generator');

    const input: GenerateWebappInput = {
      pageData: { title: 'Test' },
      blogData: [],
      mediaBaseUrl: 'https://example.com',
      supabaseUrl: 'https://sb.example.com',
      supabaseAnonKey: 'anon-key',
      siteConfig: {},
    };

    const result = await generateWebapp(input, 'test-export-id');
    expect(result.success).toBe(true);

    // index.css should NOT be in the output because existsSync returned false
    const indexCss = result.files.find(f => f.path === 'src/index.css');
    expect(indexCss).toBeUndefined();
  });
});
