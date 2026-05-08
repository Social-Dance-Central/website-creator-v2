import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useSchemaOrg } from '../useSchemaOrg';
import type { Page } from '@/types/page';

const makePage = (overrides: Partial<Page> = {}): Page => ({
  id: 'page-1',
  owner_id: 'user-1',
  title: 'Dance Studio',
  tagline: 'Best dance classes',
  business_name: 'My Studio',
  seo_title: 'My Studio - Dance Classes',
  seo_description: 'Learn to dance',
  ...overrides,
});

describe('useSchemaOrg', () => {
  beforeEach(() => {
    vi.stubGlobal('location', { origin: 'https://example.com' });
  });

  it('returns Organization schema with business name', () => {
    const { result } = renderHook(() => useSchemaOrg({ page: makePage() }));
    const org = result.current.find((s) => s['@type'] === 'Organization');
    expect(org).toBeDefined();
    expect(org!.name).toBe('My Studio');
    expect(org!['@context']).toBe('https://schema.org');
  });

  it('includes logo in Organization schema when provided', () => {
    const { result } = renderHook(() =>
      useSchemaOrg({ page: makePage(), logo: 'https://example.com/logo.png' })
    );
    const org = result.current.find((s) => s['@type'] === 'Organization');
    expect(org!.logo).toBe('https://example.com/logo.png');
  });

  it('omits logo when not provided', () => {
    const { result } = renderHook(() => useSchemaOrg({ page: makePage() }));
    const org = result.current.find((s) => s['@type'] === 'Organization');
    expect(org!.logo).toBeUndefined();
  });

  it('includes email and phone when set', () => {
    const { result } = renderHook(() =>
      useSchemaOrg({
        page: makePage({ business_email: 'info@test.com', business_phone: '+1234567890' }),
      })
    );
    const org = result.current.find((s) => s['@type'] === 'Organization');
    expect(org!.email).toBe('info@test.com');
    expect(org!.telephone).toBe('+1234567890');
  });

  it('includes address as PostalAddress', () => {
    const { result } = renderHook(() =>
      useSchemaOrg({ page: makePage({ business_address: '123 Main St' }) })
    );
    const org = result.current.find((s) => s['@type'] === 'Organization');
    expect(org!.address).toEqual({
      '@type': 'PostalAddress',
      streetAddress: '123 Main St',
    });
  });

  it('includes social links as sameAs', () => {
    const { result } = renderHook(() =>
      useSchemaOrg({
        page: makePage({
          social_links: [
            { platform: 'instagram', url: 'https://instagram.com/test' },
            { platform: 'facebook', url: 'https://facebook.com/test' },
          ],
        }),
      })
    );
    const org = result.current.find((s) => s['@type'] === 'Organization');
    expect(org!.sameAs).toEqual([
      'https://instagram.com/test',
      'https://facebook.com/test',
    ]);
  });

  it('returns WebSite schema with seo_title', () => {
    const { result } = renderHook(() => useSchemaOrg({ page: makePage() }));
    const website = result.current.find((s) => s['@type'] === 'WebSite');
    expect(website).toBeDefined();
    expect(website!.name).toBe('My Studio - Dance Classes');
    expect(website!.url).toBe('https://example.com');
  });

  it('includes inLanguage when currentLanguage is set', () => {
    const { result } = renderHook(() =>
      useSchemaOrg({ page: makePage(), currentLanguage: 'es' })
    );
    const website = result.current.find((s) => s['@type'] === 'WebSite');
    expect(website!.inLanguage).toBe('es');
  });

  it('includes availableLanguage when multiple languages enabled', () => {
    const { result } = renderHook(() =>
      useSchemaOrg({
        page: makePage(),
        enabledLanguages: ['en', 'es', 'pt'],
      })
    );
    const website = result.current.find((s) => s['@type'] === 'WebSite');
    expect(website!.availableLanguage).toEqual([
      { '@type': 'Language', name: 'en' },
      { '@type': 'Language', name: 'es' },
      { '@type': 'Language', name: 'pt' },
    ]);
  });

  it('does not include availableLanguage for single language', () => {
    const { result } = renderHook(() =>
      useSchemaOrg({ page: makePage(), enabledLanguages: ['en'] })
    );
    const website = result.current.find((s) => s['@type'] === 'WebSite');
    expect(website!.availableLanguage).toBeUndefined();
  });

  it('skips Organization schema when business_name is empty', () => {
    const { result } = renderHook(() =>
      useSchemaOrg({ page: makePage({ business_name: '' }) })
    );
    const org = result.current.find((s) => s['@type'] === 'Organization');
    expect(org).toBeUndefined();
  });
});
