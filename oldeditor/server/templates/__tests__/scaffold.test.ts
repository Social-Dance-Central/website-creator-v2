// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock the sharedDependencies module before importing scaffold
vi.mock('../../config/sharedDependencies.js', () => ({
  EDITOR_ONLY_DEPENDENCIES: ['@supabase/supabase-js', 'jose', 'tsx'],
  EXPORT_DEV_DEPENDENCIES: ['@types/node', 'typescript', 'vite'],
  shouldIncludeInExport: vi.fn((name: string) => {
    const editorOnly = ['@supabase/supabase-js', 'jose', 'tsx'];
    return !editorOnly.includes(name);
  }),
}));

// Mock fs.readFileSync to provide a fake package.json
vi.mock('fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('fs')>();
  return {
    ...actual,
    readFileSync: vi.fn((filePath: string, encoding?: string) => {
      if (typeof filePath === 'string' && filePath.endsWith('package.json')) {
        return JSON.stringify({
          dependencies: {
            'react': '^19.0.0',
            'react-dom': '^19.0.0',
            'react-router-dom': '^7.0.0',
            'lucide-react': '^0.400.0',
            '@supabase/supabase-js': '^2.49.0',
            'jose': '^5.0.0',
            'tsx': '^4.0.0',
          },
          devDependencies: {
            '@types/node': '^22.0.0',
            'typescript': '^5.8.0',
            'vite': '^6.0.0',
          },
        });
      }
      // Fall through to real readFileSync for other files
      return actual.readFileSync(filePath, encoding as BufferEncoding);
    }),
  };
});

describe('scaffold', () => {
  let scaffold: typeof import('../scaffold');

  beforeEach(async () => {
    vi.clearAllMocks();
    // Re-import to get fresh module with mocks applied
    scaffold = await import('../scaffold');
  });

  describe('PACKAGE_JSON', () => {
    it('is a valid JSON string', () => {
      const parsed = JSON.parse(scaffold.PACKAGE_JSON);
      expect(parsed).toBeDefined();
      expect(typeof parsed).toBe('object');
    });

    it('has the expected project name', () => {
      const parsed = JSON.parse(scaffold.PACKAGE_JSON);
      expect(parsed.name).toBe('exported-website');
    });

    it('includes build scripts', () => {
      const parsed = JSON.parse(scaffold.PACKAGE_JSON);
      expect(parsed.scripts).toBeDefined();
      expect(parsed.scripts.dev).toBe('vite');
      expect(parsed.scripts.build).toContain('vite build');
      expect(parsed.scripts.start).toBe('node server.js');
    });

    it('includes shared dependencies but excludes editor-only deps', () => {
      const parsed = JSON.parse(scaffold.PACKAGE_JSON);
      expect(parsed.dependencies).toBeDefined();
      // Shared deps should be included
      expect(parsed.dependencies['react']).toBeDefined();
      expect(parsed.dependencies['react-dom']).toBeDefined();
      // Editor-only deps should be excluded
      expect(parsed.dependencies['@supabase/supabase-js']).toBeUndefined();
      expect(parsed.dependencies['jose']).toBeUndefined();
    });

    it('adds express as an export dependency', () => {
      const parsed = JSON.parse(scaffold.PACKAGE_JSON);
      expect(parsed.dependencies['express']).toBe('^4.18.2');
    });

    it('includes dev dependencies from the export list', () => {
      const parsed = JSON.parse(scaffold.PACKAGE_JSON);
      expect(parsed.devDependencies).toBeDefined();
      expect(parsed.devDependencies['@types/express']).toBe('^4.17.21');
    });
  });

  describe('RAILPACK_JSON', () => {
    it('is a valid JSON string', () => {
      const parsed = JSON.parse(scaffold.RAILPACK_JSON);
      expect(parsed).toBeDefined();
      expect(typeof parsed).toBe('object');
    });

    it('declares the node provider', () => {
      const parsed = JSON.parse(scaffold.RAILPACK_JSON);
      expect(parsed.provider).toBe('node');
    });

    it('prunes dev dependencies after the build step', () => {
      const parsed = JSON.parse(scaffold.RAILPACK_JSON);
      expect(parsed.steps.build.commands).toEqual([
        'npm run build',
        'npm prune --omit=dev',
      ]);
    });
  });

  describe('generatePackageJson', () => {
    it('returns a valid JSON string', () => {
      const result = scaffold.generatePackageJson();
      const parsed = JSON.parse(result);
      expect(parsed.name).toBe('exported-website');
      expect(parsed.private).toBe(true);
      expect(parsed.type).toBe('module');
    });
  });

  describe('VITE_CONFIG', () => {
    it('contains defineConfig call', () => {
      expect(scaffold.VITE_CONFIG).toContain('defineConfig');
    });

    it('includes react-swc plugin', () => {
      expect(scaffold.VITE_CONFIG).toContain('@vitejs/plugin-react-swc');
    });

    it('sets up @ path alias', () => {
      expect(scaffold.VITE_CONFIG).toContain('"@"');
      expect(scaffold.VITE_CONFIG).toContain('./src');
    });
  });

  describe('TSCONFIG', () => {
    it('is valid JSON', () => {
      const parsed = JSON.parse(scaffold.TSCONFIG);
      expect(parsed.compilerOptions).toBeDefined();
    });

    it('targets ES2020', () => {
      const parsed = JSON.parse(scaffold.TSCONFIG);
      expect(parsed.compilerOptions.target).toBe('ES2020');
    });

    it('sets up path aliases', () => {
      const parsed = JSON.parse(scaffold.TSCONFIG);
      expect(parsed.compilerOptions.paths['@/*']).toEqual(['./src/*']);
    });

    it('enables react-jsx', () => {
      const parsed = JSON.parse(scaffold.TSCONFIG);
      expect(parsed.compilerOptions.jsx).toBe('react-jsx');
    });
  });

  describe('TSCONFIG_NODE', () => {
    it('is valid JSON', () => {
      const parsed = JSON.parse(scaffold.TSCONFIG_NODE);
      expect(parsed.compilerOptions).toBeDefined();
    });

    it('includes vite.config.ts', () => {
      const parsed = JSON.parse(scaffold.TSCONFIG_NODE);
      expect(parsed.include).toContain('vite.config.ts');
    });
  });

  describe('POSTCSS_CONFIG', () => {
    it('includes tailwindcss plugin', () => {
      expect(scaffold.POSTCSS_CONFIG).toContain('tailwindcss');
    });

    it('includes autoprefixer plugin', () => {
      expect(scaffold.POSTCSS_CONFIG).toContain('autoprefixer');
    });
  });

  describe('TAILWIND_CONFIG', () => {
    it('includes darkMode class config', () => {
      expect(scaffold.TAILWIND_CONFIG).toContain('darkMode');
      expect(scaffold.TAILWIND_CONFIG).toContain('"class"');
    });

    it('includes content glob patterns', () => {
      expect(scaffold.TAILWIND_CONFIG).toContain('./index.html');
      expect(scaffold.TAILWIND_CONFIG).toContain('./src/**/*.{js,ts,jsx,tsx}');
    });

    it('includes HSL color variables', () => {
      expect(scaffold.TAILWIND_CONFIG).toContain('hsl(var(--primary))');
      expect(scaffold.TAILWIND_CONFIG).toContain('hsl(var(--secondary))');
      expect(scaffold.TAILWIND_CONFIG).toContain('hsl(var(--background))');
    });

    it('includes accordion keyframes', () => {
      expect(scaffold.TAILWIND_CONFIG).toContain('accordion-down');
      expect(scaffold.TAILWIND_CONFIG).toContain('accordion-up');
    });

    it('includes font families', () => {
      expect(scaffold.TAILWIND_CONFIG).toContain('Open Sans');
      expect(scaffold.TAILWIND_CONFIG).toContain('Unbounded');
    });

    it('includes tailwindcss-animate plugin', () => {
      expect(scaffold.TAILWIND_CONFIG).toContain('tailwindcss-animate');
    });
  });

  describe('SERVER_JS', () => {
    it('contains express server setup', () => {
      expect(scaffold.SERVER_JS).toContain('express');
      expect(scaffold.SERVER_JS).toContain('app.listen');
    });

    it('includes form submission handler', () => {
      expect(scaffold.SERVER_JS).toContain('/api/submit-form');
    });

    it('includes health check endpoint', () => {
      expect(scaffold.SERVER_JS).toContain('/api/health');
    });

    it('serves static files from dist', () => {
      expect(scaffold.SERVER_JS).toContain('express.static');
      expect(scaffold.SERVER_JS).toContain('dist');
    });

    it('includes SPA fallback', () => {
      expect(scaffold.SERVER_JS).toContain('index.html');
      expect(scaffold.SERVER_JS).toContain('sendFile');
    });
  });

  describe('MAIN_TSX', () => {
    it('renders to root element', () => {
      expect(scaffold.MAIN_TSX).toContain('createRoot');
      expect(scaffold.MAIN_TSX).toContain('getElementById("root")');
    });

    it('imports App component', () => {
      expect(scaffold.MAIN_TSX).toContain('import App from');
    });

    it('uses StrictMode', () => {
      expect(scaffold.MAIN_TSX).toContain('React.StrictMode');
    });
  });

  describe('generateIndexHtml', () => {
    it('returns a valid HTML document', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test' },
        {}
      );
      expect(html).toContain('<!DOCTYPE html>');
      expect(html).toContain('<html');
      expect(html).toContain('</html>');
    });

    it('includes page title', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'My Dance School' },
        {}
      );
      expect(html).toContain('<title>My Dance School</title>');
    });

    it('includes meta description', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test', seo_description: 'A great dance school' },
        {}
      );
      expect(html).toContain('content="A great dance school"');
    });

    it('includes Open Graph tags', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'OG Test', og_title: 'Custom OG Title' },
        {}
      );
      expect(html).toContain('og:title');
      expect(html).toContain('Custom OG Title');
    });

    it('includes og:image when provided', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test' },
        { ogImage: '/images/og.png' }
      );
      expect(html).toContain('og:image');
      expect(html).toContain('/images/og.png');
    });

    it('includes Twitter card meta tags', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test' },
        {}
      );
      expect(html).toContain('twitter:card');
      expect(html).toContain('summary_large_image');
    });

    it('sets the language attribute', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test', default_language: 'es' },
        {}
      );
      expect(html).toContain('lang="es"');
    });

    it('defaults to English language', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test' },
        {}
      );
      expect(html).toContain('lang="en"');
    });

    it('includes JSON-LD structured data', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test', business_name: 'Dance Co' },
        {}
      );
      expect(html).toContain('application/ld+json');
    });

    it('includes noscript fallback content', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'My Site', tagline: 'Best dances' },
        {}
      );
      expect(html).toContain('<noscript>');
      expect(html).toContain('My Site');
    });

    it('normalizes favicon path to be absolute', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test', favicon: 'branding/icon.png' },
        {}
      );
      expect(html).toContain('href="/branding/icon.png"');
    });

    it('escapes HTML entities in title', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'A <b>Bold</b> & "Quoted" Title' },
        {}
      );
      expect(html).toContain('A &lt;b&gt;Bold&lt;/b&gt; &amp; &quot;Quoted&quot; Title');
    });
  });

  describe('generateIndexHtml - theme-color meta', () => {
    it('includes theme-color meta tag with page background color', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test', color_background: '220 20% 10%' },
        {}
      );
      expect(html).toContain('<meta name="theme-color" content="hsl(220 20% 10%)" />');
    });

    it('uses SDC default background when color_background is not set', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test' },
        {}
      );
      expect(html).toContain('<meta name="theme-color" content="hsl(25 33% 95%)" />');
    });
  });

  describe('generateAppTsx', () => {
    it('returns a React component string', () => {
      const app = scaffold.generateAppTsx({}, false);
      expect(app).toContain('function App()');
      expect(app).toContain('export default App');
    });

    it('includes BrowserRouter and Routes', () => {
      const app = scaffold.generateAppTsx({}, false);
      expect(app).toContain('BrowserRouter');
      expect(app).toContain('Routes');
      expect(app).toContain('Route');
    });

    it('always includes SectionPage route', () => {
      const app = scaffold.generateAppTsx({}, false);
      expect(app).toContain('SectionPage');
      expect(app).toContain('/:slug');
    });

    it('includes blog routes when hasBlog is true', () => {
      const app = scaffold.generateAppTsx({}, true);
      expect(app).toContain('import Blog from');
      expect(app).toContain('import BlogPost from');
      expect(app).toContain('/blog');
      expect(app).toContain('/blog/:slug');
    });

    it('excludes blog routes when hasBlog is false', () => {
      const app = scaffold.generateAppTsx({}, false);
      expect(app).not.toContain('import Blog from');
      expect(app).not.toContain('import BlogPost from');
    });

    it('includes ErrorBoundary', () => {
      const app = scaffold.generateAppTsx({}, false);
      expect(app).toContain('ErrorBoundary');
      expect(app).toContain('getDerivedStateFromError');
    });

    it('includes NotFound route', () => {
      const app = scaffold.generateAppTsx({}, false);
      expect(app).toContain('NotFound');
      expect(app).toContain('path="*"');
    });

    it('includes Toaster component', () => {
      const app = scaffold.generateAppTsx({}, false);
      expect(app).toContain('Toaster');
    });
  });

  describe('generateSitemapXml', () => {
    it('generates valid sitemap XML', () => {
      const sitemap = scaffold.generateSitemapXml(
        { canonical_url: 'https://example.com', child_pages: [] },
        []
      );
      expect(sitemap).toContain('<?xml version="1.0"');
      expect(sitemap).toContain('<urlset');
      expect(sitemap).toContain('https://example.com');
    });

    it('includes child pages in sitemap', () => {
      const sitemap = scaffold.generateSitemapXml(
        {
          canonical_url: 'https://example.com',
          child_pages: [{ slug: 'about' }, { slug: 'contact' }],
        },
        []
      );
      expect(sitemap).toContain('https://example.com/about');
      expect(sitemap).toContain('https://example.com/contact');
    });

    it('includes blog posts in sitemap', () => {
      const sitemap = scaffold.generateSitemapXml(
        { canonical_url: 'https://example.com', child_pages: [] },
        [{ slug: 'my-post', published: true }]
      );
      expect(sitemap).toContain('https://example.com/blog');
      expect(sitemap).toContain('https://example.com/blog/my-post');
    });

    it('excludes unpublished blog posts', () => {
      const sitemap = scaffold.generateSitemapXml(
        { canonical_url: 'https://example.com', child_pages: [] },
        [{ slug: 'draft-post', published: false }]
      );
      expect(sitemap).not.toContain('draft-post');
    });

    it('handles missing canonical_url gracefully', () => {
      const sitemap = scaffold.generateSitemapXml(
        { child_pages: [] },
        []
      );
      expect(sitemap).not.toBeNull();
      expect(sitemap).toContain('<urlset');
    });
  });

  describe('generateRobotsTxt', () => {
    it('allows all user agents', () => {
      const robots = scaffold.generateRobotsTxt({});
      expect(robots).toContain('User-agent: *');
      expect(robots).toContain('Allow: /');
    });

    it('includes sitemap reference when canonical_url exists', () => {
      const robots = scaffold.generateRobotsTxt({
        canonical_url: 'https://example.com',
      });
      expect(robots).toContain('Sitemap: https://example.com/sitemap.xml');
    });

    it('omits sitemap reference without canonical_url', () => {
      const robots = scaffold.generateRobotsTxt({});
      expect(robots).not.toContain('Sitemap:');
    });
  });

  describe('generateIndexHtml - JSON-LD schemas', () => {
    it('includes Organization schema with email, phone, and address', () => {
      const html = scaffold.generateIndexHtml(
        {
          title: 'Test',
          business_name: 'Dance Academy',
          business_email: 'info@dance.com',
          business_phone: '+1-555-1234',
          business_address: '123 Dance Street',
          business_description: 'A premier dance academy',
        },
        {}
      );
      expect(html).toContain('"@type":"Organization"');
      expect(html).toContain('"name":"Dance Academy"');
      expect(html).toContain('"email":"info@dance.com"');
      expect(html).toContain('"telephone":"+1-555-1234"');
      expect(html).toContain('"streetAddress":"123 Dance Street"');
      expect(html).toContain('"description":"A premier dance academy"');
    });

    it('includes DanceSchool schema from location sections', () => {
      const html = scaffold.generateIndexHtml(
        {
          title: 'Test',
          sections: [
            {
              show: true,
              type: 'location',
              content: {
                venueName: 'Main Studio',
                address: '456 Studio Ave',
                city: 'New York',
                country: 'US',
              },
            },
          ],
        },
        {}
      );
      expect(html).toContain('"@type":"DanceSchool"');
      expect(html).toContain('"name":"Main Studio"');
      expect(html).toContain('"streetAddress":"456 Studio Ave"');
      expect(html).toContain('"addressLocality":"New York"');
      expect(html).toContain('"addressCountry":"US"');
    });

    it('includes DanceEvent schema when start_date is set', () => {
      const html = scaffold.generateIndexHtml(
        {
          title: 'Salsa Night',
          start_date: '2026-03-15',
          end_date: '2026-03-16',
          tagline: 'The best salsa event',
          location_text: 'Grand Ballroom',
        },
        {}
      );
      expect(html).toContain('"@type":"DanceEvent"');
      expect(html).toContain('"startDate":"2026-03-15"');
      expect(html).toContain('"endDate":"2026-03-16"');
      expect(html).toContain('"name":"Salsa Night"');
      expect(html).toContain('"@type":"Place"');
      expect(html).toContain('"name":"Grand Ballroom"');
    });

    it('skips hidden location sections for DanceSchool schema', () => {
      const html = scaffold.generateIndexHtml(
        {
          title: 'Test',
          sections: [
            {
              show: false,
              type: 'location',
              content: { venueName: 'Hidden Venue', address: '789 Hidden St' },
            },
          ],
        },
        {}
      );
      expect(html).not.toContain('"@type":"DanceSchool"');
    });
  });

  describe('generateIndexHtml - favicon normalization', () => {
    it('preserves absolute https favicon URL', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test' },
        { favicon: 'https://cdn.example.com/icon.png' }
      );
      expect(html).toContain('href="https://cdn.example.com/icon.png"');
    });

    it('preserves data URI favicon', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test' },
        { favicon: 'data:image/png;base64,abc123' }
      );
      expect(html).toContain('href="data:image/png;base64,abc123"');
    });

    it('preserves favicon with leading slash', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test' },
        { favicon: '/assets/icon.png' }
      );
      expect(html).toContain('href="/assets/icon.png"');
    });

    it('defaults favicon to /favicon.ico when empty', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test', favicon: '' },
        {}
      );
      expect(html).toContain('href="/favicon.ico"');
    });
  });

  describe('generateIndexHtml - noscript crawler fallback', () => {
    it('includes child page navigation links in noscript', () => {
      const html = scaffold.generateIndexHtml(
        {
          title: 'My Site',
          child_pages: [
            { slug: 'about', label: 'About Us' },
            { slug: 'contact', label: 'Contact' },
          ],
        },
        {}
      );
      expect(html).toContain('<noscript>');
      expect(html).toContain('href="/about"');
      expect(html).toContain('About Us');
      expect(html).toContain('href="/contact"');
      expect(html).toContain('Contact');
    });

    it('includes business name in noscript footer', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test', business_name: 'Dance Corp' },
        {}
      );
      expect(html).toContain('<noscript>');
      expect(html).toContain('Dance Corp');
    });

    it('includes tagline in noscript content', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test', tagline: 'Learn to dance' },
        {}
      );
      expect(html).toContain('<noscript>');
      expect(html).toContain('Learn to dance');
    });
  });

  describe('generateSitemapXml - relative URLs', () => {
    it('uses relative paths for child pages when no canonical_url', () => {
      const sitemap = scaffold.generateSitemapXml(
        { child_pages: [{ slug: 'about' }] },
        []
      );
      expect(sitemap).toContain('<loc>/about</loc>');
    });

    it('uses relative paths for blog when no canonical_url', () => {
      const sitemap = scaffold.generateSitemapXml(
        { child_pages: [] },
        [{ slug: 'hello-world', published: true }]
      );
      expect(sitemap).toContain('<loc>/blog</loc>');
      expect(sitemap).toContain('<loc>/blog/hello-world</loc>');
    });

    it('strips trailing slash from canonical_url', () => {
      const sitemap = scaffold.generateSitemapXml(
        { canonical_url: 'https://example.com/', child_pages: [] },
        []
      );
      expect(sitemap).toContain('<loc>https://example.com</loc>');
      expect(sitemap).not.toContain('https://example.com//');
    });
  });

  describe('generateIndexHtml - DanceEvent schema edge cases', () => {
    it('includes DanceEvent without end_date or location', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Workshop', start_date: '2026-05-01' },
        {}
      );
      expect(html).toContain('"@type":"DanceEvent"');
      expect(html).toContain('"startDate":"2026-05-01"');
      expect(html).not.toContain('"endDate"');
    });

    it('includes DanceEvent with seo_description as fallback description', () => {
      const html = scaffold.generateIndexHtml(
        {
          title: 'Event',
          start_date: '2026-05-01',
          seo_description: 'SEO desc for event',
        },
        {}
      );
      expect(html).toContain('"description":"SEO desc for event"');
    });

    it('includes Organization with seo_description when no business_description', () => {
      const html = scaffold.generateIndexHtml(
        {
          title: 'Test',
          business_name: 'My Biz',
          seo_description: 'SEO fallback desc',
        },
        {}
      );
      expect(html).toContain('"description":"SEO fallback desc"');
    });
  });

  describe('generateIndexHtml - DanceSchool minimal schema', () => {
    it('includes DanceSchool schema without city/country', () => {
      const html = scaffold.generateIndexHtml(
        {
          title: 'Test',
          sections: [
            {
              show: true,
              type: 'location',
              content: { address: '123 Main St' },
            },
          ],
        },
        {}
      );
      expect(html).toContain('"@type":"DanceSchool"');
      expect(html).toContain('"streetAddress":"123 Main St"');
    });
  });

  describe('page template constants', () => {
    it('INDEX_PAGE imports pageData and PublicLanding', () => {
      expect(scaffold.INDEX_PAGE).toContain('pageData');
      expect(scaffold.INDEX_PAGE).toContain('PublicLanding');
    });

    it('SECTION_PAGE handles slug routing', () => {
      expect(scaffold.SECTION_PAGE).toContain('useParams');
      expect(scaffold.SECTION_PAGE).toContain('slug');
      expect(scaffold.SECTION_PAGE).toContain('Navigate');
    });

    it('NOT_FOUND_PAGE shows 404', () => {
      expect(scaffold.NOT_FOUND_PAGE).toContain('404');
      expect(scaffold.NOT_FOUND_PAGE).toContain('Page not found');
    });

    it('BLOG_PAGE imports blogPosts data', () => {
      expect(scaffold.BLOG_PAGE).toContain('blogPosts');
      expect(scaffold.BLOG_PAGE).toContain('BlogIndexContent');
    });

    it('BLOG_POST_PAGE uses slug param', () => {
      expect(scaffold.BLOG_POST_PAGE).toContain('useParams');
      expect(scaffold.BLOG_POST_PAGE).toContain('slug');
      expect(scaffold.BLOG_POST_PAGE).toContain('BlogPostContent');
    });

    it('SITE_CONFIG exports getSiteBaseUrl', () => {
      expect(scaffold.SITE_CONFIG).toContain('getSiteBaseUrl');
      expect(scaffold.SITE_CONFIG).toContain('VITE_SITE_BASE_URL');
    });
  });

  describe('getMainPackageJson error handling', () => {
    it('falls back to empty deps when readFileSync throws', async () => {
      const fs = await import('fs');
      const readFileSync = vi.mocked(fs.readFileSync);
      // Make readFileSync throw for package.json
      readFileSync.mockImplementation((filePath: any) => {
        if (typeof filePath === 'string' && filePath.endsWith('package.json')) {
          throw new Error('ENOENT: no such file or directory');
        }
        throw new Error('Unexpected read');
      });

      // Re-import to trigger getMainPackageJson with throwing readFileSync
      vi.resetModules();
      // Re-mock sharedDependencies after resetModules
      vi.doMock('../../config/sharedDependencies.js', () => ({
        EDITOR_ONLY_DEPENDENCIES: ['@supabase/supabase-js', 'jose', 'tsx'],
        EXPORT_DEV_DEPENDENCIES: ['@types/node', 'typescript', 'vite'],
        shouldIncludeInExport: vi.fn(() => true),
      }));
      // Re-mock fs with throwing readFileSync
      vi.doMock('fs', () => ({
        readFileSync: vi.fn(() => { throw new Error('ENOENT'); }),
        default: { readFileSync: vi.fn(() => { throw new Error('ENOENT'); }) },
      }));

      const scaffoldFresh = await import('../scaffold');
      const parsed = JSON.parse(scaffoldFresh.generatePackageJson());
      // Should fall back to empty deps from the catch block, plus the hardcoded express dep
      expect(parsed.dependencies.express).toBe('^4.18.2');
      // The dev dependencies should still include the hardcoded @types/express
      expect(parsed.devDependencies['@types/express']).toBe('^4.17.21');
    });
  });

  describe('generateCrawlerFallback - branch coverage', () => {
    it('falls back to slug when child page label is falsy', () => {
      const html = scaffold.generateIndexHtml(
        {
          title: 'Test Site',
          child_pages: [
            { slug: 'about-us', label: '' },
            { slug: 'faq', label: undefined },
          ],
        },
        {}
      );
      expect(html).toContain('<noscript>');
      // When label is falsy, it should fall back to slug
      expect(html).toContain('href="/about-us"');
      expect(html).toContain('>about-us</a>');
      expect(html).toContain('href="/faq"');
      expect(html).toContain('>faq</a>');
    });

    it('renders tagline paragraph in noscript when tagline is present', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test', tagline: 'Dance with us' },
        {}
      );
      // The tagline branch should produce a <p> element
      expect(html).toContain('<p>Dance with us</p>');
    });

    it('omits tagline paragraph in noscript when tagline is absent', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test' },
        {}
      );
      expect(html).toContain('<noscript>');
      // No tagline => no <p> inside header after the <h1>
      const noscriptMatch = html.match(/<noscript>([\s\S]*?)<\/noscript>/);
      expect(noscriptMatch).not.toBeNull();
      const noscriptContent = noscriptMatch![1];
      // The header should contain only the h1, not a tagline <p>
      const headerMatch = noscriptContent.match(/<header>([\s\S]*?)<\/header>/);
      expect(headerMatch).not.toBeNull();
      expect(headerMatch![1]).not.toContain('<p>');
    });

    it('renders nav links with pipe separator when child_pages are provided', () => {
      const html = scaffold.generateIndexHtml(
        {
          title: 'Test',
          child_pages: [{ slug: 'classes', label: 'Classes' }],
        },
        {}
      );
      // navLinks truthy branch: " | " separator between Home and child links
      expect(html).toContain('<a href="/">Home</a> | <a href="/classes">Classes</a>');
    });

    it('renders only Home link when no child_pages are provided', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test' },
        {}
      );
      const noscriptMatch = html.match(/<noscript>([\s\S]*?)<\/noscript>/);
      expect(noscriptMatch).not.toBeNull();
      const navMatch = noscriptMatch![1].match(/<nav[^>]*>([\s\S]*?)<\/nav>/);
      expect(navMatch).not.toBeNull();
      // Without child_pages, nav should have only Home link, no pipe separator
      expect(navMatch![1].trim()).toBe('<a href="/">Home</a>');
    });

    it('renders footer with business name in noscript when business_name is present', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test', business_name: 'Salsa Studio' },
        {}
      );
      const noscriptMatch = html.match(/<noscript>([\s\S]*?)<\/noscript>/);
      expect(noscriptMatch).not.toBeNull();
      expect(noscriptMatch![1]).toContain('<footer>');
      expect(noscriptMatch![1]).toContain('Salsa Studio');
    });

    it('omits footer in noscript when business_name is absent', () => {
      const html = scaffold.generateIndexHtml(
        { title: 'Test' },
        {}
      );
      const noscriptMatch = html.match(/<noscript>([\s\S]*?)<\/noscript>/);
      expect(noscriptMatch).not.toBeNull();
      expect(noscriptMatch![1]).not.toContain('<footer>');
    });

    it('exercises all truthy branches together in noscript', () => {
      const html = scaffold.generateIndexHtml(
        {
          title: 'Full Page',
          tagline: 'All branches covered',
          business_name: 'Complete Dance Co',
          child_pages: [
            { slug: 'schedule', label: 'Schedule' },
            { slug: 'pricing', label: '' }, // falsy label -> slug fallback
          ],
        },
        {}
      );
      const noscriptMatch = html.match(/<noscript>([\s\S]*?)<\/noscript>/);
      expect(noscriptMatch).not.toBeNull();
      const content = noscriptMatch![1];
      // Title
      expect(content).toContain('<h1>Full Page</h1>');
      // Tagline paragraph
      expect(content).toContain('<p>All branches covered</p>');
      // Nav with links
      expect(content).toContain('<a href="/">Home</a> | ');
      expect(content).toContain('>Schedule</a>');
      expect(content).toContain('>pricing</a>'); // slug fallback
      // Footer with business name
      expect(content).toContain('<footer>');
      expect(content).toContain('Complete Dance Co');
    });
  });

  describe('generateIndexHtml - title fallback', () => {
    it('defaults to "Website" when title is missing', () => {
      const html = scaffold.generateIndexHtml({}, {});
      expect(html).toContain('<title>Website</title>');
    });

    it('defaults to "Website" when title is empty string', () => {
      const html = scaffold.generateIndexHtml({ title: '' }, {});
      expect(html).toContain('<title>Website</title>');
    });

    it('defaults to "Website" when title is null', () => {
      const html = scaffold.generateIndexHtml({ title: null }, {});
      expect(html).toContain('<title>Website</title>');
    });
  });
});
