import { describe, it, expect } from 'vitest';
import { levenshteinDistance, findClosestType, findClosestLayout } from '../fuzzyMatcher';

describe('fuzzyMatcher', () => {
  describe('levenshteinDistance', () => {
    it('returns 0 for identical strings', () => {
      expect(levenshteinDistance('abc', 'abc')).toBe(0);
    });

    it('returns correct distance for single edit', () => {
      expect(levenshteinDistance('cat', 'car')).toBe(1);
    });

    it('returns correct distance for additions', () => {
      expect(levenshteinDistance('abc', 'abcd')).toBe(1);
    });

    it('returns correct distance for deletions', () => {
      expect(levenshteinDistance('abcd', 'abc')).toBe(1);
    });

    it('returns length of other string when one is empty', () => {
      expect(levenshteinDistance('', 'abc')).toBe(3);
      expect(levenshteinDistance('abc', '')).toBe(3);
    });
  });

  describe('findClosestType', () => {
    it('suggests "about" for "abut"', () => {
      expect(findClosestType('abut')).toBe('about');
    });

    it('suggests "gallery" for "galery"', () => {
      expect(findClosestType('galery')).toBe('gallery');
    });

    it('suggests "location" for "locaton"', () => {
      expect(findClosestType('locaton')).toBe('location');
    });

    it('returns null for completely different string', () => {
      expect(findClosestType('xyzxyzxyz')).toBeNull();
    });

    it('returns null for empty string when no close match', () => {
      // Empty string has distance > 3 from all types
      expect(findClosestType('')).toBeNull();
    });
  });

  describe('findClosestLayout', () => {
    it('suggests "card" for "crd"', () => {
      expect(findClosestLayout('crd')).toBe('card');
    });

    it('suggests "full-width" for "full-widht"', () => {
      expect(findClosestLayout('full-widht')).toBe('full-width');
    });

    it('suggests "card-half" for "card-hlf"', () => {
      expect(findClosestLayout('card-hlf')).toBe('card-half');
    });

    it('returns null for completely different string', () => {
      expect(findClosestLayout('xyzxyzxyz')).toBeNull();
    });

    it('is case-insensitive', () => {
      expect(findClosestLayout('CARD')).toBe('card');
    });
  });
});
