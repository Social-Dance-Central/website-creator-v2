import { describe, it, expect } from 'vitest';
import { normalizeUrl, isExternalUrl } from '../urlUtils';

describe('urlUtils', () => {
  describe('normalizeUrl', () => {
    it('returns # for empty string', () => {
      expect(normalizeUrl('')).toBe('#');
    });

    it('returns http:// URLs as-is', () => {
      expect(normalizeUrl('http://example.com')).toBe('http://example.com');
    });

    it('returns https:// URLs as-is', () => {
      expect(normalizeUrl('https://example.com')).toBe('https://example.com');
    });

    it('returns internal paths starting with / as-is', () => {
      expect(normalizeUrl('/about')).toBe('/about');
      expect(normalizeUrl('/contact/form')).toBe('/contact/form');
    });

    it('returns anchor links as-is', () => {
      expect(normalizeUrl('#section')).toBe('#section');
    });

    it('returns mailto: links as-is', () => {
      expect(normalizeUrl('mailto:test@example.com')).toBe('mailto:test@example.com');
    });

    it('returns tel: links as-is', () => {
      expect(normalizeUrl('tel:+1234567890')).toBe('tel:+1234567890');
    });

    it('adds https:// to domain-like strings (contains dot)', () => {
      expect(normalizeUrl('example.com')).toBe('https://example.com');
      expect(normalizeUrl('www.example.com')).toBe('https://www.example.com');
    });

    it('adds https:// to domain with path', () => {
      expect(normalizeUrl('example.com/path')).toBe('https://example.com/path');
    });

    it('treats dot-less strings as internal paths', () => {
      expect(normalizeUrl('about')).toBe('/about');
      expect(normalizeUrl('contact')).toBe('/contact');
    });

    it('handles WhatsApp-like URLs', () => {
      expect(normalizeUrl('wa.me/1234567890')).toBe('https://wa.me/1234567890');
    });

    it('preserves query parameters', () => {
      expect(normalizeUrl('https://example.com?q=test')).toBe('https://example.com?q=test');
    });

    it('preserves fragments on full URLs', () => {
      expect(normalizeUrl('https://example.com#section')).toBe('https://example.com#section');
    });
  });

  describe('isExternalUrl', () => {
    it('returns true for http:// URLs', () => {
      expect(isExternalUrl('http://example.com')).toBe(true);
    });

    it('returns true for https:// URLs', () => {
      expect(isExternalUrl('https://example.com')).toBe(true);
    });

    it('returns true for domain-like strings (normalized to https)', () => {
      expect(isExternalUrl('example.com')).toBe(true);
    });

    it('returns false for internal paths', () => {
      expect(isExternalUrl('/about')).toBe(false);
    });

    it('returns false for anchor links', () => {
      expect(isExternalUrl('#section')).toBe(false);
    });

    it('returns false for mailto links', () => {
      expect(isExternalUrl('mailto:test@example.com')).toBe(false);
    });

    it('returns false for tel links', () => {
      expect(isExternalUrl('tel:+1234567890')).toBe(false);
    });

    it('returns false for path-only strings', () => {
      expect(isExternalUrl('about')).toBe(false);
    });
  });
});
