import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePublicLanguage } from '../usePublicLanguage';

describe('usePublicLanguage', () => {
  const basePage = {
    default_language: 'en',
    enabled_languages: ['en', 'es', 'fr'],
    title: 'English Title',
    tagline: 'English Tagline',
    sections: [
      { id: 1, type: 'about', content: { text: 'English text' } },
    ],
    translations: {
      es: {
        title: 'Titulo Espanol',
        tagline: 'Eslogan',
        sections: { 1: { text: 'Texto espanol' } },
      },
    },
  } as any;

  beforeEach(() => {
    // Clear localStorage
    try { localStorage.removeItem('sdc-language'); } catch { /* noop */ }
    // Clear URL params
    try { window.history.replaceState({}, '', window.location.pathname); } catch { /* noop */ }
  });

  it('uses default language initially', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );
    expect(result.current.currentLanguage).toBe('en');
  });

  it('uses forcedLanguage when provided', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage, forcedLanguage: 'es' })
    );
    expect(result.current.currentLanguage).toBe('es');
  });

  it('returns enabled languages', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );
    expect(result.current.enabledLanguages).toEqual(['en', 'es', 'fr']);
  });

  it('hasMultipleLanguages is true for multiple languages', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );
    expect(result.current.hasMultipleLanguages).toBe(true);
  });

  it('hasMultipleLanguages is false for single language', () => {
    const singleLangPage = {
      ...basePage,
      enabled_languages: ['en'],
    };
    const { result } = renderHook(() =>
      usePublicLanguage({ page: singleLangPage })
    );
    expect(result.current.hasMultipleLanguages).toBe(false);
  });

  it('setLanguage changes current language', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );

    act(() => {
      result.current.setLanguage('es');
    });

    expect(result.current.currentLanguage).toBe('es');
  });

  it('setLanguage validates against enabled languages', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );

    act(() => {
      result.current.setLanguage('fr');
    });

    expect(result.current.currentLanguage).toBe('fr');
  });

  it('getTranslatedValue returns default language value', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );

    expect(result.current.getTranslatedValue('title')).toBe('English Title');
  });

  it('getTranslatedValue returns translated value', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage, forcedLanguage: 'es' })
    );

    expect(result.current.getTranslatedValue('title')).toBe('Titulo Espanol');
  });

  it('getTranslatedSectionContent returns default content', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );

    expect(result.current.getTranslatedSectionContent(1, 'text')).toBe('English text');
  });

  it('getTranslatedSectionContent returns translated content', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage, forcedLanguage: 'es' })
    );

    expect(result.current.getTranslatedSectionContent(1, 'text')).toBe('Texto espanol');
  });

  it('getTranslatedValue falls back to default for missing translation field', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage, forcedLanguage: 'fr' })
    );
    // fr has no translations, should fall back to default
    expect(result.current.getTranslatedValue('title')).toBe('English Title');
  });

  it('setLanguage rejects language not in enabled list', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );

    act(() => {
      result.current.setLanguage('ja'); // not in enabled_languages
    });

    // Should stay at default since 'ja' is not enabled
    expect(result.current.currentLanguage).not.toBe('ja');
  });

  it('ignores forcedLanguage not in enabled list', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage, forcedLanguage: 'zh' })
    );
    expect(result.current.currentLanguage).not.toBe('zh');
  });

  it('getTranslatedPage returns page with translations applied', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage, forcedLanguage: 'es' })
    );

    const translated = result.current.getTranslatedPage();
    expect(translated.title).toBe('Titulo Espanol');
  });

  it('handles page without enabled_languages', () => {
    const noLangPage = { ...basePage, enabled_languages: undefined };
    const { result } = renderHook(() =>
      usePublicLanguage({ page: noLangPage })
    );
    expect(result.current.currentLanguage).toBeDefined();
  });

  it('handles page without translations', () => {
    const noTransPage = { ...basePage, translations: undefined };
    const { result } = renderHook(() =>
      usePublicLanguage({ page: noTransPage, forcedLanguage: 'es' })
    );
    expect(result.current.getTranslatedValue('title')).toBe('English Title');
  });

  it('reads language from URL query parameter', () => {
    // Set URL param before rendering
    window.history.replaceState({}, '', '?lang=es');
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );
    expect(result.current.currentLanguage).toBe('es');
  });

  it('detects browser language when it matches an enabled language', () => {
    // Mock navigator.languages to return a matching language
    const originalLanguages = navigator.languages;
    Object.defineProperty(navigator, 'languages', { value: ['es-ES', 'en-US'], configurable: true });
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );
    // 'es-ES' base lang 'es' matches enabled 'es'
    expect(result.current.currentLanguage).toBe('es');
    Object.defineProperty(navigator, 'languages', { value: originalLanguages, configurable: true });
  });

  it('URL param takes priority over localStorage', () => {
    const getItemSpy = vi.spyOn(Storage.prototype, 'getItem').mockReturnValue('fr');
    window.history.replaceState({}, '', '?lang=es');
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );
    expect(result.current.currentLanguage).toBe('es');
    getItemSpy.mockRestore();
  });

  it('forcedLanguage takes priority over URL param', () => {
    window.history.replaceState({}, '', '?lang=es');
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage, forcedLanguage: 'fr' })
    );
    expect(result.current.currentLanguage).toBe('fr');
  });

  it('setLanguage does not switch to an invalid language even if previously valid', () => {
    // Start with a valid page, switch languages, then try invalid
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );

    act(() => {
      result.current.setLanguage('es');
    });
    expect(result.current.currentLanguage).toBe('es');

    act(() => {
      result.current.setLanguage('de'); // not enabled
    });
    // Should stay at 'es'
    expect(result.current.currentLanguage).toBe('es');
  });

  it('setLanguage updates URL param for non-default language', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );

    act(() => {
      result.current.setLanguage('es');
    });

    const url = new URL(window.location.href);
    expect(url.searchParams.get('lang')).toBe('es');
  });

  it('setLanguage removes URL param when switching to default language', () => {
    window.history.replaceState({}, '', '?lang=es');
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );

    act(() => {
      result.current.setLanguage('en');
    });

    const url = new URL(window.location.href);
    expect(url.searchParams.get('lang')).toBeNull();
  });

  it('getTranslatedPage returns original page for default language', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );

    const translated = result.current.getTranslatedPage();
    expect(translated).toBe(basePage); // Same reference
  });

  it('getTranslatedPage merges section translations', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage, forcedLanguage: 'es' })
    );

    const translated = result.current.getTranslatedPage();
    // Section content should merge: original content + translation
    const section = translated.sections?.[0];
    expect(section?.content.text).toBe('Texto espanol');
  });

  it('getTranslatedPage keeps untranslated sections unchanged', () => {
    const pageWithMultipleSections = {
      ...basePage,
      sections: [
        { id: 1, type: 'about', content: { text: 'English text' } },
        { id: 2, type: 'gallery', content: { images: ['img1.jpg'] } },
      ],
    };
    const { result } = renderHook(() =>
      usePublicLanguage({ page: pageWithMultipleSections, forcedLanguage: 'es' })
    );

    const translated = result.current.getTranslatedPage();
    // Section 2 has no translation, should remain unchanged
    expect(translated.sections?.[1].content.images).toEqual(['img1.jpg']);
  });

  it('getTranslatedSectionContent returns undefined for nonexistent section', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );

    expect(result.current.getTranslatedSectionContent(999, 'text')).toBeUndefined();
  });

  it('getTranslatedSectionContent falls back to default for missing section translation', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage, forcedLanguage: 'fr' })
    );
    // fr has no section translations, should fall back to default
    expect(result.current.getTranslatedSectionContent(1, 'text')).toBe('English text');
  });

  it('getTranslatedPage merges all translatable fields', () => {
    const fullPage = {
      ...basePage,
      location_text: 'London',
      main_cta_label: 'Buy Now',
      translations: {
        es: {
          title: 'Titulo',
          tagline: 'Lema',
          location_text: 'Londres',
          main_cta_label: 'Comprar',
        },
      },
    };
    const { result } = renderHook(() =>
      usePublicLanguage({ page: fullPage, forcedLanguage: 'es' })
    );

    const translated = result.current.getTranslatedPage();
    expect(translated.title).toBe('Titulo');
    expect(translated.tagline).toBe('Lema');
    expect(translated.location_text).toBe('Londres');
    expect(translated.main_cta_label).toBe('Comprar');
  });

  it('getTranslatedPage uses default for fields without translation', () => {
    const fullPage = {
      ...basePage,
      location_text: 'London',
      main_cta_label: 'Buy Now',
      translations: {
        es: {
          title: 'Titulo',
          // tagline, location_text, main_cta_label not translated
        },
      },
    };
    const { result } = renderHook(() =>
      usePublicLanguage({ page: fullPage, forcedLanguage: 'es' })
    );

    const translated = result.current.getTranslatedPage();
    expect(translated.title).toBe('Titulo');
    expect(translated.tagline).toBe('English Tagline'); // falls back
    expect(translated.location_text).toBe('London'); // falls back
    expect(translated.main_cta_label).toBe('Buy Now'); // falls back
  });

  it('handles page without default_language field', () => {
    const noDefaultPage = { ...basePage, default_language: undefined };
    const { result } = renderHook(() =>
      usePublicLanguage({ page: noDefaultPage })
    );
    // Should default to 'en'
    expect(result.current.currentLanguage).toBe('en');
  });

  // ==========================================
  // Additional coverage: detectBrowserLanguage exact match (line 47)
  // ==========================================
  it('detects exact browser language match (e.g. es matches es)', () => {
    const originalLanguages = navigator.languages;
    // 'es' exactly matches enabled 'es'
    Object.defineProperty(navigator, 'languages', { value: ['es'], configurable: true });
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );
    expect(result.current.currentLanguage).toBe('es');
    Object.defineProperty(navigator, 'languages', { value: originalLanguages, configurable: true });
  });

  // ==========================================
  // Additional coverage: detectBrowserLanguage returns null when no match (line 57)
  // ==========================================
  it('falls back to default when browser languages do not match any enabled language', () => {
    const originalLanguages = navigator.languages;
    Object.defineProperty(navigator, 'languages', { value: ['zh-CN', 'ja-JP'], configurable: true });
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );
    // No match in enabled_languages ['en', 'es', 'fr'], should fall back to 'en'
    expect(result.current.currentLanguage).toBe('en');
    Object.defineProperty(navigator, 'languages', { value: originalLanguages, configurable: true });
  });

  // ==========================================
  // Additional coverage: localStorage detection (line 125)
  // ==========================================
  it('reads language from localStorage when no URL param', () => {
    const mockStorage: Record<string, string> = { 'sdc-language': 'fr' };
    const originalLocalStorage = window.localStorage;
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: (key: string) => mockStorage[key] ?? null,
        setItem: (key: string, value: string) => { mockStorage[key] = value; },
        removeItem: (key: string) => { delete mockStorage[key]; },
      },
      configurable: true,
    });

    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );
    expect(result.current.currentLanguage).toBe('fr');

    Object.defineProperty(window, 'localStorage', { value: originalLocalStorage, configurable: true });
  });

  it('ignores stored language if not in enabled list', () => {
    const mockStorage: Record<string, string> = { 'sdc-language': 'zh' };
    const originalLocalStorage = window.localStorage;
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: (key: string) => mockStorage[key] ?? null,
        setItem: (key: string, value: string) => { mockStorage[key] = value; },
        removeItem: (key: string) => { delete mockStorage[key]; },
      },
      configurable: true,
    });

    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );
    // 'zh' is not in enabled_languages, should fall back
    expect(result.current.currentLanguage).not.toBe('zh');

    Object.defineProperty(window, 'localStorage', { value: originalLocalStorage, configurable: true });
  });

  // ==========================================
  // Additional coverage: localStorage priority vs browser (line 125 before browser)
  // ==========================================
  it('localStorage takes priority over browser language', () => {
    const originalLanguages = navigator.languages;
    Object.defineProperty(navigator, 'languages', { value: ['es'], configurable: true });

    const mockStorage: Record<string, string> = { 'sdc-language': 'fr' };
    const originalLocalStorage = window.localStorage;
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: (key: string) => mockStorage[key] ?? null,
        setItem: (key: string, value: string) => { mockStorage[key] = value; },
        removeItem: (key: string) => { delete mockStorage[key]; },
      },
      configurable: true,
    });

    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );
    expect(result.current.currentLanguage).toBe('fr');

    Object.defineProperty(window, 'localStorage', { value: originalLocalStorage, configurable: true });
    Object.defineProperty(navigator, 'languages', { value: originalLanguages, configurable: true });
  });

  // ==========================================
  // Additional coverage: setLanguage stores in localStorage (line 87)
  // ==========================================
  it('setLanguage stores preference in localStorage', () => {
    const mockStorage: Record<string, string> = {};
    const originalLocalStorage = window.localStorage;
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: (key: string) => mockStorage[key] ?? null,
        setItem: (key: string, value: string) => { mockStorage[key] = value; },
        removeItem: (key: string) => { delete mockStorage[key]; },
      },
      configurable: true,
    });

    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );

    act(() => {
      result.current.setLanguage('es');
    });

    expect(mockStorage['sdc-language']).toBe('es');

    Object.defineProperty(window, 'localStorage', { value: originalLocalStorage, configurable: true });
  });

  // ==========================================
  // Additional coverage: popstate handler (lines 169-174)
  // ==========================================
  it('syncs language on popstate event with URL lang param', () => {
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );

    // Simulate navigation to a URL with ?lang=fr
    window.history.replaceState({}, '', '?lang=fr');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(result.current.currentLanguage).toBe('fr');
  });

  it('syncs to default language on popstate when no URL lang param', () => {
    // Start with es via URL
    window.history.replaceState({}, '', '?lang=es');
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage })
    );
    expect(result.current.currentLanguage).toBe('es');

    // Navigate back to URL without lang param
    window.history.replaceState({}, '', window.location.pathname);
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(result.current.currentLanguage).toBe('en');
  });

  it('ignores popstate with invalid lang param', () => {
    // Use forcedLanguage to ensure known starting state
    const { result } = renderHook(() =>
      usePublicLanguage({ page: basePage, forcedLanguage: 'en' })
    );
    expect(result.current.currentLanguage).toBe('en');

    // Set an invalid lang in URL and fire popstate
    window.history.replaceState({}, '', '?lang=zh');
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    // Should stay at 'en' since 'zh' is not in enabled list and the handler
    // only changes language for valid lang params or resets when no param
    expect(result.current.currentLanguage).toBe('en');
  });

  // ==========================================
  // Additional coverage: getTranslatedPage with no translation object (line 230)
  // ==========================================
  it('getTranslatedPage returns original page when language has no translation entry', () => {
    const pageNoFr = {
      ...basePage,
      translations: {
        es: { title: 'Titulo' },
        // fr not present at all
      },
    };
    const { result } = renderHook(() =>
      usePublicLanguage({ page: pageNoFr, forcedLanguage: 'fr' })
    );

    const translated = result.current.getTranslatedPage();
    expect(translated).toBe(pageNoFr); // Same reference, no translation found
  });

  // ==========================================
  // Additional coverage: forcedLanguage effect update (line 142-144)
  // ==========================================
  it('updates language when forcedLanguage changes', () => {
    const { result, rerender } = renderHook(
      ({ forcedLanguage }: { forcedLanguage?: string }) =>
        usePublicLanguage({ page: basePage, forcedLanguage }),
      { initialProps: { forcedLanguage: 'es' } }
    );

    expect(result.current.currentLanguage).toBe('es');

    rerender({ forcedLanguage: 'fr' });
    expect(result.current.currentLanguage).toBe('fr');
  });
});
