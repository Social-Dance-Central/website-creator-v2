import { describe, it, expect } from 'vitest';
import { generateSlug, isReservedSlug, RESERVED_SLUGS } from '../slugUtils';

describe('slugUtils', () => {
  describe('generateSlug', () => {
    it('converts text to lowercase', () => {
      expect(generateSlug('Hello World')).toBe('hello-world');
    });

    it('replaces spaces with dashes', () => {
      expect(generateSlug('my cool page')).toBe('my-cool-page');
    });

    it('removes special characters', () => {
      expect(generateSlug('Hello! @World#')).toBe('hello-world');
    });

    it('collapses consecutive dashes', () => {
      expect(generateSlug('hello---world')).toBe('hello-world');
    });

    it('removes leading and trailing dashes', () => {
      expect(generateSlug('-hello world-')).toBe('hello-world');
    });

    it('trims whitespace', () => {
      expect(generateSlug('  hello world  ')).toBe('hello-world');
    });

    it('handles empty string', () => {
      expect(generateSlug('')).toBe('');
    });

    it('handles string with only special characters', () => {
      expect(generateSlug('!@#$%')).toBe('');
    });

    it('preserves numbers', () => {
      expect(generateSlug('page 123')).toBe('page-123');
    });

    it('handles underscores as word characters', () => {
      expect(generateSlug('hello_world')).toBe('hello_world');
    });

    it('handles multiple spaces', () => {
      expect(generateSlug('hello    world')).toBe('hello-world');
    });

    it('handles mixed special chars and spaces', () => {
      expect(generateSlug('Salsa & Bachata Night!')).toBe('salsa-bachata-night');
    });

    it('handles accented characters by removing them', () => {
      expect(generateSlug('café résumé')).toBe('caf-rsum');
    });
  });

  describe('isReservedSlug', () => {
    it('returns true for "blog"', () => {
      expect(isReservedSlug('blog')).toBe(true);
    });

    it('returns true for "edit"', () => {
      expect(isReservedSlug('edit')).toBe(true);
    });

    it('returns true for "sign-in"', () => {
      expect(isReservedSlug('sign-in')).toBe(true);
    });

    it('returns true for "p"', () => {
      expect(isReservedSlug('p')).toBe(true);
    });

    it('is case-insensitive', () => {
      expect(isReservedSlug('BLOG')).toBe(true);
      expect(isReservedSlug('Edit')).toBe(true);
      expect(isReservedSlug('Sign-In')).toBe(true);
    });

    it('trims whitespace', () => {
      expect(isReservedSlug(' blog ')).toBe(true);
    });

    it('returns false for non-reserved slugs', () => {
      expect(isReservedSlug('my-page')).toBe(false);
      expect(isReservedSlug('about')).toBe(false);
      expect(isReservedSlug('contact')).toBe(false);
    });

    it('returns false for empty string', () => {
      expect(isReservedSlug('')).toBe(false);
    });
  });

  describe('RESERVED_SLUGS', () => {
    it('contains exactly the expected reserved slugs', () => {
      expect(RESERVED_SLUGS).toEqual(['blog', 'edit', 'sign-in', 'p']);
    });
  });
});
