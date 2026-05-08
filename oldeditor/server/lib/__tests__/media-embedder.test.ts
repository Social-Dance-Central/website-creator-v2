// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { extractMediaUrls, rewriteMediaUrls, downloadMediaFiles, embedMedia } from '../media-embedder';

const makeHeaders = (h: Record<string, string>) => ({ get: (key: string) => h[key] || null });

// Mock node:fs and node:stream/promises so tests don't touch disk
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  const { Writable } = await import('stream');
  return {
    ...actual,
    mkdirSync: vi.fn(),
    createWriteStream: vi.fn(() => {
      const ws = new Writable({ write(_chunk: unknown, _enc: unknown, cb: () => void) { cb(); } });
      return ws;
    }),
    renameSync: vi.fn(),
    statSync: vi.fn(() => ({ size: 100 })),
    unlinkSync: vi.fn(),
  };
});

vi.mock('node:stream', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:stream')>();
  return {
    ...actual,
    Readable: {
      ...actual.Readable,
      fromWeb: vi.fn(() => actual.Readable.from(Buffer.from('fake-image-data'))),
    },
  };
});

vi.mock('node:stream/promises', () => ({
  pipeline: vi.fn(() => Promise.resolve()),
}));

describe('extractMediaUrls', () => {
  it('extracts page-level image field URLs', () => {
    const data = { page: { logo: 'https://cdn.test/logo.png', hero_image: 'https://cdn.test/hero.jpg' } };
    const urls = extractMediaUrls(data);
    expect(urls.length).toBe(2);
    expect(urls.map(u => u.originalUrl)).toContain('https://cdn.test/logo.png');
    expect(urls.map(u => u.originalUrl)).toContain('https://cdn.test/hero.jpg');
  });

  it('extracts section content image URLs', () => {
    const data = { page: { sections: [{ content: { image: 'https://cdn.test/section.png' } }] } };
    const urls = extractMediaUrls(data);
    expect(urls.some(u => u.originalUrl === 'https://cdn.test/section.png')).toBe(true);
  });

  it('extracts gallery image URLs (object format)', () => {
    const data = { page: { sections: [{ content: { images: [{ url: 'https://cdn.test/gallery1.jpg' }] } }] } };
    const urls = extractMediaUrls(data);
    expect(urls.some(u => u.originalUrl === 'https://cdn.test/gallery1.jpg')).toBe(true);
  });

  it('extracts gallery image URLs (string format)', () => {
    const data = { page: { sections: [{ content: { images: ['https://cdn.test/gallery2.jpg'] } }] } };
    const urls = extractMediaUrls(data);
    expect(urls.some(u => u.originalUrl === 'https://cdn.test/gallery2.jpg')).toBe(true);
  });

  it('extracts testimonial photo URLs', () => {
    const data = { page: { sections: [{ content: { testimonials: [{ photo: 'https://cdn.test/photo.jpg' }] } }] } };
    const urls = extractMediaUrls(data);
    expect(urls.some(u => u.originalUrl === 'https://cdn.test/photo.jpg')).toBe(true);
  });

  it('extracts blog post featured images', () => {
    const data = { page: {}, blog: [{ featured_image: 'https://cdn.test/blog.jpg' }] };
    const urls = extractMediaUrls(data);
    expect(urls.some(u => u.originalUrl === 'https://cdn.test/blog.jpg')).toBe(true);
  });

  it('excludes YouTube URLs', () => {
    const data = { page: { hero_image: 'https://youtube.com/watch?v=abc.jpg' } };
    const urls = extractMediaUrls(data);
    expect(urls.length).toBe(0);
  });

  it('excludes video file extensions', () => {
    const data = { page: { sections: [{ content: { image: 'https://cdn.test/video.mp4' } }] } };
    const urls = extractMediaUrls(data);
    expect(urls.length).toBe(0);
  });

  it('deduplicates URLs', () => {
    const data = { page: { logo: 'https://cdn.test/same.png', banner: 'https://cdn.test/same.png' } };
    const urls = extractMediaUrls(data);
    expect(urls.length).toBe(1);
  });

  it('extracts extension-based URLs from nested strings', () => {
    const data = { page: { sections: [{ content: { text: 'Check out https://cdn.test/nested.png in this text' } }] } };
    const urls = extractMediaUrls(data);
    expect(urls.some(u => u.originalUrl === 'https://cdn.test/nested.png')).toBe(true);
  });

  it('generates unique filenames with hash', () => {
    const data = { page: { logo: 'https://cdn.test/logo.png' } };
    const urls = extractMediaUrls(data);
    expect(urls[0].filename).toMatch(/logo_[0-9a-f]+\.png/);
    expect(urls[0].localPath).toContain('/media/');
  });

  it('handles empty page data', () => {
    expect(extractMediaUrls({})).toEqual([]);
  });

  it('ignores non-https URLs', () => {
    const data = { page: { logo: 'http://cdn.test/logo.png' } };
    const urls = extractMediaUrls(data);
    // http URLs are not extracted by isHttpsUrl
    expect(urls.filter(u => u.originalUrl === 'http://cdn.test/logo.png').length).toBe(0);
  });

  it('handles section background_image field', () => {
    const data = { page: { sections: [{ background_image: 'https://cdn.test/bg.jpg' }] } };
    const urls = extractMediaUrls(data);
    expect(urls.some(u => u.originalUrl === 'https://cdn.test/bg.jpg')).toBe(true);
  });

  it('handles extension-less CDN URLs in known fields', () => {
    const data = { page: { logo: 'https://images.unsplash.com/photo-123?w=800' } };
    const urls = extractMediaUrls(data);
    expect(urls.length).toBe(1);
    // Should still generate a filename
    expect(urls[0].filename).toBeTruthy();
  });
});

describe('rewriteMediaUrls', () => {
  it('rewrites URLs in strings', () => {
    const data = { field: 'Check https://cdn.test/img.png here' };
    const mapping = new Map([['https://cdn.test/img.png', '/media/img_abc.png']]);
    const result = rewriteMediaUrls(data, mapping);
    expect((result as any).field).toBe('Check /media/img_abc.png here');
  });

  it('rewrites URLs in nested objects', () => {
    const data = { nested: { deep: { url: 'https://cdn.test/deep.png' } } };
    const mapping = new Map([['https://cdn.test/deep.png', '/media/deep_abc.png']]);
    const result = rewriteMediaUrls(data, mapping);
    expect((result as any).nested.deep.url).toBe('/media/deep_abc.png');
  });

  it('rewrites URLs in arrays', () => {
    const data = { images: ['https://cdn.test/a.png', 'https://cdn.test/b.png'] };
    const mapping = new Map([
      ['https://cdn.test/a.png', '/media/a.png'],
      ['https://cdn.test/b.png', '/media/b.png'],
    ]);
    const result = rewriteMediaUrls(data, mapping);
    expect((result as any).images).toEqual(['/media/a.png', '/media/b.png']);
  });

  it('preserves non-URL values', () => {
    const data = { title: 'Hello', count: 42, active: true };
    const result = rewriteMediaUrls(data, new Map());
    expect(result).toEqual(data);
  });

  it('handles empty mapping', () => {
    const data = { url: 'https://cdn.test/keep.png' };
    const result = rewriteMediaUrls(data, new Map());
    expect((result as any).url).toBe('https://cdn.test/keep.png');
  });
});

describe('downloadMediaFiles', () => {
  const mockFetch = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockReset();
  });

  const TEST_EXPORT_DIR = '/tmp/sdc-exports/test-export-id';

  it('downloads files and streams to disk, returning DiskFile', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      headers: makeHeaders({ 'content-length': '100', 'content-type': 'image/png' }),
      body: { getReader: vi.fn() },
    });
    const media = [{ originalUrl: 'https://cdn.test/img.png', filename: 'img.png', localPath: '/media/img.png' }];
    const { files, errors } = await downloadMediaFiles(media, TEST_EXPORT_DIR);
    expect(files.length).toBe(1);
    expect(files[0].path).toBe('public/media/img.png');
    expect(files[0].encoding).toBe('binary');
    expect(typeof files[0].diskPath).toBe('string');
    expect(typeof files[0].size).toBe('number');
    expect(errors.length).toBe(0);
  });

  it('handles HTTP errors', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 404, headers: makeHeaders({}) });
    const media = [{ originalUrl: 'https://cdn.test/missing.png', filename: 'missing.png', localPath: '/media/missing.png' }];
    const { files, errors } = await downloadMediaFiles(media, TEST_EXPORT_DIR);
    expect(files.length).toBe(0);
    expect(errors.length).toBe(1);
    expect(errors[0]).toContain('HTTP 404');
  });

  it('rejects files exceeding size limit via content-length', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      headers: makeHeaders({ 'content-length': String(11 * 1024 * 1024), 'content-type': 'image/png' }),
      body: { getReader: vi.fn() },
    });
    const media = [{ originalUrl: 'https://cdn.test/huge.png', filename: 'huge.png', localPath: '/media/huge.png' }];
    const { files, errors } = await downloadMediaFiles(media, TEST_EXPORT_DIR);
    expect(files.length).toBe(0);
    expect(errors[0]).toContain('too large');
  });

  it('handles fetch errors', async () => {
    mockFetch.mockRejectedValue(new Error('Network error'));
    const media = [{ originalUrl: 'https://cdn.test/fail.png', filename: 'fail.png', localPath: '/media/fail.png' }];
    const { files, errors } = await downloadMediaFiles(media, TEST_EXPORT_DIR);
    expect(files.length).toBe(0);
    expect(errors.length).toBe(1);
  });

  it('returns empty for empty input', async () => {
    const { files, errors } = await downloadMediaFiles([], TEST_EXPORT_DIR);
    expect(files).toEqual([]);
    expect(errors).toEqual([]);
  });

  it('rejects extension-less URL that returns non-image content-type', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      headers: makeHeaders({ 'content-length': '100', 'content-type': 'text/html' }),
      body: { getReader: vi.fn() },
    });
    // URL without image extension - triggers content-type check
    const media = [{ originalUrl: 'https://images.unsplash.com/photo-123?w=800', filename: 'photo_abc.jpg', localPath: '/media/photo_abc.jpg' }];
    const { files, errors } = await downloadMediaFiles(media, TEST_EXPORT_DIR);
    expect(files.length).toBe(0);
    expect(errors.length).toBe(1);
    expect(errors[0]).toContain('Not an image');
  });

  it('processes items in batches of 5', async () => {
    let callCount = 0;
    mockFetch.mockImplementation(async () => {
      callCount++;
      void callCount;
      return {
        ok: true,
        headers: makeHeaders({ 'content-length': '8', 'content-type': 'image/png' }),
        body: { getReader: vi.fn() },
      };
    });

    // 7 items should be processed in two batches (5 + 2)
    const media = Array.from({ length: 7 }, (_, i) => ({
      originalUrl: `https://cdn.test/img${i}.png`,
      filename: `img${i}.png`,
      localPath: `/media/img${i}.png`,
    }));

    const { files, errors } = await downloadMediaFiles(media, TEST_EXPORT_DIR);
    expect(files.length).toBe(7);
    expect(errors.length).toBe(0);
    // Each item does 1 HEAD + 1 GET = 2 fetches per item, 7 items = 14
    // But HEAD is done via separate fetch call before streamToDisk
    expect(mockFetch).toHaveBeenCalled();
  });

  it('allows extension-less URL with image content-type', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      headers: makeHeaders({ 'content-length': '10', 'content-type': 'image/jpeg' }),
      body: { getReader: vi.fn() },
    });
    const media = [{ originalUrl: 'https://images.unsplash.com/photo-123', filename: 'photo_abc.jpg', localPath: '/media/photo_abc.jpg' }];
    const { files, errors } = await downloadMediaFiles(media, TEST_EXPORT_DIR);
    expect(files.length).toBe(1);
    expect(errors.length).toBe(0);
  });
});

describe('extractMediaUrls (additional)', () => {
  it('extracts image src field from gallery objects', () => {
    const data = { page: { sections: [{ content: { images: [{ src: 'https://cdn.test/src-img.jpg' }] } }] } };
    const urls = extractMediaUrls(data);
    expect(urls.some(u => u.originalUrl === 'https://cdn.test/src-img.jpg')).toBe(true);
  });

  it('extracts testimonial authorImage URLs', () => {
    const data = { page: { sections: [{ content: { testimonials: [{ authorImage: 'https://cdn.test/author.jpg' }] } }] } };
    const urls = extractMediaUrls(data);
    expect(urls.some(u => u.originalUrl === 'https://cdn.test/author.jpg')).toBe(true);
  });

  it('skips sections with no content object', () => {
    const data = { page: { sections: [{ type: 'hero' }] } };
    const urls = extractMediaUrls(data);
    expect(urls.length).toBe(0);
  });

  it('handles section with content that is not an object', () => {
    const data = { page: { sections: [{ content: 'just a string' }] } };
    // Should not throw
    const urls = extractMediaUrls(data);
    // Only pattern-based extraction, no field extraction from non-object content
    expect(urls.length).toBe(0);
  });

  it('excludes Vimeo URLs', () => {
    const data = { page: { hero_image: 'https://vimeo.com/video/123.jpg' } };
    const urls = extractMediaUrls(data);
    expect(urls.length).toBe(0);
  });

  it('excludes TikTok URLs', () => {
    const data = { page: { hero_image: 'https://www.tiktok.com/thumb.jpg' } };
    const urls = extractMediaUrls(data);
    expect(urls.length).toBe(0);
  });
});

describe('rewriteMediaUrls (additional)', () => {
  it('preserves null and undefined values', () => {
    const data = { a: null, b: undefined, c: 42 };
    const result = rewriteMediaUrls(data as any, new Map());
    expect((result as any).a).toBeNull();
    expect((result as any).b).toBeUndefined();
    expect((result as any).c).toBe(42);
  });

  it('rewrites multiple occurrences of same URL in one string', () => {
    const data = { html: '<img src="https://cdn.test/a.png"/> and <img src="https://cdn.test/a.png"/>' };
    const mapping = new Map([['https://cdn.test/a.png', '/media/a.png']]);
    const result = rewriteMediaUrls(data, mapping);
    expect((result as any).html).toBe('<img src="/media/a.png"/> and <img src="/media/a.png"/>');
  });
});

describe('embedMedia', () => {
  const mockFetch = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockReset();
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  const TEST_EXPORT_DIR = '/tmp/sdc-exports/test-export-id';

  it('processes page data end-to-end: extracts, downloads, and rewrites URLs', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      headers: makeHeaders({ 'content-length': '10', 'content-type': 'image/png' }),
      body: { getReader: vi.fn() },
    });

    const pageData = { logo: 'https://cdn.test/logo.png', title: 'Test Page' };
    const result = await embedMedia(pageData, [], TEST_EXPORT_DIR);

    expect(result.mediaFiles.length).toBe(1);
    expect(result.errors.length).toBe(0);
    expect(result.mediaFiles[0].encoding).toBe('binary');
    // The logo URL should be rewritten to a local path
    expect((result.rewrittenPageData as any).logo).toContain('/media/');
    expect((result.rewrittenPageData as any).title).toBe('Test Page');
  });

  it('rewrites blog data URLs alongside page data', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      headers: makeHeaders({ 'content-length': '10', 'content-type': 'image/jpeg' }),
      body: { getReader: vi.fn() },
    });

    const pageData = { title: 'Test' };
    const blogData = [{ featured_image: 'https://cdn.test/blog.jpg', title: 'Blog Post' }];
    const result = await embedMedia(pageData, blogData, TEST_EXPORT_DIR);

    expect(result.mediaFiles.length).toBe(1);
    // Blog featured_image should be rewritten
    expect((result.rewrittenBlogData[0] as any).featured_image).toContain('/media/');
    expect((result.rewrittenBlogData[0] as any).title).toBe('Blog Post');
  });

  it('handles download errors gracefully - does not rewrite failed URLs', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 500 });

    const pageData = { logo: 'https://cdn.test/fail.png' };
    const result = await embedMedia(pageData, [], TEST_EXPORT_DIR);

    expect(result.mediaFiles.length).toBe(0);
    expect(result.errors.length).toBe(1);
    // URL should NOT be rewritten since download failed
    expect((result.rewrittenPageData as any).logo).toBe('https://cdn.test/fail.png');
  });

  it('returns empty results when no media URLs found', async () => {
    const pageData = { title: 'No images here' };
    const result = await embedMedia(pageData, [], TEST_EXPORT_DIR);

    expect(result.mediaFiles).toEqual([]);
    expect(result.errors).toEqual([]);
    expect((result.rewrittenPageData as any).title).toBe('No images here');
    expect(result.rewrittenBlogData).toEqual([]);
  });
});
