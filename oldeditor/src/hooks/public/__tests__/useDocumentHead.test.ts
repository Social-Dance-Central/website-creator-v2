import { describe, it, expect, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useDocumentHead } from '../useDocumentHead';

describe('useDocumentHead', () => {
  afterEach(() => {
    // Clean up meta tags and links added during tests
    document.querySelectorAll('meta[name], meta[property]').forEach(el => el.remove());
    document.querySelectorAll('link[rel="canonical"]').forEach(el => el.remove());
    document.querySelectorAll('link[rel="alternate"]').forEach(el => el.remove());
    document.querySelectorAll('link[data-dynamic-font]').forEach(el => el.remove());
    document.title = '';
  });

  it('sets document title', () => {
    renderHook(() => useDocumentHead({ title: 'Test Page' }));
    expect(document.title).toBe('Test Page');
  });

  it('sets favicon', () => {
    renderHook(() => useDocumentHead({ favicon: '/test-favicon.ico' }));
    const faviconLink = document.querySelector("link[rel='icon']") as HTMLLinkElement;
    expect(faviconLink).toBeTruthy();
    expect(faviconLink.href).toContain('test-favicon.ico');
  });

  it('uses default favicon when none provided', () => {
    renderHook(() => useDocumentHead({}));
    const faviconLink = document.querySelector("link[rel='icon']") as HTMLLinkElement;
    expect(faviconLink).toBeTruthy();
    expect(faviconLink.href).toContain('sdc-favicon.png');
  });

  it('sets meta description', () => {
    renderHook(() => useDocumentHead({ description: 'A test description' }));
    const meta = document.querySelector('meta[name="description"]') as HTMLMetaElement;
    expect(meta).toBeTruthy();
    expect(meta.content).toBe('A test description');
  });

  it('sets og:title and twitter:title', () => {
    renderHook(() => useDocumentHead({ ogTitle: 'OG Title' }));
    const ogTitle = document.querySelector('meta[property="og:title"]') as HTMLMetaElement;
    expect(ogTitle).toBeTruthy();
    expect(ogTitle.content).toBe('OG Title');

    const twitterTitle = document.querySelector('meta[name="twitter:title"]') as HTMLMetaElement;
    expect(twitterTitle).toBeTruthy();
    expect(twitterTitle.content).toBe('OG Title');
  });

  it('sets og:description', () => {
    renderHook(() => useDocumentHead({ ogDescription: 'OG Description' }));
    const ogDesc = document.querySelector('meta[property="og:description"]') as HTMLMetaElement;
    expect(ogDesc).toBeTruthy();
    expect(ogDesc.content).toBe('OG Description');
  });

  it('sets og:image and twitter:image', () => {
    renderHook(() => useDocumentHead({ ogImage: 'https://example.com/image.jpg' }));
    const ogImage = document.querySelector('meta[property="og:image"]') as HTMLMetaElement;
    expect(ogImage).toBeTruthy();
    expect(ogImage.content).toBe('https://example.com/image.jpg');
  });

  it('sets canonical URL', () => {
    renderHook(() => useDocumentHead({ canonicalUrl: 'https://example.com/page' }));
    const canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement;
    expect(canonical).toBeTruthy();
    expect(canonical.href).toBe('https://example.com/page');
  });

  it('removes canonical when not specified', () => {
    // First add canonical
    const link = document.createElement('link');
    link.rel = 'canonical';
    link.href = 'https://old.com';
    document.head.appendChild(link);

    renderHook(() => useDocumentHead({}));
    const canonical = document.querySelector('link[rel="canonical"]');
    expect(canonical).toBeNull();
  });

  it('sets robots meta tag with defaults (index, follow)', () => {
    renderHook(() => useDocumentHead({}));
    const robots = document.querySelector('meta[name="robots"]') as HTMLMetaElement;
    expect(robots).toBeTruthy();
    expect(robots.content).toBe('index, follow');
  });

  it('sets noindex when robotsIndex is false', () => {
    renderHook(() => useDocumentHead({ robotsIndex: false }));
    const robots = document.querySelector('meta[name="robots"]') as HTMLMetaElement;
    expect(robots.content).toContain('noindex');
  });

  it('sets nofollow when robotsFollow is false', () => {
    renderHook(() => useDocumentHead({ robotsFollow: false }));
    const robots = document.querySelector('meta[name="robots"]') as HTMLMetaElement;
    expect(robots.content).toContain('nofollow');
  });

  it('sets twitter:card type', () => {
    renderHook(() => useDocumentHead({ twitterCardType: 'summary' }));
    const card = document.querySelector('meta[name="twitter:card"]') as HTMLMetaElement;
    expect(card).toBeTruthy();
    expect(card.content).toBe('summary');
  });

  it('defaults twitter:card to summary_large_image', () => {
    renderHook(() => useDocumentHead({}));
    const card = document.querySelector('meta[name="twitter:card"]') as HTMLMetaElement;
    expect(card).toBeTruthy();
    expect(card.content).toBe('summary_large_image');
  });

  it('creates hreflang tags for multiple languages', () => {
    renderHook(() => useDocumentHead({
      enabledLanguages: ['en', 'es'],
      defaultLanguage: 'en',
      canonicalUrl: 'https://example.com',
    }));
    const hreflangs = document.querySelectorAll('link[rel="alternate"][hreflang]');
    expect(hreflangs.length).toBeGreaterThanOrEqual(3); // en, es, x-default
  });

  it('loads Google Fonts for custom fonts', () => {
    renderHook(() => useDocumentHead({ fontHeading: 'Roboto' }));
    const fontLink = document.querySelector('link[data-dynamic-font="typography"]') as HTMLLinkElement;
    expect(fontLink).toBeTruthy();
    expect(fontLink.href).toContain('fonts.googleapis.com');
    expect(fontLink.href).toContain('Roboto');
  });

  it('does not load default fonts (Outfit/Inter)', () => {
    renderHook(() => useDocumentHead({ fontHeading: 'Outfit', fontBody: 'Inter' }));
    const fontLink = document.querySelector('link[data-dynamic-font="typography"]');
    expect(fontLink).toBeNull();
  });

  it('sets og:image:alt and twitter:image:alt when ogImageAlt is provided', () => {
    renderHook(() => useDocumentHead({ ogImageAlt: 'Alt text for image' }));
    const ogImageAlt = document.querySelector('meta[property="og:image:alt"]') as HTMLMetaElement;
    expect(ogImageAlt).toBeTruthy();
    expect(ogImageAlt.content).toBe('Alt text for image');

    const twitterImageAlt = document.querySelector('meta[name="twitter:image:alt"]') as HTMLMetaElement;
    expect(twitterImageAlt).toBeTruthy();
    expect(twitterImageAlt.content).toBe('Alt text for image');
  });

  it('creates canonical link when none exists', () => {
    // Ensure no canonical exists first
    document.querySelectorAll('link[rel="canonical"]').forEach(el => el.remove());

    renderHook(() => useDocumentHead({ canonicalUrl: 'https://newsite.com/page' }));
    const canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement;
    expect(canonical).toBeTruthy();
    expect(canonical.href).toBe('https://newsite.com/page');
  });

  it('updates existing canonical link href', () => {
    // Pre-create canonical
    const link = document.createElement('link');
    link.rel = 'canonical';
    link.href = 'https://old.com';
    document.head.appendChild(link);

    renderHook(() => useDocumentHead({ canonicalUrl: 'https://new.com/page' }));
    const canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement;
    expect(canonical.href).toBe('https://new.com/page');
  });

  it('loads custom body font', () => {
    renderHook(() => useDocumentHead({ fontHeading: 'Roboto', fontBody: 'Lato' }));
    const fontLink = document.querySelector('link[data-dynamic-font="typography"]') as HTMLLinkElement;
    expect(fontLink).toBeTruthy();
    expect(fontLink.href).toContain('Roboto');
    expect(fontLink.href).toContain('Lato');
  });

  it('does not load body font if same as heading font', () => {
    renderHook(() => useDocumentHead({ fontHeading: 'Roboto', fontBody: 'Roboto' }));
    const fontLink = document.querySelector('link[data-dynamic-font="typography"]') as HTMLLinkElement;
    expect(fontLink).toBeTruthy();
    // URL should only contain Roboto once
    const url = fontLink.href;
    const matches = url.match(/Roboto/g);
    expect(matches?.length).toBe(1);
  });

  it('sets theme-color meta tag for mobile address bar', () => {
    renderHook(() => useDocumentHead({ themeColor: 'hsl(220 20% 10%)' }));
    const meta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement;
    expect(meta).toBeTruthy();
    expect(meta.content).toBe('hsl(220 20% 10%)');
  });

  it('updates existing theme-color meta tag', () => {
    // First render with one color
    const { rerender } = renderHook(
      ({ color }) => useDocumentHead({ themeColor: color }),
      { initialProps: { color: 'hsl(220 20% 10%)' } }
    );
    let meta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement;
    expect(meta.content).toBe('hsl(220 20% 10%)');

    // Re-render with different color
    rerender({ color: 'hsl(25 33% 95%)' });
    meta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement;
    expect(meta.content).toBe('hsl(25 33% 95%)');
    // Should not create duplicate tags
    const allThemeColor = document.querySelectorAll('meta[name="theme-color"]');
    expect(allThemeColor.length).toBe(1);
  });

  it('does not set theme-color when not provided', () => {
    renderHook(() => useDocumentHead({ title: 'No theme color' }));
    const meta = document.querySelector('meta[name="theme-color"]');
    expect(meta).toBeNull();
  });

  it('creates favicon link when none exists', () => {
    // Remove any existing favicon
    document.querySelectorAll("link[rel='icon']").forEach(el => el.remove());

    renderHook(() => useDocumentHead({ favicon: '/new-icon.png' }));
    const faviconLink = document.querySelector("link[rel='icon']") as HTMLLinkElement;
    expect(faviconLink).toBeTruthy();
    expect(faviconLink.href).toContain('new-icon.png');
  });

  it('sets og:locale for current language with multiple languages', () => {
    renderHook(() => useDocumentHead({
      enabledLanguages: ['en', 'es', 'fr'],
      defaultLanguage: 'en',
      currentLanguage: 'es',
      canonicalUrl: 'https://example.com',
    }));
    const ogLocale = document.querySelector('meta[property="og:locale"]') as HTMLMetaElement;
    expect(ogLocale).toBeTruthy();
    expect(ogLocale.content).toBe('es_ES');
  });

  it('creates og:locale:alternate tags for non-current languages', () => {
    renderHook(() => useDocumentHead({
      enabledLanguages: ['en', 'es', 'fr'],
      defaultLanguage: 'en',
      currentLanguage: 'en',
      canonicalUrl: 'https://example.com',
    }));
    const alternates = document.querySelectorAll('meta[property="og:locale:alternate"]');
    expect(alternates.length).toBe(2); // es and fr
  });

  it('creates hreflang links with correct href values for 3 languages', () => {
    renderHook(() => useDocumentHead({
      enabledLanguages: ['en', 'es', 'fr'],
      defaultLanguage: 'en',
      currentLanguage: 'en',
      canonicalUrl: 'https://example.com',
    }));

    const hreflangs = document.querySelectorAll('link[rel="alternate"][hreflang]');
    // en, es, fr, x-default = 4 links
    expect(hreflangs.length).toBe(4);

    const hreflangMap: Record<string, string> = {};
    hreflangs.forEach((link) => {
      hreflangMap[(link as HTMLLinkElement).hreflang] = (link as HTMLLinkElement).href;
    });

    // Default language uses base URL (DOM normalizes to trailing slash)
    expect(hreflangMap['en']).toBe('https://example.com/');
    // Non-default languages use ?lang= parameter
    expect(hreflangMap['es']).toBe('https://example.com/?lang=es');
    expect(hreflangMap['fr']).toBe('https://example.com/?lang=fr');
    // x-default points to base URL
    expect(hreflangMap['x-default']).toBe('https://example.com/');
  });

  it('creates og:locale:alternate with correct locale codes for 3 languages', () => {
    renderHook(() => useDocumentHead({
      enabledLanguages: ['en', 'es', 'fr'],
      defaultLanguage: 'en',
      currentLanguage: 'en',
      canonicalUrl: 'https://example.com',
    }));

    // og:locale should be set to current language
    const ogLocale = document.querySelector('meta[property="og:locale"]') as HTMLMetaElement;
    expect(ogLocale).toBeTruthy();
    expect(ogLocale.content).toBe('en_US');

    // og:locale:alternate for the other 2 languages
    const alternates = document.querySelectorAll('meta[property="og:locale:alternate"]');
    expect(alternates.length).toBe(2);

    const alternateValues = Array.from(alternates).map((m) => (m as HTMLMetaElement).content);
    expect(alternateValues).toContain('es_ES');
    expect(alternateValues).toContain('fr_FR');
  });

  it('appends lang parameter correctly when canonicalUrl already has query string', () => {
    renderHook(() => useDocumentHead({
      enabledLanguages: ['en', 'es'],
      defaultLanguage: 'en',
      currentLanguage: 'en',
      canonicalUrl: 'https://example.com/page?ref=123',
    }));

    const hreflangs = document.querySelectorAll('link[rel="alternate"][hreflang]');
    const hreflangMap: Record<string, string> = {};
    hreflangs.forEach((link) => {
      hreflangMap[(link as HTMLLinkElement).hreflang] = (link as HTMLLinkElement).href;
    });

    // When URL already has a query string, should use & instead of ?
    expect(hreflangMap['es']).toBe('https://example.com/page?ref=123&lang=es');
  });
});
